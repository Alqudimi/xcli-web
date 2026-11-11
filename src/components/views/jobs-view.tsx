'use client'

/**
 * Jobs view — filterable list with lifecycle controls plus a detail
 * sheet showing progress, structured results and per-job logs.
 */
import { useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  CirclePause,
  CirclePlay,
  CircleX,
  RotateCcw,
  Trash2,
  Zap,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import {
  EmptyState,
  JobStatusBadge,
  LogLevelDot,
  PageHeader,
  SourceBadge,
} from '@/components/common'
import {
  useControlJob,
  useDeleteJob,
  useJob,
  useJobs,
  jobStatusLabel,
  jobTypeLabel,
} from '@/hooks/use-engine'
import { formatDateTime, formatNumber, timeAgo } from '@/lib/format'
import type { JobDto, UserResult, FocalResult } from '@/lib/types'
import { JobWizard } from './job-wizard'

const STATUS_OPTIONS = ['all', 'queued', 'running', 'paused', 'completed', 'failed', 'cancelled']

export function JobsView({
  openJobId,
  onOpenJob,
}: {
  openJobId: string | null
  onOpenJob: (id: string | null) => void
}) {
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('all')
  const [wizardOpen, setWizardOpen] = useState(false)

  const jobs = useJobs(page, status)

  return (
    <div className="space-y-6">
      <PageHeader
        title="الوظائف"
        description="طابور الاستخراج — إنشاء ومتابعة وتحكم كامل بدورة حياة كل وظيفة"
        actions={<Button onClick={() => setWizardOpen(true)} className="gap-2"><Zap className="size-4" /> وظيفة جديدة</Button>}
      />

      <div className="flex flex-wrap items-center gap-3">
        <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1) }}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS.map((s) => (
              <SelectItem key={s} value={s}>
                {s === 'all' ? 'كل الحالات' : jobStatusLabel(s)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {jobs.data && (
          <span className="text-sm text-muted-foreground">
            {formatNumber(jobs.data.total)} وظيفة
          </span>
        )}
      </div>

      {jobs.isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : jobs.data && jobs.data.items.length > 0 ? (
        <div className="space-y-3">
          {jobs.data.items.map((job) => (
            <JobRow key={job.id} job={job} onOpen={() => onOpenJob(job.id)} />
          ))}
          <Pagination
            page={page}
            total={Math.max(1, Math.ceil(jobs.data.total / 20))}
            onPage={setPage}
          />
        </div>
      ) : (
        <EmptyState
          icon={<Zap />}
          title={status === 'all' ? 'لا وظائف بعد' : 'لا نتائج لهذا الفلتر'}
          description="أنشئ أول وظيفة استخراج وستظهر هنا مع تقدمها المباشر."
          action={<Button onClick={() => setWizardOpen(true)} className="gap-2"><Zap className="size-4" /> إنشاء وظيفة</Button>}
        />
      )}

      <JobWizard open={wizardOpen} onOpenChange={setWizardOpen} />
      <JobDetailSheet jobId={openJobId} onClose={() => onOpenJob(null)} />
    </div>
  )
}

function JobRow({ job, onOpen }: { job: JobDto; onOpen: () => void }) {
  const control = useControlJob()
  const pct = job.targetCount > 0 ? Math.min(100, (job.foundCount / job.targetCount) * 100) : 0

  return (
    <Card className="py-0 transition-colors hover:border-primary/30">
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <button onClick={onOpen} className="text-right">
            <p className="font-semibold hover:text-primary">{summarize(job)}</p>
            <p className="text-xs text-muted-foreground">
              {jobTypeLabel(job.type)} · أُنشئت {timeAgo(job.createdAt)}
              {job.finishedAt ? ` · انتهت ${timeAgo(job.finishedAt)}` : ''}
            </p>
          </button>
          <div className="mr-auto flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-normal text-muted-foreground">
              أولوية {job.priority}
            </Badge>
            <SourceBadge source={job.source} />
            <JobStatusBadge status={job.status} />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Progress value={pct} className="h-2 flex-1" aria-label="تقدم الوظيفة" />
          <span className="text-sm font-bold tabular-nums">
            {formatNumber(job.foundCount)}
            <span className="font-normal text-muted-foreground">/{formatNumber(job.targetCount)}</span>
          </span>
        </div>

        {job.error && (
          <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">{job.error}</p>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" size="sm" onClick={onOpen}>
            التفاصيل
          </Button>
          {(job.status === 'running' || job.status === 'queued') && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => control.mutate({ id: job.id, action: 'pause' })}>
              <CirclePause className="size-4" /> إيقاف مؤقت
            </Button>
          )}
          {job.status === 'paused' && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => control.mutate({ id: job.id, action: 'resume' })}>
              <CirclePlay className="size-4" /> استئناف
            </Button>
          )}
          {job.status === 'failed' && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => control.mutate({ id: job.id, action: 'retry' })}>
              <RotateCcw className="size-4" /> إعادة المحاولة
            </Button>
          )}
          {['queued', 'running', 'paused', 'failed'].includes(job.status) && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => control.mutate({ id: job.id, action: 'cancel' })}>
              <CircleX className="size-4" /> إلغاء
            </Button>
          )}
        </div>
      </div>
    </Card>
  )
}

