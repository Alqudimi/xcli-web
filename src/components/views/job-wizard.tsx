'use client'

/**
 * Job creation wizard — pick a type, fill its dynamic form, review and
 * submit. Validation mirrors the engine's zod schemas client-side.
 */
import { useState } from 'react'
import {
  AtSign,
  Check,
  FileSearch,
  Info,
  MessageSquareText,
  UserRound,
  Zap,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Slider } from '@/components/ui/slider'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { useCreateJob } from '@/hooks/use-engine'
import type { JobType, SearchProduct } from '@/lib/types'

const TYPE_CARDS: Array<{
  key: JobType
  title: string
  description: string
  icon: typeof Zap
}> = [
  {
    key: 'search',
    title: 'بحث في المنشورات',
    description: 'ابحث بالكلمات الدلالية ومعاملات البحث المتقدمة (from: و since: و min_faves: …)',
    icon: FileSearch,
  },
  {
    key: 'user_timeline',
    title: 'منشورات حساب',
    description: 'استخرج آخر منشورات أي حساب مع خيارات تضمين الردود وإعادات النشر',
    icon: AtSign,
  },
  {
    key: 'tweet_detail',
    title: 'منشور وردوده',
    description: 'التفاصيل الكاملة لمنشور محدد مع كل الردود عليه',
    icon: MessageSquareText,
  },
  {
    key: 'user_info',
    title: 'معلومات حساب',
    description: 'الملف الكامل لحساب: المتابعون، عدد المنشورات، الوصف والتاريخ',
    icon: UserRound,
  },
]

