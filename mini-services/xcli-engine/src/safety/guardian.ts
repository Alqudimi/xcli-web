/**
 * SafetyGuardian — the single façade every extraction request must pass
 * through. It owns the whole anti-ban pipeline:
 *
 *   rotate → pace → count → [request] → report outcome → heal/cooldown
 *
 * Callers never touch rate limits, delays or health scores directly;
 * they acquire a lease and report what happened.
 */
import type { AccountLease } from '../core/types'
import { NoAccountAvailableError } from '../core/errors'
import { settings } from '../config/settings'
import {
  countRequest,
  getAccountByUsername,
  loadPool,
  markAccount,
  toLease,
  upsertRateLimit,
} from '../data/accounts'
import { bumpDailyUsage } from '../data/usage'
import { log } from '../data/logs'
import { bus } from '../events/bus'
import { PacingEngine, describeWait } from './pacing'
import { selectAccount } from './rotation'

export interface AcquireOptions {
  /** Which GraphQL operation the request will hit (rate-limit key). */
  endpoint: string
  /** Demo jobs run on the simulated account with accelerated pacing. */
  demo: boolean
  /** Log context so safety events are traceable to their job. */
  jobId?: string
}

export class SafetyGuardian {
  private pacing = new PacingEngine()
  private lastAccountId: string | null = null
  /** Running pause the runner honours (e.g. global quota exhausted). */
  private panicReason: string | null = null

  /**
   * Acquire an account for the next request against `endpoint`.
   * Resolves only when it is SAFE to fire — pacing delay included.
   */
  async acquire(options: AcquireOptions): Promise<AccountLease> {
    const current = await settings.get()
    if (this.panicReason) {
      throw new NoAccountAvailableError(`المحرك متوقف احترازيًا: ${this.panicReason}`)
    }

    const decision = await selectAccount(options.endpoint, current, {
      demo: options.demo,
      excludeAccountId: this.lastAccountId,
    })
    const { lease, eligible } = decision

    const waited = await this.pacing.pace(lease.id, current, options.demo)
    if (waited > 1_500) {
      await log.info('safety', `إيقاع أدمي: انتظار ${describeWait(waited)} قبل الطلب التالي عبر @${lease.username}`, {
        meta: { endpoint: options.endpoint, waitedMs: waited, demo: options.demo },
        jobId: options.jobId,
      })
    }

    this.lastAccountId = lease.id
    await countRequest(lease.id)
    await bumpDailyUsage({ requests: 1, accountUsed: true })
    bus.emit('rate-limit:update', { accountId: lease.id })
    bus.requestStatsRefresh()

    if (eligible.length === 1) {
      await log.warn(
        'safety',
        `حساب واحد فقط متاح لـ ${options.endpoint} — فكر في إضافة حسابات لتوزيع الحمل`,
        { jobId: options.jobId },
      )
    }
    return lease
  }

  /**
   * Acquire a SPECIFIC account (verification flow). Same safety pipeline —
   * pacing, counting, quotas — but no rotation.
   */
  async acquireSpecific(accountId: string, endpoint: string): Promise<AccountLease> {
    const current = await settings.get()
    if (this.panicReason) {
      throw new NoAccountAvailableError(`المحرك متوقف احترازيًا: ${this.panicReason}`)
    }
    const pool = await loadPool()
    const row = pool.find((a) => a.id === accountId)
    if (!row) throw new NoAccountAvailableError('الحساب غير موجود')

    const lease = toLease(row)
    const waited = await this.pacing.pace(lease.id, current, lease.isDemo)
    if (waited > 1_500) {
      await log.info('safety', `إيقاع أدمي: انتظار ${describeWait(waited)} قبل التحقق من @${lease.username}`, {
        meta: { endpoint, waitedMs: waited },
      })
    }
    await countRequest(lease.id)
    await bumpDailyUsage({ requests: 1, accountUsed: true })
    bus.emit('rate-limit:update', { accountId: lease.id })
    return lease
  }

  /** Mirror X's rate-limit headers onto the account's state. */
  async reportRateLimitHeaders(
    lease: AccountLease,
    endpoint: string,
    headers: { limit?: number; remaining?: number; resetEpochSec?: number },
  ): Promise<void> {
    const { limit, remaining, resetEpochSec } = headers
    if (limit === undefined || remaining === undefined || resetEpochSec === undefined) return
    const resetAt = new Date(resetEpochSec * 1000)
    await upsertRateLimit(lease.id, endpoint, limit, remaining, resetAt)
    bus.emit('rate-limit:update', { accountId: lease.id })

    const current = await settings.get()
    const reserve = Math.ceil((limit * current.safety.rateLimitReservePct) / 100)
    if (remaining <= reserve) {
      const cooldownUntil = new Date(resetAt.getTime() + current.safety.cooldownAfterLimitSec * 1000)
      await markAccount(lease.id, {
        status: 'cooldown',
        cooldownUntil,
      })
      await log.warn(
        'safety',
        `اقترب @${lease.username} من حد ${endpoint} (${remaining}/${limit}) — تبريد وقائي حتى ${cooldownUntil.toLocaleTimeString('ar')}`,
        { accountId: lease.id, meta: { endpoint } },
      )
    }
  }

