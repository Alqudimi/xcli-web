/**
 * Usage & stats repository — daily rollups for charts, quota checks and
 * the overview KPI payload consumed by the dashboard.
 */
import { db } from './db'
import { isoDateKey } from './accounts'

/** Bump today's rollup row (requests, posts found, distinct accounts). */
export async function bumpDailyUsage(delta: {
  requests?: number
  postsFound?: number
  accountUsed?: boolean
}): Promise<void> {
  const date = isoDateKey()
  const row = await db.dailyUsage.findUnique({ where: { date } })
  if (!row) {
    await db.dailyUsage.create({
      data: {
        date,
        requests: delta.requests ?? 0,
        postsFound: delta.postsFound ?? 0,
        accountsUsed: delta.accountUsed ? 1 : 0,
      },
    })
    return
  }
  await db.dailyUsage.update({
    where: { date },
    data: {
      requests: { increment: delta.requests ?? 0 },
      postsFound: { increment: delta.postsFound ?? 0 },
      accountsUsed: row.accountsUsed + (delta.accountUsed ? 1 : 0),
    },
  })
}

/** Requests per day for the usage chart (last N days, zero-filled). */
export async function requestsPerDay(days: number): Promise<Array<{ day: string; requests: number }>> {
  const rows = await db.dailyUsage.findMany({ orderBy: { date: 'asc' } })
  const byDay = new Map(rows.map((r) => [r.date, r.requests]))
  const out: Array<{ day: string; requests: number }> = []
  const cursor = new Date()
  cursor.setUTCHours(0, 0, 0, 0)
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(cursor)
    d.setUTCDate(d.getUTCDate() - i)
    const key = d.toISOString().slice(0, 10)
    out.push({ day: key, requests: byDay.get(key) ?? 0 })
  }
  return out
}

/** Today's global request count (for the global daily quota check). */
export async function globalRequestsToday(): Promise<number> {
  const row = await db.dailyUsage.findUnique({ where: { date: isoDateKey() } })
  return row?.requests ?? 0
}