export function JobWizard({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [step, setStep] = useState(0)
  const [type, setType] = useState<JobType | null>(null)

  // Form state
  const [query, setQuery] = useState('')
  const [product, setProduct] = useState<SearchProduct>('Latest')
  const [username, setUsername] = useState('')
  const [includeReplies, setIncludeReplies] = useState(false)
  const [includeRetweets, setIncludeRetweets] = useState(true)
  const [tweetUrl, setTweetUrl] = useState('')
  const [infoUsername, setInfoUsername] = useState('')
  const [targetCount, setTargetCount] = useState(100)
  const [priority, setPriority] = useState(5)

  const createJob = useCreateJob()

  const reset = () => {
    setStep(0)
    setType(null)
    setQuery('')
    setProduct('Latest')
    setUsername('')
    setIncludeReplies(false)
    setIncludeRetweets(true)
    setTweetUrl('')
    setInfoUsername('')
    setTargetCount(100)
    setPriority(5)
  }

  const paramsValid = (() => {
    switch (type) {
      case 'search':
        return query.trim().length >= 2
      case 'user_timeline':
        return /^@?[\w.]{1,20}$/.test(username.trim())
      case 'tweet_detail':
        return /(?:x|twitter)\.com\/\w+\/status(?:es)?\/\d{5,25}/i.test(tweetUrl.trim()) || /^\d{5,25}$/.test(tweetUrl.trim())
      case 'user_info':
        return /^@?[\w.]{1,20}$/.test(infoUsername.trim())
      default:
        return false
    }
  })()

  const submit = () => {
    if (!type) return
    const params: Record<string, unknown> =
      type === 'search'
        ? { query: query.trim(), product }
        : type === 'user_timeline'
          ? { username: username.trim().replace(/^@/, ''), includeReplies, includeRetweets }
          : type === 'tweet_detail'
            ? { tweetUrl: tweetUrl.trim() }
            : { username: infoUsername.trim().replace(/^@/, '') }

    createJob.mutate(
      {
        type,
        params,
        targetCount: type === 'user_info' ? 1 : targetCount,
        priority,
      },
      {
        onSuccess: () => {
          onOpenChange(false)
          reset()
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { onOpenChange(next); if (!next) reset() }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto scroll-slim sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>إنشاء وظيفة استخراج جديدة</DialogTitle>
          <DialogDescription>
            {step === 0 ? 'اختر نوع الاستخراج المناسب لهدفك' : 'املأ تفاصيل الوظيفة ثم أطلقها'}
          </DialogDescription>
        </DialogHeader>

        {step === 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {TYPE_CARDS.map((card) => (
              <button
                key={card.key}
                onClick={() => {
                  setType(card.key)
                  setStep(1)
                }}
                className={cn(
                  'group flex flex-col gap-2 rounded-xl border p-4 text-right transition-all hover:border-primary/50 hover:bg-primary/5',
                  type === card.key && 'border-primary bg-primary/5',
                )}
              >
                <card.icon className="size-6 text-primary" aria-hidden />
                <span className="font-semibold">{card.title}</span>
                <span className="text-xs leading-relaxed text-muted-foreground">{card.description}</span>
              </button>
            ))}
          </div>
        )}

        {step === 1 && type && (
          <div className="space-y-5">
            {/* Type-specific fields */}
            {type === 'search' && (
              <div className="space-y-2">
                <Label htmlFor="query">استعلام البحث</Label>
                <Input
                  id="query"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder='مثال: الذكاء الاصطناعي min_faves:100 lang:ar'
                  autoFocus
                />
                <p className="text-xs text-muted-foreground">
                  يدعم كل معاملات بحث X مثل <code className="font-mono text-[11px]">from:account</code> و{' '}
                  <code className="font-mono text-[11px]">since:2026-01-01</code>
                </p>
                <div className="space-y-2 pt-1">
                  <Label>نوع النتائج</Label>
                  <Select value={product} onValueChange={(v) => setProduct(v as SearchProduct)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Latest">الأحدث</SelectItem>
                      <SelectItem value="Top">الأكثر تفاعلًا</SelectItem>
                      <SelectItem value="Media">وسائط</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            {type === 'user_timeline' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="username">اسم المستخدم</Label>
                  <Input
                    id="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="مثال: elonmusk"
                    dir="ltr"
                    className="text-left"
                    autoFocus
                  />
                </div>
                <div className="space-y-3 rounded-lg border p-4">
                  <label className="flex cursor-pointer items-center justify-between gap-3">
                    <span className="text-sm">تضمين الردود</span>
                    <Checkbox checked={includeReplies} onCheckedChange={(v) => setIncludeReplies(Boolean(v))} />
                  </label>
                  <label className="flex cursor-pointer items-center justify-between gap-3">
                    <span className="text-sm">تضمين إعادات النشر</span>
                    <Checkbox checked={includeRetweets} onCheckedChange={(v) => setIncludeRetweets(Boolean(v))} />
                  </label>
                </div>
              </div>
            )}

            {type === 'tweet_detail' && (
              <div className="space-y-2">
                <Label htmlFor="tweetUrl">رابط المنشور أو معرّفه</Label>
                <Input
                  id="tweetUrl"
                  value={tweetUrl}
                  onChange={(e) => setTweetUrl(e.target.value)}
                  placeholder="https://x.com/user/status/123456789"
                  dir="ltr"
                  className="text-left"
                  autoFocus
                />
              </div>
            )}

            {type === 'user_info' && (
              <div className="space-y-2">
                <Label htmlFor="infoUsername">اسم المستخدم</Label>
                <Input
                  id="infoUsername"
                  value={infoUsername}
                  onChange={(e) => setInfoUsername(e.target.value)}
                  placeholder="مثال: elonmusk"
                  dir="ltr"
                  className="text-left"
                  autoFocus
                />
              </div>
            )}

            {/* Common options */}
            {type !== 'user_info' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>العدد المستهدف</Label>
                  <span className="rounded-md bg-muted px-2 py-0.5 text-sm font-bold tabular-nums">
                    {targetCount.toLocaleString('ar')}
                  </span>
                </div>
                <Slider
                  value={[targetCount]}
                  min={20}
                  max={2000}
                  step={20}
                  onValueChange={([v]) => setTargetCount(v)}
                />
                <p className="text-xs text-muted-foreground">
                  كل صفحة تجلب نحو 20 منشورًا — الأعداد الكبيرة تستغرق وقتًا أطول التزامًا بالإيقاع الآمن.
                </p>
              </div>
            )}

            <div className="space-y-2">
              <Label>الأولوية</Label>
              <Select value={String(priority)} onValueChange={(v) => setPriority(Number(v))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">عاجلة (1)</SelectItem>
                  <SelectItem value="3">مرتفعة (3)</SelectItem>
                  <SelectItem value="5">عادية (5)</SelectItem>
                  <SelectItem value="8">منخفضة (8)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-start gap-2.5 rounded-lg bg-primary/5 p-3 text-xs leading-relaxed text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <p>
                ستمر الطلبات عبر منظومة الحماية تلقائيًا: إيقاع أدمي بين الطلبات، احترام حدود الاستخدام لكل حساب،
                وتدوير الحسابات عند الاقتراب من الحدود.
              </p>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-start">
          {step === 1 && (
            <Button variant="outline" onClick={() => setStep(0)}>
              رجوع
            </Button>
          )}
          <Button
            onClick={submit}
            disabled={!paramsValid || createJob.isPending}
            className="gap-2"
          >
            {createJob.isPending ? 'جارٍ الإنشاء…' : <><Zap className="size-4" /> إطلاق الوظيفة</>}
          </Button>
          {step === 1 && paramsValid && (
            <span className="mr-auto flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
              <Check className="size-3.5" aria-hidden /> التفاصيل مكتملة
            </span>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
