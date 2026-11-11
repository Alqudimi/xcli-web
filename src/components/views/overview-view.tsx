'use client'

/**
 * Overview — engine KPIs, extraction chart, recent jobs and a live
 * activity feed. Everything refreshes via socket pushes.
 */
import { useMemo } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Activity, FileText, ShieldAlert, Users, Zap } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import {
  EmptyState,
  JobStatusBadge,
  LogLevelDot,
  PageHeader,
  SourceBadge,
  StatCard,
} from '@/components/common'
import { useLiveLogs, useOverview, useTimeseries, jobTypeLabel } from '@/hooks/use-engine'
import { formatNumber, formatUptime, shortDay, timeAgo } from '@/lib/format'

export function OverviewView({ onOpenJob }: { onOpenJob: (jobId: string) => void }) {
  const overview = useOverview()
  const timeseries = useTimeseries(14)
  const { logs } = useLiveLogs()

  const data = overview.data
  const chartData = useMemo(
    () =>
      (timeseries.data?.days ?? []).map((point) => ({
        ...point,
        label: shortDay(point.day),
      })),
    [timeseries.data],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="نظرة عامة"
        description="نبض المحرك لحظة بلحظة — الحسابات والوظائف والمنشورات المستخرجة"
      />

      {data?.engine.paused && (
        <div className="flex items-center gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm">
          <ShieldAlert className="size-5 shrink-0 text-rose-500" aria-hidden />
          <p>
            <span className="font-bold text-rose-600 dark:text-rose-300">المحرك متوقف احترازيًا. </span>
            {data.engine.pauseReason ?? 'لن تُنفَّذ طلبات جديدة حتى الاستئناف من الشريط العلوي.'}
          </p>
        </div>
      )}

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data ? (
          <>
            <StatCard
              label="المنشورات المستخرجة"
              value={formatNumber(data.posts.total)}
              sub={`+${formatNumber(data.posts.today)} اليوم`}
              icon={<FileText />}
              accent="positive"
            />
            <StatCard
              label="الوظائف"
              value={formatNumber(data.jobs.total)}
              sub={`${formatNumber(data.jobs.running)} نشطة · ${formatNumber(data.jobs.queued)} بالانتظار`}
              icon={<Zap />}
            />
            <StatCard
              label="الحسابات النشطة"
              value={`${formatNumber(data.accounts.active)}/${formatNumber(data.accounts.total)}`}
              sub={data.accounts.coolingDown > 0 ? `${formatNumber(data.accounts.coolingDown)} تحت التبريد` : 'كلها جاهزة'}
              icon={<Users />}
              accent={data.accounts.active === 0 ? 'danger' : 'default'}
            />
            <StatCard
              label="طلبات اليوم"
              value={formatNumber(data.requests.today)}
              sub={`من أصل ${formatNumber(data.requests.globalQuota)}`}
              icon={<Activity />}
              accent="warning"
            />
          </>
        ) : (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[86px] rounded-xl" />)
        )}
      </div>

      {/* Quota progress */}
      {data && (
        <Card className="py-0">
          <CardContent className="space-y-2 p-5">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">استهلاك الحصة اليومية العامة</span>
              <span className="tabular-nums text-muted-foreground">
                {formatNumber(data.requests.today)} / {formatNumber(data.requests.globalQuota)}
              </span>
            </div>
            <Progress
              value={Math.min(100, (data.requests.today / data.requests.globalQuota) * 100)}
              aria-label="نسبة استهلاك الحصة اليومية"
            />
            <p className="text-xs text-muted-foreground">
              عند بلوغ الحصة يتوقف المحرك تلقائيًا حمايةً للحسابات — تتجدد غدًا. مدة تشغيل المحرك:{' '}
              {formatUptime(data.engine.uptimeSec)}
            </p>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        {/* Extraction chart */}
        <Card className="py-0 xl:col-span-3">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">وتيرة الاستخراج — آخر 14 يومًا</CardTitle>
          </CardHeader>
          <CardContent className="px-2 pb-4">
            {chartData.length === 0 ? (
              <Skeleton className="h-64 w-full" />
            ) : (
              <div className="h-64" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                    <defs>
                      <linearGradient id="postsFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="requestsFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--chart-5)" stopOpacity={0.25} />
                        <stop offset="100%" stopColor="var(--chart-5)" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                      axisLine={false}
                      tickLine={false}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                      axisLine={false}
                      tickLine={false}
                      width={36}
                      allowDecimals={false}
                    />
                    <ChartTooltip
                      contentStyle={{
                        background: 'var(--popover)',
                        border: '1px solid var(--border)',
                        borderRadius: 12,
                        fontSize: 12,
                        color: 'var(--popover-foreground)',
                      }}
                      labelStyle={{ color: 'var(--popover-foreground)', fontWeight: 700 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="posts"
                      name="منشورات"
                      stroke="var(--chart-1)"
                      strokeWidth={2}
                      fill="url(#postsFill)"
                    />
                    <Area
                      type="monotone"
                      dataKey="requests"
                      name="طلبات"
                      stroke="var(--chart-5)"
                      strokeWidth={1.5}
                      strokeDasharray="4 3"
                      fill="url(#requestsFill)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Live activity */}
        <Card className="py-0 xl:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              النشاط الحي
              <span className="size-2 animate-soft-pulse rounded-full bg-emerald-500" aria-hidden />
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4">
            {logs.length === 0 ? (
              <EmptyState
                icon={<Activity />}
                title="لا نشاط بعد"
                description="أنشئ وظيفة استخراج وستظهر أحداثها هنا مباشرة."
              />
            ) : (
              <ul className="max-h-72 space-y-2.5 overflow-y-auto scroll-slim pl-1" aria-live="polite">
                {logs.slice(0, 12).map((entry) => (
                  <li key={entry.id} className="flex items-start gap-2.5 text-sm">
                    <span className="mt-1.5">
                      <LogLevelDot level={entry.level} />
                    </span>
                    <div className="min-w-0">
                      <p className="leading-snug">{entry.message}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {timeAgo(entry.createdAt)} · {categoryLabel(entry.category)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export function categoryLabel(category: string): string {
  const labels: Record<string, string> = {
    engine: 'المحرك',
    safety: 'الحماية',
    queue: 'الطابور',
    account: 'حساب',
    api: 'الواجهة',
    job: 'وظيفة',
  }
  return labels[category] ?? category
}

/** Compact recent-jobs list reused by the overview. */
export function RecentJobsList({
  jobs,
  onOpenJob,
}: {
  jobs: Array<{
    id: string
    type: string
    status: string
    source: string
    foundCount: number
    targetCount: number
    createdAt: string
  }>
  onOpenJob: (id: string) => void
}) {
  if (jobs.length === 0) {
    return <EmptyState icon={<Zap />} title="لا وظائف بعد" description="ابدأ بإنشاء وظيفة استخراج من صفحة الوظائف." />
  }
  return (
    <ul className="divide-y">
      {jobs.map((job) => (
        <li key={job.id}>
          <button
            onClick={() => onOpenJob(job.id)}
            className="flex w-full flex-wrap items-center gap-3 px-5 py-3.5 text-right transition-colors hover:bg-muted/60"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{jobTypeLabel(job.type)}</p>
              <p className="text-xs text-muted-foreground">{timeAgo(job.createdAt)}</p>
            </div>
            <SourceBadge source={job.source} />
            <span className="text-sm tabular-nums text-muted-foreground">
              {formatNumber(job.foundCount)}/{formatNumber(job.targetCount)}
            </span>
            <JobStatusBadge status={job.status} />
          </button>
        </li>
      ))}
    </ul>
  )
}
