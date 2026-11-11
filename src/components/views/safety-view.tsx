'use client'

/**
 * Safety view — the anti-ban control center: preset switching, deep
 * customization of every protection parameter, and explanations of
 * how each subsystem protects the accounts.
 */
import { useState } from 'react'
import {
  Activity,
  AlarmClock,
  BatteryCharging,
  Gauge,
  RotateCw,
  Save,
  ShieldCheck,
  Timer,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/common'
import { useApplyPreset, usePresets, useSettings, useUpdateSettings } from '@/hooks/use-engine'
import { formatMs, formatSeconds } from '@/lib/format'
import type { SafetySettings } from '@/lib/types'

export function SafetyView() {
  const settings = useSettings()
  const presets = usePresets()
  const applyPreset = useApplyPreset()
  const update = useUpdateSettings()
  const [draft, setDraft] = useState<SafetySettings | null>(null)

  // Sync the editable draft when fresh settings arrive — state adjustment
  // during render (the React-endorsed prop-change pattern), not in an effect.
  const incoming = settings.data ? JSON.stringify(settings.data.safety) : null
  const [syncedFrom, setSyncedFrom] = useState<string | null>(null)
  if (incoming && incoming !== syncedFrom) {
    setSyncedFrom(incoming)
    setDraft(JSON.parse(incoming) as SafetySettings)
  }

  if (settings.isLoading || !draft) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-40 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-96 rounded-xl" />
      </div>
    )
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(settings.data?.safety)

  const patch = (partial: Partial<SafetySettings>) =>
    setDraft((d) => (d ? { ...d, ...partial, preset: 'custom' } : d))

  return (
    <div className="space-y-6">
      <PageHeader
        title="منظومة الحماية"
        description="كل ما يحمي حساباتك من الحظر — من الإيقاع الأدمي إلى قواطع الدائرة والتبريد التلقائي"
        actions={
          <Button
            disabled={!dirty || update.isPending}
            onClick={() => update.mutate({ ...(settings.data as NonNullable<typeof settings.data>), safety: draft })}
            className="gap-2"
          >
            <Save className="size-4" /> {update.isPending ? 'جارٍ الحفظ…' : 'حفظ التخصيصات'}
          </Button>
        }
      />

      {/* Presets */}
      <div className="grid gap-4 md:grid-cols-3">
        {presets.data?.items.map((preset) => {
          const active = settings.data?.safety.preset === preset.key
          return (
            <button
              key={preset.key}
              disabled={applyPreset.isPending}
              onClick={() => applyPreset.mutate(preset.key)}
              className={cn(
                'flex flex-col gap-2.5 rounded-xl border p-5 text-right transition-all',
                active
                  ? 'border-primary bg-primary/5 shadow-sm'
                  : 'hover:border-primary/40 hover:bg-primary/[0.03]',
              )}
              aria-pressed={active}
            >
              <div className="flex items-center justify-between">
                <span className={cn('flex size-10 items-center justify-center rounded-xl', active ? 'bg-primary text-primary-foreground' : 'bg-primary/10 text-primary')}>
                  <ShieldCheck className="size-5" aria-hidden />
                </span>
                {active && <Badge className="gap-1">مفعّل</Badge>}
              </div>
              <div>
                <p className="font-bold">{preset.label}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{preset.description}</p>
              </div>
              <div className="mt-auto grid grid-cols-2 gap-x-3 gap-y-1 border-t pt-3 text-[11px] text-muted-foreground">
                <span>تأخير الطلبات: <b className="text-foreground">{formatMs(preset.values.minDelayMs)}–{formatMs(preset.values.maxDelayMs)}</b></span>
                <span>هامش الحدود: <b className="text-foreground">{preset.values.rateLimitReservePct}%</b></span>
                <span>حصة يومية/حساب: <b className="text-foreground">{preset.values.dailyQuotaPerAccount}</b></span>
                <span>حصة كل ساعة: <b className="text-foreground">{preset.values.hourlyQuotaPerAccount}</b></span>
              </div>
            </button>
          )
        })}
      </div>

      {/* Current mode banner */}
      {dirty && (
        <p className="rounded-lg bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
          لديك تعديلات غير محفوظة — ستُوسم الإعدادات كـ «مخصّص» عند الحفظ.
        </p>
      )}

      {/* Deep customization */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="py-0">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Timer className="size-4.5 text-primary" aria-hidden /> الإيقاع الأدمي
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>التأخير بين الطلبات</Label>
                <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-bold tabular-nums">
                  {formatMs(draft.minDelayMs)} – {formatMs(draft.maxDelayMs)}
                </span>
              </div>
              <Slider
                value={[draft.minDelayMs]}
                min={500}
                max={30_000}
                step={500}
                onValueChange={([v]) => patch({ minDelayMs: Math.min(v, draft.maxDelayMs - 500) })}
                aria-label="أدنى تأخير"
              />
              <Slider
                value={[draft.maxDelayMs]}
                min={1_000}
                max={60_000}
                step={500}
                onValueChange={([v]) => patch({ maxDelayMs: Math.max(v, draft.minDelayMs + 500) })}
                aria-label="أقصى تأخير"
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                ينتظر المحرك مدة عشوائية بين هذين الحدين قبل كل طلب لكل حساب — محاكاةً لسلوك الإنسان
                في التصفح.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>الراحة الدورية كل</Label>
                <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-bold tabular-nums">
                  {draft.restEveryNRequests} طلب
                </span>
              </div>
              <Slider
                value={[draft.restEveryNRequests]}
                min={5}
                max={200}
                step={5}
                onValueChange={([v]) => patch({ restEveryNRequests: v })}
                aria-label="عدد الطلبات بين الراحات"
              />
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5">
                  <Label htmlFor="restMin" className="text-xs">أقصر راحة (ثانية)</Label>
                  <Input
                    id="restMin"
                    type="number"
                    min={5}
                    value={Math.round(draft.restMinMs / 1000)}
                    onChange={(e) => patch({ restMinMs: Math.max(5, Number(e.target.value)) * 1000 })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="restMax" className="text-xs">أطول راحة (ثانية)</Label>
                  <Input
                    id="restMax"
                    type="number"
                    min={10}
                    value={Math.round(draft.restMaxMs / 1000)}
                    onChange={(e) => patch({ restMaxMs: Math.max(10, Number(e.target.value)) * 1000 })}
                  />
                </div>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                كل عدة طلبات يترك المحرك الحساب «يرتاح» دقيقة أو أكثر — تمامًا كما يبتعد الإنسان عن
                الشاشة.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="py-0">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Gauge className="size-4.5 text-primary" aria-hidden /> الحصص والحدود
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>هامش الأمان من حدود X</Label>
                <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-bold tabular-nums">{draft.rateLimitReservePct}%</span>
              </div>
              <Slider
                value={[draft.rateLimitReservePct]}
                min={0}
                max={90}
                step={5}
                onValueChange={([v]) => patch({ rateLimitReservePct: v })}
                aria-label="هامش حدود الاستخدام"
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                يوقف المحرك استخدام الحساب لنقطة نهاية معينة قبل استنفاد حده الرسمي بهذه النسبة —
                هامش أكبر يعني حماية أعلى وسرعة أقل.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="dailyQuota" className="text-xs">الحصة اليومية لكل حساب</Label>
                <Input
                  id="dailyQuota"
                  type="number"
                  min={10}
                  max={50_000}
                  value={draft.dailyQuotaPerAccount}
                  onChange={(e) => patch({ dailyQuotaPerAccount: Math.max(10, Number(e.target.value) || 10) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hourlyQuota" className="text-xs">الحصة لكل ساعة</Label>
                <Input
                  id="hourlyQuota"
                  type="number"
                  min={5}
                  max={5_000}
                  value={draft.hourlyQuotaPerAccount}
                  onChange={(e) => patch({ hourlyQuotaPerAccount: Math.max(5, Number(e.target.value) || 5) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="globalQuota" className="text-xs">الحصة اليومية العامة</Label>
                <Input
                  id="globalQuota"
                  type="number"
                  min={50}
                  max={500_000}
                  value={draft.globalDailyQuota}
                  onChange={(e) => patch({ globalDailyQuota: Math.max(50, Number(e.target.value) || 50) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cooldown" className="text-xs">تبريد إضافي بعد الحد (ثانية)</Label>
                <Input
                  id="cooldown"
                  type="number"
                  min={0}
                  max={3_600}
                  value={draft.cooldownAfterLimitSec}
                  onChange={(e) => patch({ cooldownAfterLimitSec: Math.max(0, Number(e.target.value) || 0) })}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="py-0">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="size-4.5 text-primary" aria-hidden /> الصمامات والتعافي
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="maxFailures" className="text-xs">فتح قاطع الدائرة بعد</Label>
                <Input
                  id="maxFailures"
                  type="number"
                  min={1}
                  max={20}
                  value={draft.maxConsecutiveFailures}
                  onChange={(e) => patch({ maxConsecutiveFailures: Math.max(1, Number(e.target.value) || 1) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="timeout" className="text-xs">مهلة الطلب (ثانية)</Label>
                <Input
                  id="timeout"
                  type="number"
                  min={3}
                  max={120}
                  value={Math.round(draft.requestTimeoutMs / 1000)}
                  onChange={(e) => patch({ requestTimeoutMs: Math.max(3, Number(e.target.value) || 3) * 1000 })}
                />
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              عند فشل طلبات متتالية بهذا العدد يُفتح قاطع الدائرة: يبرد الحساب 5 دقائق وينتقل الطلب
              إلى حساب آخر. مهلة الطلب الواحد {formatSeconds(draft.requestTimeoutMs / 1000)} قبل اعتباره فاشلًا.
            </p>
          </CardContent>
        </Card>

        {/* Education card */}
        <Card className="border-primary/25 bg-primary/[0.04] py-0">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <BatteryCharging className="size-4.5 text-primary" aria-hidden /> كيف تحميك المنظومة؟
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3 text-sm leading-relaxed">
              <li className="flex gap-2.5">
                <AlarmClock className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>
                  <b>الإيقاع الأدمي:</b> تأخير عشوائي بين كل طلبين وراحات دورية طويلة، فلا يبدو
                  النمط آليًا إطلاقًا.
                </span>
              </li>
              <li className="flex gap-2.5">
                <Gauge className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>
                  <b>مرآة الحدود:</b> يقرأ المحرك حدود X الرسمية من كل استجابة ويوقف الحساب قبل
                  الوصول إليها بهامش أنت تحدده.
                </span>
              </li>
              <li className="flex gap-2.5">
                <RotateCw className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>
                  <b>التدوير الذكي:</b> توزيع الحمل على الحسابات بترجيح الصحة والراحة — لن يُستنزف
                  حساب واحد ما دام بديل متاح.
                </span>
              </li>
              <li className="flex gap-2.5">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>
                  <b>التبريد التلقائي:</b> عند 429 أو قاطع دائرة يبرد الحساب المدة الكافية ثم يعود
                  تلقائيًا للخدمة.
                </span>
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
