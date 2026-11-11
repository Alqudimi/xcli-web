/**
 * Account rotation — decides WHICH account serves the next request.
 *
 * Eligibility is checked against every safety dimension (status, per-endpoint
 * rate limits, quotas, circuit breaker); selection is weighted by health and
 * remaining headroom so load spreads naturally across the pool.
 */
import type { AccountLease } from '../core/types'
import { NoAccountAvailableError } from '../core/errors'
import { markAccount, toLease, loadPool } from '../data/accounts'
import { globalRequestsToday } from '../data/usage'
import type { EngineSettings } from '../config/settings'
import { pickWeighted } from '../utils/random'

type PoolAccount = Awaited<ReturnType<typeof loadPool>>[number]

export interface RotationDecision {
  lease: AccountLease
  account: PoolAccount
  eligible: PoolAccount[]
}

/** Flip expired cooldowns back to active (self-healing pool). */
async function recoverCooldowns(pool: PoolAccount[]): Promise<void> {
  const now = Date.now()
  for (const account of pool) {
    if (account.status !== 'cooldown') continue
    if (account.cooldownUntil && account.cooldownUntil.getTime() <= now) {
      await markAccount(account.id, { status: 'active', cooldownUntil: null })
      account.status = 'active'
      account.cooldownUntil = null
    }
  }
}

/** All safety dimensions an account must pass to serve `endpoint`. */
function isEligible(
  account: PoolAccount,
  endpoint: string,
  settings: EngineSettings,
  globalUsed: number,
): boolean {
  const { safety } = settings
  if (account.status !== 'active') return false
  if (safety.maxConsecutiveFailures <= account.consecFailures) return false
  if (account.requestsToday >= safety.dailyQuotaPerAccount) return false
  if (account.requestsHour >= safety.hourlyQuotaPerAccount) return false
  if (globalUsed >= safety.globalDailyQuota) return false

  const limit = account.rateLimits.find((rl) => rl.endpoint === endpoint)
  if (limit && limit.resetAt && limit.limit > 0) {
    const now = Date.now()
    if (limit.resetAt.getTime() > now) {
      const reserve = Math.ceil((limit.limit * safety.rateLimitReservePct) / 100)
      if (limit.remaining <= reserve) return false
    }
  }
  return true
}

/** Higher score → more likely to be picked. */
function scoreAccount(account: PoolAccount, endpoint: string, reservePct: number): number {
  let score = Math.max(1, account.healthScore)
  const limit = account.rateLimits.find((rl) => rl.endpoint === endpoint)
  if (limit && limit.limit > 0) {
    score += Math.round((limit.remaining / limit.limit) * 25)
  }
  // Freshly rested accounts get a small boost.
  if (!account.lastUsedAt || Date.now() - account.lastUsedAt.getTime() > 120_000) score += 10
  // Heavily used today → slight penalty to balance the pool.
  score -= Math.min(15, Math.floor(account.requestsToday / 25))
  return Math.max(1, score - reservePct / 10)
}

/**
 * Pick the next account for `endpoint`.
 * @param excludeAccountId the account used for the previous request —
 *        avoided whenever the pool has another option (burst avoidance).
 */
export async function selectAccount(
  endpoint: string,
  settings: EngineSettings,
  options: { demo: boolean; excludeAccountId?: string | null },
): Promise<RotationDecision> {
  const pool = await loadPool()
  await recoverCooldowns(pool)
  const globalUsed = await globalRequestsToday()

  const modeFiltered = pool.filter((a) => (options.demo ? a.isDemo : !a.isDemo))
  const eligible = modeFiltered.filter((a) => isEligible(a, endpoint, settings, globalUsed))

  if (eligible.length === 0) {
    throw new NoAccountAvailableError(
      buildShortageMessage(endpoint, modeFiltered, settings, globalUsed),
      nearestRetryAt(modeFiltered, settings),
    )
  }

  const preferred = eligible.filter((a) => a.id !== options.excludeAccountId)
  const candidates = preferred.length > 0 ? preferred : eligible
  const chosen = pickWeighted(candidates, (a) => scoreAccount(a, endpoint, settings.safety.rateLimitReservePct))
  return { lease: toLease(chosen), account: chosen, eligible }
}

/** Human-readable reason why nothing is available right now. */
function buildShortageMessage(
  endpoint: string,
  pool: PoolAccount[],
  settings: EngineSettings,
  globalUsed: number,
): string {
  if (pool.length === 0) {
    return 'لا يوجد حساب في المجمع — أضف حساب X من صفحة الحسابات أو فعّل الوضع التجريبي'
  }
  if (globalUsed >= settings.safety.globalDailyQuota) {
    return `بلغ الطلب اليومي العام حده (${settings.safety.globalDailyQuota}) — سيتجدد غدًا`
  }
  const cooling = pool.filter((a) => a.status === 'cooldown').length
  const limited = pool.filter((a) =>
    a.rateLimits.some((rl) => rl.endpoint === endpoint && rl.resetAt && rl.resetAt.getTime() > Date.now()),
  ).length
  const quota = pool.filter((a) => a.requestsToday >= settings.safety.dailyQuotaPerAccount).length
  const broken = pool.filter((a) => a.consecFailures >= settings.safety.maxConsecutiveFailures).length
  const reasons: string[] = []
  if (cooling > 0) reasons.push(`${cooling} تحت التبريد`)
  if (limited > 0) reasons.push(`${limited} بلغ حد الطلبات`)
  if (quota > 0) reasons.push(`${quota} استنفد حصته اليومية`)
  if (broken > 0) reasons.push(`${broken} قاطع مفتوح`)
  return `لا يوجد حساب متاح لـ ${endpoint}${reasons.length ? ` (${reasons.join('، ')})` : ''} — انتظار حتى تتوفر فرصة آمنة`
}

/** Earliest moment the situation might improve (for sleep + UI display). */
function nearestRetryAt(pool: PoolAccount[], settings: EngineSettings): Date | null {
  const candidates: Date[] = []
  const tomorrow = new Date()
  tomorrow.setUTCHours(24, 0, 0, 0)
  for (const account of pool) {
    if (account.cooldownUntil) candidates.push(account.cooldownUntil)
    for (const rl of account.rateLimits) {
      if (rl.resetAt && rl.resetAt.getTime() > Date.now()) {
        candidates.push(new Date(rl.resetAt.getTime() + settings.safety.cooldownAfterLimitSec * 1000))
      }
    }
  }
  if (candidates.length === 0) return null
  const soonest = Math.min(...candidates.map((d) => d.getTime()))
  return new Date(Math.min(soonest, tomorrow.getTime()))
}
