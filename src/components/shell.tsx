'use client'

/**
 * App shell — sidebar navigation + sticky header, RTL-first.
 * The whole dashboard lives on the single `/` route; views switch via
 * local state (SPA pattern) to respect the single-route constraint.
 */
import { useState } from 'react'
import {
  Activity,
  FileText,
  Gauge,
  LayoutDashboard,
  Menu,
  Moon,
  Pause,
  Play,
  ScrollText,
  Settings2,
  ShieldCheck,
  Sun,
  Users,
  Zap,
} from 'lucide-react'
import { useTheme } from 'next-themes'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { useEngineControl, useOverview } from '@/hooks/use-engine'
import { useSocket } from '@/lib/socket'
import { formatNumber } from '@/lib/format'
import { Skeleton } from '@/components/ui/skeleton'

export type ViewKey =
  | 'overview'
  | 'jobs'
  | 'posts'
  | 'accounts'
  | 'safety'
  | 'logs'
  | 'settings'

const NAV_ITEMS: Array<{ key: ViewKey; label: string; icon: typeof Activity }> = [
  { key: 'overview', label: 'نظرة عامة', icon: LayoutDashboard },
  { key: 'jobs', label: 'الوظائف', icon: Zap },
  { key: 'posts', label: 'المنشورات', icon: FileText },
  { key: 'accounts', label: 'الحسابات', icon: Users },
  { key: 'safety', label: 'الحماية', icon: ShieldCheck },
  { key: 'logs', label: 'السجلات', icon: ScrollText },
  { key: 'settings', label: 'الإعدادات', icon: Settings2 },
]

export function AppShell({
  active,
  onNavigate,
  children,
}: {
  active: ViewKey
  onNavigate: (view: ViewKey) => void
  children: React.ReactNode
}) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const overview = useOverview()
  const { pause, resume } = useEngineControl()

  const nav = (
    <nav className="flex flex-col gap-1" aria-label="التنقل الرئيسي">
      {NAV_ITEMS.map((item) => (
        <button
          key={item.key}
          onClick={() => {
            onNavigate(item.key)
            setMobileOpen(false)
          }}
          className={cn(
            'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
            active === item.key
              ? 'bg-primary/12 text-primary'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
          aria-current={active === item.key ? 'page' : undefined}
        >
          <item.icon className="size-4.5 shrink-0" aria-hidden />
          <span>{item.label}</span>
          {item.key === 'jobs' && overview.data && overview.data.jobs.running > 0 && (
            <span className="mr-auto flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-300">
              <span className="size-1.5 animate-soft-pulse rounded-full bg-current" aria-hidden />
              {formatNumber(overview.data.jobs.running)}
            </span>
          )}
        </button>
      ))}
    </nav>
  )

  const brand = (
    <div className="flex items-center gap-3 px-1 pb-4">
      <div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
        <Gauge className="size-5.5" aria-hidden />
      </div>
      <div>
        <p className="text-base font-extrabold leading-tight">XCli</p>
        <p className="text-[11px] text-muted-foreground">نظام استخراج منشورات X</p>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen w-full">
      {/* Desktop sidebar (appears on the right in RTL) */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-l bg-sidebar px-3 py-5 lg:flex">
        {brand}
        {nav}
        <SidebarFooter />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader onMenu={() => setMobileOpen(true)} onPause={() => (overview.data?.engine.paused ? resume.mutate() : pause.mutate())} />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
        <AppFooter />
      </div>

      {/* Mobile navigation */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="right" className="w-64 p-4">
          <SheetTitle className="sr-only">القائمة الرئيسية</SheetTitle>
          {brand}
          {nav}
          <SidebarFooter />
        </SheetContent>
      </Sheet>
    </div>
  )
}

function SidebarFooter() {
  const overview = useOverview()
  const mode = overview.data?.engine.mode
  return (
    <div className="mt-auto space-y-2 pt-4">
      <div className="rounded-lg border bg-card/60 p-3 text-xs leading-relaxed text-muted-foreground">
        <p className="mb-1 font-semibold text-foreground">
          وضع التشغيل: {mode === 'demo' ? 'تجريبي' : mode === 'real' ? 'حقيقي' : '—'}
        </p>
        {mode === 'demo' ? (
          <p>بيانات محاكاة لاختبار المسار كاملًا — أضف حسابًا حقيقيًا للتبديل التلقائي.</p>
        ) : (
          <p>طلبات حقيقية إلى x.com عبر حسابات المجمع.</p>
        )}
      </div>
    </div>
  )
}

function AppHeader({ onMenu, onPause }: { onMenu: () => void; onPause: () => void }) {
  const { state } = useSocket()
  const overview = useOverview()
  const { theme, setTheme } = useTheme()
  const paused = overview.data?.engine.paused ?? false

  return (
    <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-14 w-full max-w-7xl items-center gap-2 px-4 sm:px-6 lg:px-8">
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={onMenu} aria-label="فتح القائمة">
          <Menu className="size-5" />
        </Button>

        <div className="flex items-center gap-2 text-sm">
          <span
            className={cn(
              'size-2 rounded-full',
              state === 'connected' ? 'bg-emerald-500 animate-soft-pulse' : state === 'connecting' ? 'bg-amber-500' : 'bg-rose-500',
            )}
            aria-hidden
          />
          <span className="text-muted-foreground">
            {state === 'connected' ? 'متصل بالمحرك' : state === 'connecting' ? 'جارٍ الاتصال…' : 'انقطع الاتصال'}
          </span>
        </div>

        <div className="mr-auto flex items-center gap-1.5">
          {overview.data ? (
            <span className="hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs text-muted-foreground sm:flex">
              {overview.data.engine.mode === 'demo' ? 'وضع تجريبي' : 'وضع حقيقي'}
            </span>
          ) : (
            <Skeleton className="hidden h-6 w-20 rounded-full sm:block" />
          )}
          <TooltipProvider delayDuration={200}>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant={paused ? 'default' : 'outline'}
                  size="sm"
                  onClick={onPause}
                  className="gap-1.5"
                  aria-label={paused ? 'استئناف المحرك' : 'إيقاف احترازي'}
                >
                  {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
                  <span className="hidden sm:inline">{paused ? 'استئناف' : 'إيقاف احترازي'}</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>{paused ? 'استئناف معالجة الطابور' : 'إيقاف كل الطلبات فورًا'}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label="تبديل السمة"
          >
            <Sun className="size-4.5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
            <Moon className="absolute size-4.5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
          </Button>
        </div>
      </div>
    </header>
  )
}

function AppFooter() {
  return (
    <footer className="mt-auto border-t">
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted-foreground sm:px-6 lg:px-8">
        <p>XCli — نظام استخراج منشورات X بمنظومة حماية متكاملة</p>
        <p>استخدم النظام بمسؤولية وبما يتوافق مع شروط الخدمة وأحكام الاستخدام المعمول بها</p>
      </div>
    </footer>
  )
}
