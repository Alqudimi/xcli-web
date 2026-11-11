'use client'

/**
 * Small shared building blocks used across every view.
 */
import type { ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { AccountDto, JobStatus, LogLevel } from '@/lib/types'

// ─────────────────────────── status badges ───────────────────────────

const JOB_STATUS_STYLES: Record<string, { label: string; className: string }> = {
  queued: { label: 'في الطابور', className: 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-300 border-zinc-500/25' },
  running: { label: 'قيد التنفيذ', className: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' },
  paused: { label: 'متوقفة مؤقتًا', className: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' },
  completed: { label: 'مكتملة', className: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30' },
  failed: { label: 'فاشلة', className: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30' },
  cancelled: { label: 'ملغاة', className: 'bg-zinc-500/15 text-zinc-500 dark:text-zinc-400 border-zinc-500/25' },
}

export function JobStatusBadge({ status }: { status: JobStatus | string }) {
  const style = JOB_STATUS_STYLES[status] ?? {
    label: status,
    className: 'bg-zinc-500/15 text-zinc-500 border-zinc-500/25',
  }
  return (
    <Badge variant="outline" className={cn('gap-1.5 font-medium', style.className)}>
      {status === 'running' && (
        <span className="size-1.5 rounded-full bg-current animate-soft-pulse" aria-hidden />
      )}
      {style.label}
    </Badge>
  )
}

const ACCOUNT_STATUS_STYLES: Record<string, { label: string; className: string }> = {
  active: { label: 'نشط', className: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' },
  cooldown: { label: 'تحت التبريد', className: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' },
  disabled: { label: 'معطّل', className: 'bg-zinc-500/15 text-zinc-500 dark:text-zinc-400 border-zinc-500/25' },
  banned: { label: 'محظور', className: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30' },
  locked: { label: 'مقفل', className: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30' },
  invalid: { label: 'غير صالح', className: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30' },
}

export function AccountStatusBadge({ account }: { account: AccountDto }) {
  if (account.isDemo) {
    return (
      <Badge variant="outline" className="bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30">
        محاكاة
      </Badge>
    )
  }
  const style = ACCOUNT_STATUS_STYLES[account.status] ?? {
    label: account.status,
    className: 'bg-zinc-500/15 text-zinc-500 border-zinc-500/25',
  }
  return (
    <Badge variant="outline" className={cn('font-medium', style.className)}>
      {style.label}
    </Badge>
  )
}

export function SourceBadge({ source }: { source: string }) {
  return source === 'demo' ? (
    <Badge variant="outline" className="bg-violet-500/10 text-violet-600 dark:text-violet-300 border-violet-500/25 font-normal">
      تجريبي
    </Badge>
  ) : (
    <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border-emerald-500/25 font-normal">
      حقيقي
    </Badge>
  )
}

export function LogLevelDot({ level }: { level: LogLevel | string }) {
  const colors: Record<string, string> = {
    error: 'bg-rose-500',
    warn: 'bg-amber-500',
    success: 'bg-emerald-500',
    info: 'bg-zinc-400',
  }
  return <span className={cn('size-2 shrink-0 rounded-full', colors[level] ?? 'bg-zinc-400')} aria-hidden />
}

// ─────────────────────────── KPI card ─────────────────────────

export function StatCard({
  label,
  value,
  sub,
  icon,
  accent = 'default',
}: {
  label: string
  value: ReactNode
  sub?: ReactNode
  icon?: ReactNode
  accent?: 'default' | 'positive' | 'warning' | 'danger'
}) {
  const accents: Record<string, string> = {
    default: 'text-primary',
    positive: 'text-emerald-500',
    warning: 'text-amber-500',
    danger: 'text-rose-500',
  }
  return (
    <Card className="py-0 transition-colors hover:border-primary/30">
      <CardContent className="flex items-center gap-4 p-5">
        {icon && (
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10">
            <div className={cn('[&>svg]:size-5', accents[accent])}>{icon}</div>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-muted-foreground">{label}</p>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums leading-none">{value}</span>
            {sub && <span className="truncate text-xs text-muted-foreground">{sub}</span>}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

// ─────────────────────────── misc ─────────────────────────────

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed py-14 text-center">
      {icon && <div className="text-muted-foreground/60 [&>svg]:size-10">{icon}</div>}
      <div className="space-y-1">
        <p className="font-semibold">{title}</p>
        {description && <p className="mx-auto max-w-sm text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  )
}

export function HealthBar({ score }: { score: number }) {
  const tone = score >= 70 ? 'bg-emerald-500' : score >= 40 ? 'bg-amber-500' : 'bg-rose-500'
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={`صحة الحساب ${score}%`}>
      <div className={cn('h-full rounded-full transition-all', tone)} style={{ width: `${Math.max(3, score)}%` }} />
    </div>
  )
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