  /** X answered 429 — hard cooldown until its reset time (+buffer). */
  async reportRateLimit(lease: AccountLease, resetAt: Date): Promise<void> {
    const current = await settings.get()
    const cooldownUntil = new Date(resetAt.getTime() + current.safety.cooldownAfterLimitSec * 1000)
    await markAccount(lease.id, {
      status: 'cooldown',
      cooldownUntil,
      lastError: 'rate limit 429',
    })
    await log.warn(
      'safety',
      `حد الطلبات (429) على @${lease.username} — تبريد حتى ${cooldownUntil.toLocaleTimeString('ar')}`,
      { accountId: lease.id, meta: { resetAt: resetAt.toISOString() } },
    )
    bus.emit('rate-limit:update', { accountId: lease.id })
    bus.requestStatsRefresh()
  }

  /** Cookies were rejected — the account is dead until re-verified. */
  async reportAuthFailure(
    lease: AccountLease,
    kind: 'invalid' | 'banned' | 'locked',
    detail: string,
  ): Promise<void> {
    await markAccount(lease.id, {
      status: kind,
      healthScore: 0,
      consecFailures: 99,
      lastError: detail.slice(0, 500),
    })
    const kindLabel = kind === 'banned' ? 'محظور' : kind === 'locked' ? 'مقفل' : 'غير صالح'
    await log.error('account', `الحساب @${lease.username} أصبح ${kindLabel} — ${detail.slice(0, 160)}`, {
      accountId: lease.id,
    })
    bus.emit('rate-limit:update', { accountId: lease.id })
    bus.requestStatsRefresh()
  }

  /** A request failed — circuit breaker counts consecutive failures. */
  async reportError(lease: AccountLease, error: string): Promise<void> {
    const current = await settings.get()
    const account = await getAccountByUsername(lease.username)
    const consec = (account?.consecFailures ?? 0) + 1
    const tripped = consec >= current.safety.maxConsecutiveFailures
    await markAccount(lease.id, {
      consecFailures: consec,
      failedRequests: { increment: 1 },
      healthScore: Math.max(0, (account?.healthScore ?? 100) - 10),
      lastError: error.slice(0, 500),
      ...(tripped
        ? { status: 'cooldown', cooldownUntil: new Date(Date.now() + 5 * 60_000) }
        : {}),
    })
    await log.warn('safety', `فشل طلب عبر @${lease.username} (${consec} متتالية) — ${error.slice(0, 140)}`, {
      accountId: lease.id,
    })
    if (tripped) {
      await log.warn(
        'safety',
        `قاطع الدائرة انفتح على @${lease.username} — تبريد 5 دقائق قبل إعادة المحاولة`,
        { accountId: lease.id },
      )
    }
    bus.emit('rate-limit:update', { accountId: lease.id })
  }

  /** A request succeeded — heal health and reset the breaker. */
  async reportSuccess(lease: AccountLease): Promise<void> {
    const account = await getAccountByUsername(lease.username)
    if (!account) return
    await markAccount(lease.id, {
      consecFailures: 0,
      healthScore: Math.min(100, account.healthScore + 2),
      ...(account.status === 'cooldown' ? { status: 'active', cooldownUntil: null } : {}),
    })
  }

  /** Stop the whole queue (panic button / quota exhaustion). */
  async panicStop(reason: string): Promise<void> {
    this.panicReason = reason
    bus.emit('engine:status', { paused: true, mode: await this.currentMode(), reason })
    await log.error('safety', `إيقاف احترازي للمحرك: ${reason}`)
    bus.requestStatsRefresh()
  }

  /** Resume after a panic stop. */
  async resume(): Promise<void> {
    if (!this.panicReason) return
    this.panicReason = null
    this.pacing.reset()
    bus.emit('engine:status', { paused: false, mode: await this.currentMode() })
    await log.success('safety', 'استؤنف تشغيل المحرك بعد الإيقاف الاحترازي')
    bus.requestStatsRefresh()
  }

  isPaused(): boolean {
    return this.panicReason !== null
  }

  panicReasonText(): string | null {
    return this.panicReason
  }

  /** Effective mode: explicit setting, or auto-resolved from the pool. */
  async currentMode(): Promise<'real' | 'demo'> {
    const current = await settings.get()
    if (current.mode === 'real' || current.mode === 'demo') return current.mode
    const pool = await loadPool()
    return pool.some((a) => !a.isDemo && a.status === 'active') ? 'real' : 'demo'
  }
}

export const guardian = new SafetyGuardian()
