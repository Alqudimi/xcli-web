'use client'

/**
 * Accounts view — the pool manager: add X accounts (cookies), watch
 * live health and per-endpoint rate limits, verify, enable/disable.
 */
import { useState } from 'react'
import {
  BadgeCheck,
  Ban,
  Clock,
  Cookie,
  Info,
  Plus,
  ShieldCheck,
  Trash2,
  UserRound,
  Users,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import {
  AccountStatusBadge,
  EmptyState,
  HealthBar,
  PageHeader,
} from '@/components/common'
import {
  useAccounts,
  useAddAccount,
  useDeleteAccount,
  useSetAccountStatus,
  useVerifyAccount,
} from '@/hooks/use-engine'
import { formatNumber, formatSeconds, timeAgo } from '@/lib/format'
import type { AccountDto } from '@/lib/types'

export function AccountsView() {
  const accounts = useAccounts()
  const [addOpen, setAddOpen] = useState(false)

  return (
    <div className="space-y-6">
      <PageHeader
        title="مجمع الحسابات"
        description="حسابات X التي تدور بينها الطلبات — كلما زادت كان التوزيع أأمن"
        actions={
          <Button onClick={() => setAddOpen(true)} className="gap-2">
            <Plus className="size-4" /> إضافة حساب
          </Button>
        }
      />

      {accounts.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <Skeleton key={i} className="h-64 rounded-xl" />
          ))}
        </div>
      ) : accounts.data && accounts.data.items.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {accounts.data.items.map((account) => (
            <AccountCard key={account.id} account={account} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Users />}
          title="لا حسابات بعد"
          description="أضف حساب X الأول لتشغيل الاستخراج الحقيقي — أو استمر بالوضع التجريبي."
        />
      )}

      <AddAccountDialog open={addOpen} onOpenChange={setAddOpen} />
    </div>
  )
}

