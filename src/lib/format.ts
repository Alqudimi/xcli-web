/**
 * Arabic-first formatting helpers (numbers, dates, durations, relative time).
 * Intl APIs keep everything locale-correct without extra dependencies.
 */

const AR = 'ar'

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return new Intl.NumberFormat(AR, { notation: value >= 10000 ? 'compact' : 'standard' }).format(value)
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Intl.DateTimeFormat(AR, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso))
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Intl.DateTimeFormat(AR, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Intl.DateTimeFormat(AR, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(
    new Date(iso),
  )
}

/** "منذ 3 دقائق" style relative time. */
export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return '—'
  const rtf = new Intl.RelativeTimeFormat(AR, { numeric: 'auto' })
  const diffSec = Math.round((new Date(iso).getTime() - Date.now()) / 1000)
  const abs = Math.abs(diffSec)
  if (abs < 60) return rtf.format(Math.round(diffSec), 'second')
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour')
  return rtf.format(Math.round(diffSec / 86400), 'day')
}

/** "45 ثانية" / "3 دقائق و20 ثانية" / "ساعتان و5 دقائق". */
export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—'
  const totalSec = Math.max(0, Math.round(ms / 1000))
  const hours = Math.floor(totalSec / 3600)
  const minutes = Math.floor((totalSec % 3600) / 60)
  const seconds = totalSec % 60
  const parts: string[] = []
  if (hours > 0) parts.push(new Intl.NumberFormat(AR).format(hours))
  if (hours > 0) parts.push(hours === 1 ? 'ساعة' : hours === 2 ? 'ساعتان' : 'ساعات')
  if (minutes > 0) {
    parts.push(new Intl.NumberFormat(AR).format(minutes))
    parts.push(minutes === 1 ? 'دقيقة' : minutes === 2 ? 'دقيقتان' : 'دقائق')
  }
  if (hours === 0 && seconds > 0) {
    parts.push(new Intl.NumberFormat(AR).format(seconds))
    parts.push(seconds === 1 ? 'ثانية' : seconds === 2 ? 'ثانيتان' : 'ثوانٍ')
  }
  if (parts.length === 0) return 'أقل من ثانية'
  return parts.join(' ')
}

/** Uptime "3 أيام و4 ساعات". */
export function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (days > 0) return `${new Intl.NumberFormat(AR).format(days)} يوم و${new Intl.NumberFormat(AR).format(hours)} ساعة`
  if (hours > 0) return `${new Intl.NumberFormat(AR).format(hours)} ساعة و${new Intl.NumberFormat(AR).format(minutes)} دقيقة`
  return formatDuration(seconds * 1000)
}

/** Chart-friendly short day label: "09 نوف". */
export function shortDay(day: string): string {
  return new Intl.DateTimeFormat(AR, { month: 'short', day: 'numeric' }).format(new Date(day))
}

export function formatMs(ms: number): string {
  if (ms < 1000) return `${new Intl.NumberFormat(AR).format(ms)} م.ث`
  return `${(ms / 1000).toLocaleString(AR, { maximumFractionDigits: 1 })} ث`
}

export function formatSeconds(sec: number): string {
  if (sec < 60) return `${new Intl.NumberFormat(AR).format(sec)} ث`
  return `${Math.round(sec / 60).toLocaleString(AR)} د`
}