function JobDetailSheet({ jobId, onClose }: { jobId: string | null; onClose: () => void }) {
  const detail = useJob(jobId)
  const control = useControlJob()
  const remove = useDeleteJob()
  const job = detail.data?.job

  return (
    <Sheet open={Boolean(jobId)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="left" className="w-full overflow-y-auto scroll-slim sm:max-w-lg">
        <SheetHeader className="pb-0">
          <SheetTitle>{job ? summarize(job) : 'تفاصيل الوظيفة'}</SheetTitle>
          <SheetDescription>
            {job ? `${jobTypeLabel(job.type)} · ${jobStatusLabel(job.status)}` : ''}
          </SheetDescription>
        </SheetHeader>

        {!job ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-16 rounded-lg" />
            ))}
          </div>
        ) : (
          <div className="space-y-5 p-4 pb-8">
            {/* Progress block */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">التقدم</span>
                <span className="tabular-nums">
                  {formatNumber(job.foundCount)} / {formatNumber(job.targetCount)}
                  <span className="text-muted-foreground"> ({formatNumber(job.newCount)} جديد)</span>
                </span>
              </div>
              <Progress
                value={job.targetCount ? (job.foundCount / job.targetCount) * 100 : 0}
                aria-label="تقدم الوظيفة"
              />
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-muted/60 p-2.5">
                  <p className="text-lg font-bold tabular-nums">{formatNumber(job.pagesDone)}</p>
                  <p className="text-muted-foreground">صفحة</p>
                </div>
                <div className="rounded-lg bg-muted/60 p-2.5">
                  <p className="text-lg font-bold tabular-nums">{formatNumber(job.newCount)}</p>
                  <p className="text-muted-foreground">منشور جديد</p>
                </div>
                <div className="rounded-lg bg-muted/60 p-2.5">
                  <p className="text-lg font-bold tabular-nums">{formatNumber(job.foundCount - job.newCount)}</p>
                  <p className="text-muted-foreground">مكرر</p>
                </div>
              </div>
            </div>

            {/* Metadata */}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border p-4 text-sm">
              <div>
                <dt className="text-muted-foreground">أُنشئت</dt>
                <dd>{formatDateTime(job.createdAt)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">بدأت</dt>
                <dd>{formatDateTime(job.startedAt)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">انتهت</dt>
                <dd>{formatDateTime(job.finishedAt)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">المصدر</dt>
                <dd>{job.source === 'demo' ? 'تجريبي' : 'حقيقي'}</dd>
              </div>
            </dl>

            {/* Structured result */}
            {job.result?.user && <UserResultCard user={job.result.user as unknown as UserResult} />}
            {job.result?.focal && <FocalResultCard focal={job.result.focal as unknown as FocalResult} />}

            {/* Error */}
            {job.error && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-600 dark:text-rose-300">
                <p className="font-bold">آخر خطأ</p>
                <p className="mt-1 leading-relaxed">{job.error}</p>
              </div>
            )}

            {/* Controls */}
            <div className="flex flex-wrap gap-2">
              {job.status === 'paused' && (
                <Button size="sm" className="gap-1.5" onClick={() => control.mutate({ id: job.id, action: 'resume' })}>
                  <CirclePlay className="size-4" /> استئناف من آخر صفحة
                </Button>
              )}
              {job.status === 'failed' && (
                <Button size="sm" className="gap-1.5" onClick={() => control.mutate({ id: job.id, action: 'retry' })}>
                  <RotateCcw className="size-4" /> إعادة المحاولة
                </Button>
              )}
              <Button
                variant="destructive"
                size="sm"
                className="mr-auto gap-1.5"
                onClick={() => {
                  remove.mutate(job.id, { onSuccess: onClose })
                }}
              >
                <Trash2 className="size-4" /> حذف الوظيفة
              </Button>
            </div>

            {/* Logs */}
            <div>
              <p className="mb-2 text-sm font-bold">سجل الوظيفة</p>
              {detail.data.logs.length === 0 ? (
                <p className="text-sm text-muted-foreground">لا سجلات بعد.</p>
              ) : (
                <ul className="max-h-80 space-y-2 overflow-y-auto scroll-slim rounded-lg border p-3 font-mono text-xs leading-relaxed">
                  {detail.data.logs.map((entry) => (
                    <li key={entry.id} className={`log-row-${entry.level} flex gap-2`}>
                      <span className="shrink-0 text-muted-foreground" dir="ltr">
                        {new Date(entry.createdAt).toLocaleTimeString('en-GB')}
                      </span>
                      <span>{entry.message}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}

function UserResultCard({ user }: { user: UserResult }) {
  return (
    <div className="rounded-lg border p-4">
      <p className="mb-2 text-sm font-bold">نتيجة معلومات الحساب</p>
      <div className="flex items-center gap-3">
        <div className="flex size-11 items-center justify-center rounded-full bg-primary/15 font-bold text-primary">
          {user.name.slice(0, 1)}
        </div>
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-semibold">
            {user.name}
            {user.verified && <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">موثّق</Badge>}
          </p>
          <p className="text-xs text-muted-foreground" dir="ltr">@{user.handle}</p>
        </div>
      </div>
      {user.bio && <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{user.bio}</p>}
      <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
        <div className="rounded-lg bg-muted/60 p-2">
          <p className="font-bold tabular-nums">{formatNumber(user.followers)}</p>
          <p className="text-muted-foreground">متابع</p>
        </div>
        <div className="rounded-lg bg-muted/60 p-2">
          <p className="font-bold tabular-nums">{formatNumber(user.following)}</p>
          <p className="text-muted-foreground">يتابع</p>
        </div>
        <div className="rounded-lg bg-muted/60 p-2">
          <p className="font-bold tabular-nums">{formatNumber(user.tweets)}</p>
          <p className="text-muted-foreground">منشور</p>
        </div>
      </div>
      <Button variant="outline" size="sm" className="mt-3" asChild>
        <a href={user.profileUrl} target="_blank" rel="noreferrer noopener">فتح الملف على X</a>
      </Button>
    </div>
  )
}

function FocalResultCard({ focal }: { focal: FocalResult }) {
  return (
    <div className="rounded-lg border p-4">
      <p className="mb-2 text-sm font-bold">المنشور الرئيسي</p>
      <p className="text-sm leading-relaxed">{focal.text}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span dir="ltr">@{focal.authorHandle}</span>
        <span>❤ {formatNumber(focal.likeCount)}</span>
        <span>🔁 {formatNumber(focal.retweetCount)}</span>
        <span>💬 {formatNumber(focal.replyCount)}</span>
      </div>
      <Button variant="outline" size="sm" className="mt-3" asChild>
        <a href={focal.url} target="_blank" rel="noreferrer noopener">فتح المنشور على X</a>
      </Button>
    </div>
  )
}

function Pagination({ page, total, onPage }: { page: number; total: number; onPage: (p: number) => void }) {
  if (total <= 1) return null
  return (
    <div className="flex items-center justify-center gap-3 pt-2">
      <Button variant="outline" size="icon" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="الصفحة السابقة">
        <ChevronRight className="size-4" />
      </Button>
      <span className="text-sm tabular-nums text-muted-foreground">
        صفحة {page.toLocaleString('ar')} من {total.toLocaleString('ar')}
      </span>
      <Button variant="outline" size="icon" disabled={page >= total} onClick={() => onPage(page + 1)} aria-label="الصفحة التالية">
        <ChevronLeft className="size-4" />
      </Button>
    </div>
  )
}

function summarize(job: JobDto): string {
  const params = job.params
  switch (job.type) {
    case 'search':
      return `«${String(params.query ?? '')}»`
    case 'user_timeline':
      return `منشورات @${String(params.username ?? '')}`
    case 'tweet_detail':
      return `منشور ${String(params.tweetUrl ?? '').slice(-24)}`
    case 'user_info':
      return `معلومات @${String(params.username ?? '')}`
    default:
      return job.type
  }
}
