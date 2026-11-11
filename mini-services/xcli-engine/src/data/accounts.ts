/**
 * Accounts repository — all persistence for the X account pool.
 * Returns plain DTOs (ISO date strings, masked secrets) safe to send to UI.
 */
import type { Prisma } from '@prisma/client'
import type { AccountLease } from '../core/types'
import { decryptSecret, encryptSecret, maskSecret } from '../utils/crypto'
import { pick } from '../utils/random'
import { USER_AGENT_POOL } from '../config/constants'
import { db } from './db'

export interface AccountDto {
  id: string
  username: string
  displayName: string | null
  isDemo: boolean
  status: string
  healthScore: number
  totalRequests: number
  failedRequests: number
  requestsToday: number
  requestsHour: number
  lastUsedAt: string | null
  lastError: string | null
  cooldownUntil: string | null
  createdAt: string
  authTokenMasked: string
  ct0Masked: string | null
  userAgent: string
  rateLimits: Array<{
    endpoint: string
    limit: number
    remaining: number
    resetAt: string | null
  }>
}

/** Account row WITH its rate limits (the shape every consumer uses). */
export type AccountRow = Prisma.XAccountGetPayload<{ include: { rateLimits: true } }>

function toDto(row: AccountRow): AccountDto {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    isDemo: row.isDemo,
    status: row.status,
    healthScore: row.healthScore,
    totalRequests: row.totalRequests,
    failedRequests: row.failedRequests,
    requestsToday: row.requestsToday,
    requestsHour: row.requestsHour,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    lastError: row.lastError,
    cooldownUntil: row.cooldownUntil?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    authTokenMasked: maskSecret(decryptSecret(row.authTokenEnc)),
    ct0Masked: row.ct0Enc ? maskSecret(decryptSecret(row.ct0Enc)) : null,
    userAgent: row.userAgent,
    rateLimits: row.rateLimits.map((rl) => ({
      endpoint: rl.endpoint,
      limit: rl.limit,
      remaining: rl.remaining,
      resetAt: rl.resetAt?.toISOString() ?? null,
    })),
  }
}

export async function listAccounts(): Promise<AccountDto[]> {
  const rows = await db.xAccount.findMany({
    orderBy: [{ isDemo: 'asc' }, { createdAt: 'desc' }],
    include: { rateLimits: true },
  })
  return rows.map(toDto)
}

export async function getAccountDto(id: string): Promise<AccountDto | null> {
  const row = await db.xAccount.findUnique({ where: { id }, include: { rateLimits: true } })
  return row ? toDto(row) : null
}

export interface CreateAccountInput {
  username: string
  authToken: string
  ct0?: string | null
  displayName?: string | null
  isDemo?: boolean
}

export async function createAccount(input: CreateAccountInput): Promise<AccountDto> {
  const username = input.username.trim().replace(/^@/, '')
  const existing = await db.xAccount.findUnique({ where: { username } })
  if (existing) {
    // Re-adding an account simply refreshes its credentials.
    const updated = await db.xAccount.update({
      where: { username },
      data: {
        authTokenEnc: encryptSecret(input.authToken.trim()),
        ct0Enc: input.ct0?.trim() ? encryptSecret(input.ct0.trim()) : null,
        displayName: input.displayName ?? null,
        status: 'active',
        healthScore: 100,
        consecFailures: 0,
        lastError: null,
        cooldownUntil: null,
      },
      include: { rateLimits: true },
    })
    return toDto(updated)
  }
  const created = await db.xAccount.create({
    data: {
      username,
      displayName: input.displayName ?? null,
      isDemo: input.isDemo ?? false,
      authTokenEnc: encryptSecret(input.authToken.trim()),
      ct0Enc: input.ct0?.trim() ? encryptSecret(input.ct0.trim()) : null,
      userAgent: pick(USER_AGENT_POOL),
    },
    include: { rateLimits: true },
  })
  return toDto(created)
}

export async function updateAccount(
  id: string,
  patch: { status?: string; displayName?: string | null },
): Promise<AccountDto | null> {
  const row = await db.xAccount.update({
    where: { id },
    data: patch,
    include: { rateLimits: true },
  })
  return toDto(row)
}

export async function deleteAccount(id: string): Promise<boolean> {
  const row = await db.xAccount.delete({ where: { id } }).catch(() => null)
  return row !== null
}

/** Decrypt an account row into a lease the HTTP client can use. */
export function toLease(row: AccountRow): AccountLease {
  return {
    id: row.id,
    username: row.username,
    isDemo: row.isDemo,
    authToken: decryptSecret(row.authTokenEnc),
    ct0: row.ct0Enc ? decryptSecret(row.ct0Enc) : null,
    userAgent: row.userAgent,
  }
}

/** Load all accounts (with limits) for the rotation strategy. */
export async function loadPool(): Promise<AccountRow[]> {
  return db.xAccount.findMany({ include: { rateLimits: true } })
}

export async function getAccountByUsername(username: string): Promise<AccountRow | null> {
  return db.xAccount.findUnique({ where: { username }, include: { rateLimits: true } })
}

/** Persist a status/health/cooldown change on an account. */
export async function markAccount(id: string, patch: Prisma.XAccountUpdateInput): Promise<void> {
  await db.xAccount.update({ where: { id }, data: patch })
}

/** Mirror rate-limit headers onto the account's per-endpoint state. */
export async function upsertRateLimit(
  accountId: string,
  endpoint: string,
  limit: number,
  remaining: number,
  resetAt: Date,
): Promise<void> {
  await db.rateLimit.upsert({
    where: { accountId_endpoint: { accountId, endpoint } },
    create: { accountId, endpoint, limit, remaining, resetAt },
    update: { limit, remaining, resetAt },
  })
}

/**
 * Count a served request, rolling the daily/hourly buckets when they are
 * stale. Cheap single UPDATE — safe to call on every request.
 */
export async function countRequest(accountId: string): Promise<void> {
  const row = await db.xAccount.findUnique({ where: { id: accountId } })
  if (!row) return
  const now = new Date()
  const todayKey = todayStart(now)
  const hourKey = hourStart(now)
  const dayRolled = !row.quotaDate || row.quotaDate < todayKey
  const hourRolled = !row.hourBucket || row.hourBucket < hourKey
  await db.xAccount.update({
    where: { id: accountId },
    data: {
      totalRequests: { increment: 1 },
      requestsToday: dayRolled ? 1 : { increment: 1 },
      quotaDate: dayRolled ? todayKey : undefined,
      requestsHour: hourRolled ? 1 : { increment: 1 },
      hourBucket: hourRolled ? hourKey : undefined,
      lastUsedAt: now,
    },
  })
}

// ─────────────────────────── Helpers ────────────────────────────

export function todayStart(at: Date = new Date()): Date {
  const d = new Date(at)
  d.setUTCHours(0, 0, 0, 0)
  return d
}

export function hourStart(at: Date = new Date()): Date {
  const d = new Date(at)
  d.setUTCMinutes(0, 0, 0)
  return d
}

export function isoDateKey(at: Date = new Date()): string {
  return todayStart(at).toISOString().slice(0, 10)
}
