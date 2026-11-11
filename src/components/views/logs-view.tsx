'use client'

/**
 * Logs view — a hybrid: live terminal-style stream (socket) on top,
 * searchable history below. Filters apply to the historical part.
 */
import { useMemo, useState } from 'react'
import { Eraser, PauseCircle, PlayCircle, ScrollText, Terminal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { EmptyState, LogLevelDot, PageHeader } from '@/components/common'
import { useLiveLogs, useLogs } from '@/hooks/use-engine'
import { categoryLabel } from './overview-view'
import { formatDateTime, formatTime } from '@/lib/format'
import { cn } from '@/lib/utils'

const LEVELS = ['all', 'info', 'success', 'warn', 'error']
const CATEGORIES = ['all', 'engine', 'safety', 'queue', 'account', 'job', 'api']

export function LogsView() {
  const [live, setLive] = useState(true)
  const [level, setLevel] = useState('all')
  const [category, setCategory] = useState('all')
  const [page, setPage] = useState(1)

  const { logs, clear } = useLiveLogs()
  const history = useLogs({
    level: level === 'all' ? undefined : level,
    category: category === 'all' ? undefined : category,
    page,
  })

  const filteredLive = useMemo(
    () =>
      logs.filter(
        (l) =>
          (level === 'all' || l.level === level) && (category === 'all' || l.category === category),
      ),
    [logs, level, category],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="السجلات"
        description="بث حي لكل ما يحدث داخل المحرك — الحماية والطابور والوظائف"
        actions={
          <>
            <div className="flex items-center gap-2 text-sm">
              <Switch checked={live} onCheckedChange={setLive} aria-label="تشغيل البث الحي" />
              {live ? 'البث الحي مفعّل' : 'البث الحي موقوف'}
            </div>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={clear}>
              <Eraser className="size-4" /> تفريغ الشاشة
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <Select value={level} onValueChange={(v) => { setLevel(v); setPage(1) }}>
          <SelectTrigger className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LEVELS.map((l) => (
              <SelectItem key={l} value={l}>
                {l === 'all' ? 'كل المستويات' : levelLabel(l)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={category} onValueChange={(v) => { setCategory(v); setPage(1) }}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>
                {c === 'all' ? 'كل الفئات' : categoryLabel(c)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Live terminal */}
      <Card className="py-0">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            {live ? (
              <PauseCircle className="size-4.5 text-primary" aria-hidden />
            ) : (
              <PlayCircle className="size-4.5 text-muted-foreground" aria-hidden />
            )}
            البث الحي
            {live && <span className="size-2 animate-soft-pulse rounded-full bg-emerald-500" aria-hidden />}
          </CardTitle>
        </CardHeader>
        <CardContent className="pb-4">
          <div className="max-h-96 overflow-y-auto scroll-slim rounded-lg border bg-zinc-950 p-4 font-mono text-xs leading-loose text-zinc-200" dir="rtl">
            {filteredLive.length === 0 ? (
              <p className="py-8 text-center text-zinc-500">
                {live ? 'بانتظار الأحداث… كل عملية في المحرك ستظهر هنا فورًا' : 'البث موقوف — فعّله من الأعلى'}
              </p>
            ) : (
              filteredLive.map((entry) => (
                <div key={entry.id} className={cn('flex items-start gap-2', `log-row-${entry.level}`)}>
                  <span className="shrink-0 text-zinc-500" dir="ltr">
                    {formatTime(entry.createdAt)}
                  </span>
                  <span className="shrink-0 text-zinc-500">[{categoryLabel(entry.category)}]</span>
                  <span className="min-w-0 break-words">{entry.message}</span>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* History */}
      <Card className="py-0">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <ScrollText className="size-4.5 text-primary" aria-hidden /> السجل التاريخي
          </CardTitle>
        </CardHeader>
        <CardContent className="pb-4">
          {history.isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-9 rounded-md" />
              ))}
            </div>
          ) : history.data && history.data.items.length > 0 ? (
            <>
              <ul className="divide-y rounded-lg border">
                {history.data.items.map((entry) => (
                  <li key={entry.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
                    <span className="mt-1.5">
                      <LogLevelDot level={entry.level} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="leading-snug">{entry.message}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {formatDateTime(entry.createdAt)} · {categoryLabel(entry.category)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex items-center justify-center gap-3">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  السابق
                </Button>
                <span className="text-xs tabular-nums text-muted-foreground">
                  صفحة {page.toLocaleString('ar')} من {Math.max(1, Math.ceil(history.data.total / 50)).toLocaleString('ar')}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= Math.ceil(history.data.total / 50)}
                  onClick={() => setPage(page + 1)}
                >
                  التالي
                </Button>
              </div>
            </>
          ) : (
            <EmptyState
              icon={<Terminal />}
              title="لا سجلات مطابقة"
              description="غيّر الفلاتر أو انتظر نشاطًا جديدًا."
            />
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function levelLabel(level: string): string {
  const labels: Record<string, string> = {
    info: 'معلومة',
    success: 'نجاح',
    warn: 'تحذير',
    error: 'خطأ',
  }
  return labels[level] ?? level
}
