/**
 * Logs repository + the application logger. `logEvent` is THE way engine
 * code records anything: it persists, prints and broadcasts to dashboards.
 */
import { bus } from '../events/bus'
import { db } from './db'
import { LOG_RETENTION_ROWS } from '../config/constants'

export type LogLevel = 'info' | 'success' | 'warn' | 'error'
export type LogCategory = 'engine' | 'safety' | 'queue' | 'account' | 'api' | 'job'

export interface LogDto {
  id: string
  level: LogLevel
  category: LogCategory
  message: string
  meta: Record<string, unknown> | null
  accountId: string | null
  jobId: string | null
  createdAt: string
}

export interface LogInput {
  level: LogLevel
  category: LogCategory
  message: string
  meta?: Record<string, unknown>
  accountId?: string | null
  jobId?: string | null
}

function toDto(row: {
  id: string
  level: string
  category: string
  message: string
  metaJson: string | null
  accountId: string | null
  jobId: string | null
  createdAt: Date
}): LogDto {
  return {
    id: row.id,
    level: row.level as LogLevel,
    category: row.category as LogCategory,
    message: row.message,
    meta: row.metaJson ? (JSON.parse(row.metaJson) as Record<string, unknown>) : null,
    accountId: row.accountId,
    jobId: row.jobId,
    createdAt: row.createdAt.toISOString(),
  }
}

/** Persist + broadcast a single log entry. Fire-and-forget safe. */
export async function logEvent(input: LogInput): Promise<LogDto | null> {
  try {
    const row = await db.engineLog.create({
      data: {
        level: input.level,
        category: input.category,
        message: input.message,
        metaJson: input.meta ? JSON.stringify(input.meta) : null,
        accountId: input.accountId ?? null,
        jobId: input.jobId ?? null,
      },
    })
    const dto = toDto(row)
    bus.emit('log:new', { id: dto.id })
    bus.requestStatsRefresh()
    const icon = input.level === 'error' ? '✗' : input.level === 'warn' ? '!' : input.level === 'success' ? '✓' : '·'
    console.log(`[${input.category}] ${icon} ${input.message}`)
    return dto
  } catch (err) {
    console.error('logger failure:', err)
    return null
  }
}

/** Convenience wrappers keep call sites short and readable. */
export const log = {
  info: (category: LogCategory, message: string, extra: Partial<LogInput> = {}) =>
    logEvent({ level: 'info', category, message, ...extra }),
  success: (category: LogCategory, message: string, extra: Partial<LogInput> = {}) =>
    logEvent({ level: 'success', category, message, ...extra }),
  warn: (category: LogCategory, message: string, extra: Partial<LogInput> = {}) =>
    logEvent({ level: 'warn', category, message, ...extra }),
  error: (category: LogCategory, message: string, extra: Partial<LogInput> = {}) =>
    logEvent({ level: 'error', category, message, ...extra }),
}

export interface LogFilters {
  level?: string
  category?: string
  jobId?: string
  page?: number
  pageSize?: number
}

export async function listLogs(filters: LogFilters = {}): Promise<{ items: LogDto[]; total: number }> {
  const page = Math.max(1, filters.page ?? 1)
  const pageSize = Math.min(200, Math.max(1, filters.pageSize ?? 50))
  const where: { level?: string; category?: string; jobId?: string } = {}
  if (filters.level) where.level = filters.level
  if (filters.category) where.category = filters.category
  if (filters.jobId) where.jobId = filters.jobId
  const [rows, total] = await Promise.all([
    db.engineLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.engineLog.count({ where }),
  ])
  return { items: rows.map(toDto), total }
}

/** Fetch full log rows by ids (used by the socket "log:new" push). */
export async function getLogsByIds(ids: string[]): Promise<LogDto[]> {
  if (ids.length === 0) return []
  const rows = await db.engineLog.findMany({ where: { id: { in: ids } } })
  const order = new Map(ids.map((id, i) => [id, i]))
  return rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)).map(toDto)
}

/** Keep the table bounded so SQLite stays fast. */
export async function pruneLogs(): Promise<void> {
  const total = await db.engineLog.count()
  if (total <= LOG_RETENTION_ROWS) return
  await db.engineLog.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 7) } },
  })
}
