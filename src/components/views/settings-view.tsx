'use client'

/**
 * Settings view — engine mode, queue behaviour, demo speed, the
 * GraphQL endpoint registry (with auto-discovery) and maintenance tools.
 */
import { useState } from 'react'
import {
  Sparkles,
  Database,
  FlaskConical,
  Globe,
  RefreshCcw,
  RotateCcw,
  Save,
  Trash2,
  Wifi,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/common'
import { useSettings, useUpdateSettings } from '@/hooks/use-engine'
import { api } from '@/lib/api'
import { useQueryClient } from '@tanstack/react-query'
import type { EngineSettings } from '@/lib/types'

export function SettingsView() {
  const settings = useSettings()
  const update = useUpdateSettings()
  const [draft, setDraft] = useState<EngineSettings | null>(null)
  const [endpointsDraft, setEndpointsDraft] = useState<Record<string, string>>({})
  const [discovering, setDiscovering] = useState(false)
  const [pruning, setPruning] = useState(false)
  const { toast } = useToast()
  const queryClient = useQueryClient()

  // Sync drafts when fresh settings arrive (render-time adjustment pattern).
  const incoming = settings.data ? JSON.stringify(settings.data) : null
  const [syncedFrom, setSyncedFrom] = useState<string | null>(null)
  if (incoming && incoming !== syncedFrom) {
    setSyncedFrom(incoming)
    const parsed = JSON.parse(incoming) as EngineSettings
    setDraft(parsed)
    setEndpointsDraft(parsed.endpoints)
  }

  if (settings.isLoading || !draft) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-52" />
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-44 rounded-xl" />
        ))}
      </div>
    )
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(settings.data)
  const usedOps = ['SearchTimeline', 'UserTweets', 'UserTweetsAndReplies', 'UserByScreenName', 'TweetDetail']

  const save = () =>
    update.mutate(
      { ...draft, endpoints: endpointsDraft },
      {
        onSuccess: () => setSyncedFrom(JSON.stringify({ ...draft, endpoints: endpointsDraft })),
      },
    )

  const discover = async () => {
    setDiscovering(true)
    try {
      const result = await api.discoverEndpoints()
      if (result.ok) {
        toast({
          title: 'نجح الاكتشاف التلقائي',
          description: `حُدّث ${result.updatedCount ?? 0} معرف عملية من حزم x.com مباشرة`,
        })
        await queryClient.invalidateQueries({ queryKey: ['settings'] })
      } else {
        toast({ title: 'تعذر الاكتشاف', description: result.message ?? 'جرّب لاحقًا أو أدخل المعرفات يدويًا', variant: 'destructive' })
      }
    } catch (err) {
      toast({ title: 'تعذر الاكتشاف', description: (err as Error).message, variant: 'destructive' })
    } finally {
      setDiscovering(false)
    }
  }

  const prune = async () => {
    setPruning(true)
    try {
      const result = await api.prune()
      toast({ title: 'اكتملت الصيانة', description: `حُذف ${result.deletedPosts.toLocaleString('ar')} منشور` })
      await queryClient.invalidateQueries()
    } catch (err) {
      toast({ title: 'تعذرت الصيانة', description: (err as Error).message, variant: 'destructive' })
    } finally {
      setPruning(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="الإعدادات"
        description="ضبط المحرك العميق — الوضع والطابور ونقاط النهاية والصيانة"
        actions={
          <Button disabled={!dirty || update.isPending} onClick={save} className="gap-2">
            <Save className="size-4" /> {update.isPending ? 'جارٍ الحفظ…' : 'حفظ الإعدادات'}
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Engine mode */}
        <Card className="py-0">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="size-4.5 text-primary" aria-hidden /> وضع التشغيل
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {(
              [
                { key: 'auto', title: 'تلقائي', desc: 'حقيقي عند توفر حساب نشط، وإلا تجريبي', icon: Globe },
                { key: 'real', title: 'حقيقي', desc: 'طلبات فعلية إلى x.com عبر حسابات المجمع', icon: Wifi },
                { key: 'demo', title: 'تجريبي', desc: 'بيانات محاكاة كاملة دون لمس x.com', icon: FlaskConical },
              ] as const
            ).map((mode) => (
              <button
                key={mode.key}
                onClick={() => setDraft((d) => (d ? { ...d, mode: mode.key } : d))}
                className={cn(
                  'flex w-full items-center gap-3 rounded-xl border p-4 text-right transition-all',
                  draft.mode === mode.key ? 'border-primary bg-primary/5' : 'hover:border-primary/40',
                )}
                aria-pressed={draft.mode === mode.key}
              >
                <mode.icon className={cn('size-5', draft.mode === mode.key ? 'text-primary' : 'text-muted-foreground')} aria-hidden />
                <div>
                  <p className="font-semibold">{mode.title}</p>
                  <p className="text-xs text-muted-foreground">{mode.desc}</p>
                </div>
              </button>
            ))}
          </CardContent>
        </Card>

        {/* Queue */}
        <Card className="py-0">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <RefreshCcw className="size-4.5 text-primary" aria-hidden /> سلوك الطابور
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>الوظائف المتزامنة</Label>
                <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-bold tabular-nums">{draft.queue.concurrency}</span>
              </div>
              <Slider
                value={[draft.queue.concurrency]}
                min={1}
                max={3}
                step={1}
                onValueChange={([v]) => setDraft((d) => (d ? { ...d, queue: { ...d.queue, concurrency: v } } : d))}
              />
              <p className="text-xs text-muted-foreground">
                وظيفة واحدة في كل مرة هي الخيار الأكثر أمانًا — التزامن يوزع الطلبات على حسابات مختلفة.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="maxRetries" className="text-xs">أقصى محاولات إعادة</Label>
                <Input
                  id="maxRetries"
                  type="number"
                  min={0}
                  max={10}
                  value={draft.queue.maxRetries}
                  onChange={(e) =>
                    setDraft((d) => (d ? { ...d, queue: { ...d.queue, maxRetries: Math.max(0, Number(e.target.value) || 0) } } : d))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="backoff" className="text-xs">تراجع المحاولات (ثانية)</Label>
                <Input
                  id="backoff"
                  type="number"
                  min={1}
                  max={120}
                  value={Math.round(draft.queue.retryBackoffMs / 1000)}
                  onChange={(e) =>
                    setDraft((d) =>
                      d ? { ...d, queue: { ...d.queue, retryBackoffMs: Math.max(1, Number(e.target.value) || 1) * 1000 } } : d,
                    )
                  }
                />
              </div>
            </div>
            <div className="space-y-3 border-t pt-4">
              <div className="flex items-center justify-between">
                <Label>تسريع الوضع التجريبي</Label>
                <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-bold tabular-nums">×{draft.demo.speedFactor}</span>
              </div>
              <Slider
                value={[draft.demo.speedFactor]}
                min={1}
                max={10}
                step={1}
                onValueChange={([v]) => setDraft((d) => (d ? { ...d, demo: { speedFactor: v } } : d))}
              />
              <p className="text-xs text-muted-foreground">
                يقصّر فترات الانتظار في الوضع التجريبي فقط — لا يؤثر على الحماية في الوضع الحقيقي إطلاقًا.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Endpoints registry */}
      <Card className="py-0">
        <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Globe className="size-4.5 text-primary" aria-hidden /> سجل نقاط النهاية (GraphQL)
          </CardTitle>
          <Button variant="outline" size="sm" className="gap-1.5" disabled={discovering} onClick={discover}>
            <RefreshCcw className={cn('size-4', discovering && 'animate-spin')} aria-hidden />
            {discovering ? 'جارٍ الاكتشاف…' : 'اكتشاف تلقائي'}
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs leading-relaxed text-muted-foreground">
            يغيّر X معرفات الاستعلام دوريًا. اضغط «اكتشاف تلقائي» ليقرأها المحرك من حزم x.com العامة
            مباشرة، أو حدّثها يدويًا من أي مصدر موثوق.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {usedOps.map((op) => (
              <div key={op} className="space-y-1.5">
                <Label htmlFor={`ep-${op}`} className="font-mono text-xs" dir="ltr">
                  {op}
                </Label>
                <Input
                  id={`ep-${op}`}
                  value={endpointsDraft[op] ?? ''}
                  onChange={(e) => setEndpointsDraft((prev) => ({ ...prev, [op]: e.target.value.trim() }))}
                  dir="ltr"
                  className="text-left font-mono text-xs"
                />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Maintenance */}
      <Card className="border-rose-500/25 py-0">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base text-rose-600 dark:text-rose-400">
            <Database className="size-4.5" aria-hidden /> الصيانة والتفريغ
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            يحذف هذا الإجراء كل المنشورات المستخرجة والسجلات القديمة من قاعدة البيانات — الوظائف
            والحسابات والإعدادات تبقى كما هي.
          </p>
          <Button variant="destructive" className="gap-2" disabled={pruning} onClick={prune}>
            {pruning ? <RotateCcw className="size-4 animate-spin" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
            {pruning ? 'جارٍ التنفيذ…' : 'تفريغ كل المنشورات'}
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