function AccountCard({ account }: { account: AccountDto }) {
  const verify = useVerifyAccount()
  const setStatus = useSetAccountStatus()
  const remove = useDeleteAccount()
  const rateLimits = account.rateLimits.filter((rl) => rl.limit > 0)

  return (
    <Card className="py-0 transition-colors hover:border-primary/30">
      <CardContent className="space-y-4 p-5">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-full bg-gradient-to-br from-primary/25 to-primary/5 font-bold text-primary">
            {account.username.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 truncate font-bold" dir="ltr">
              @{account.username}
              {account.displayName && (
                <span className="truncate text-xs font-normal text-muted-foreground">{account.displayName}</span>
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {account.isDemo ? 'حساب محاكاة مدمج' : 'حساب حقيقي'} · أُضيف {timeAgo(account.createdAt)}
            </p>
          </div>
          <AccountStatusBadge account={account} />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1 text-muted-foreground">
              <ShieldCheck className="size-3.5" aria-hidden /> صحة الحساب
            </span>
            <span className="font-bold tabular-nums">{account.healthScore}%</span>
          </div>
          <HealthBar score={account.healthScore} />
        </div>

        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-lg bg-muted/60 p-2">
            <p className="font-bold tabular-nums">{formatNumber(account.requestsToday)}</p>
            <p className="text-muted-foreground">طلب اليوم</p>
          </div>
          <div className="rounded-lg bg-muted/60 p-2">
            <p className="font-bold tabular-nums">{formatNumber(account.totalRequests)}</p>
            <p className="text-muted-foreground">إجمالي الطلبات</p>
          </div>
          <div className="rounded-lg bg-muted/60 p-2">
            <p className="font-bold tabular-nums">{formatNumber(account.failedRequests)}</p>
            <p className="text-muted-foreground">فشل</p>
          </div>
        </div>

        {account.cooldownUntil && new Date(account.cooldownUntil) > new Date() && (
          <p className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
            <Clock className="size-3.5 shrink-0" aria-hidden />
            تحت التبريد حتى {new Date(account.cooldownUntil).toLocaleTimeString('ar')} — حمايةً من تجاوز الحدود
          </p>
        )}

        {account.lastError && !account.isDemo && (
          <p className="truncate rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground" title={account.lastError}>
            آخر خطأ: {account.lastError}
          </p>
        )}

        {rateLimits.length > 0 && (
          <Accordion type="single" collapsible>
            <AccordionItem value="limits" className="border-none">
              <AccordionTrigger className="py-2 text-xs text-muted-foreground">
                حدود الاستخدام الحية ({rateLimits.length})
              </AccordionTrigger>
              <AccordionContent className="space-y-2 pb-1">
                {rateLimits.map((rl) => {
                  const pct = rl.limit > 0 ? (rl.remaining / rl.limit) * 100 : 0
                  const tone = pct > 50 ? 'bg-emerald-500' : pct > 20 ? 'bg-amber-500' : 'bg-rose-500'
                  return (
                    <div key={rl.endpoint} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono" dir="ltr">{rl.endpoint}</span>
                        <span className="tabular-nums text-muted-foreground" dir="ltr">
                          {rl.remaining}/{rl.limit}
                        </span>
                      </div>
                      <div className="h-1 overflow-hidden rounded-full bg-muted">
                        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(3, pct)}%` }} />
                      </div>
                      {rl.resetAt && (
                        <p className="text-[10px] text-muted-foreground">
                          يُعاد التعيين {timeAgo(rl.resetAt)}
                        </p>
                      )}
                    </div>
                  )
                })}
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        )}

        {!account.isDemo && (
          <div className="flex flex-wrap items-center gap-1.5 border-t pt-3">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={verify.isPending}
              onClick={() => verify.mutate(account.id)}
            >
              <BadgeCheck className="size-4" /> {verify.isPending ? 'جارٍ التحقق…' : 'تحقق'}
            </Button>
            <div className="flex items-center gap-2 pr-2 text-xs text-muted-foreground">
              <Switch
                checked={account.status !== 'disabled'}
                onCheckedChange={(checked) => setStatus.mutate({ id: account.id, status: checked ? 'active' : 'disabled' })}
                aria-label="تفعيل أو تعطيل الحساب"
              />
              {account.status === 'disabled' ? 'معطّل' : 'مفعّل'}
            </div>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="sm" className="mr-auto gap-1.5 text-rose-500 hover:text-rose-600">
                  <Trash2 className="size-4" /> حذف
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>حذف الحساب @{account.username}؟</AlertDialogTitle>
                  <AlertDialogDescription>
                    سيُزال الحساب من المجمع نهائيًا مع سجلات حدوده. يمكن إعادة إضافته لاحقًا بنفس الكوكيز أو بكوكيز جديدة.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>إلغاء</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-rose-600 hover:bg-rose-700"
                    onClick={() => remove.mutate(account.id)}
                  >
                    حذف نهائي
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function AddAccountDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [username, setUsername] = useState('')
  const [authToken, setAuthToken] = useState('')
  const [ct0, setCt0] = useState('')
  const addAccount = useAddAccount()

  const valid = /^@?[\w.]{1,20}$/.test(username.trim()) && authToken.trim().length >= 20

  const submit = () => {
    addAccount.mutate(
      {
        username: username.trim().replace(/^@/, ''),
        authToken: authToken.trim(),
        ct0: ct0.trim() || null,
      },
      {
        onSuccess: () => {
          onOpenChange(false)
          setUsername('')
          setAuthToken('')
          setCt0('')
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto scroll-slim sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>إضافة حساب X</DialogTitle>
          <DialogDescription>
            يستخدم المحرك جلسة المتصفح الخاصة بالحساب (كوكيز) لقراءة البيانات تمامًا كما يفعل متصفحك.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="accUsername">اسم المستخدم</Label>
            <Input
              id="accUsername"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="مثال: my_account"
              dir="ltr"
              className="text-left"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="authToken" className="flex items-center gap-1.5">
              <Cookie className="size-3.5" aria-hidden /> قيمة auth_token
            </Label>
            <Input
              id="authToken"
              value={authToken}
              onChange={(e) => setAuthToken(e.target.value)}
              placeholder="32be16a09cd6e1a4c95a0a9f…"
              dir="ltr"
              className="text-left font-mono text-xs"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="ct0" className="flex items-center gap-1.5">
              <Cookie className="size-3.5" aria-hidden /> قيمة ct0 <span className="text-muted-foreground">(اختياري — يُجلب تلقائيًا عند التحقق)</span>
            </Label>
            <Input
              id="ct0"
              value={ct0}
              onChange={(e) => setCt0(e.target.value)}
              placeholder="dc4lb3wj…"
              dir="ltr"
              className="text-left font-mono text-xs"
            />
          </div>

          <Accordion type="single" collapsible>
            <AccordionItem value="guide" className="border-none">
              <AccordionTrigger className="py-2 text-sm text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Info className="size-3.5" aria-hidden /> كيف أحصل على الكوكيز؟ (دليل مصور خطوة بخطوة)
                </span>
              </AccordionTrigger>
              <AccordionContent className="space-y-2 text-sm leading-relaxed">
                <p>
                  <span className="font-bold">1.</span> سجّل الدخول إلى <span dir="ltr">x.com</span> من متصفحك
                  بحسابك المخصص للاستخراج (يُفضَّل حساب منفصل عن حسابك الشخصي).
                </p>
                <p>
                  <span className="font-bold">2.</span> اضغط <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs">F12</kbd> لفتح
                  أدوات المطور ثم افتح تبويب <span dir="ltr" className="font-medium">Application</span> (كروم) أو{' '}
                  <span dir="ltr" className="font-medium">Storage</span> (فايرفوكس).
                </p>
                <p>
                  <span className="font-bold">3.</span> من القائمة الجانبية اختر{' '}
                  <span dir="ltr" className="font-medium">Cookies ← https://x.com</span>.
                </p>
                <p>
                  <span className="font-bold">4.</span> انسخ قيمة السطر المسمى{' '}
                  <code className="rounded bg-muted px-1 font-mono text-xs" dir="ltr">auth_token</code> (والقيمة{' '}
                  <code className="rounded bg-muted px-1 font-mono text-xs" dir="ltr">ct0</code> إن وُجدت) والصقها هنا.
                </p>
                <p className="rounded-lg bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                  تُخزَّن الكوكيز مشفّرة AES-256 في قاعدة بيانات النظام ولا تُرسل لأي طرف سوى x.com نفسه.
                </p>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>

        <DialogFooter className="gap-2 sm:justify-start">
          <Button onClick={submit} disabled={!valid || addAccount.isPending} className="gap-2">
            <UserRound className="size-4" />
            {addAccount.isPending ? 'جارٍ الإضافة…' : 'إضافة إلى المجمع'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
