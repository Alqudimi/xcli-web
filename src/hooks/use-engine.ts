'use client'

/**
 * Data hooks — the single bridge between React components and the engine
 * API/socket. Components never call fetch directly; they use these hooks so
 * caching, invalidation and live updates behave consistently everywhere.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from '@/hooks/use-toast'
import { api } from '@/lib/api'
import { useSocket } from '@/lib/socket'
import type { LogDto } from '@/lib/types'

const LIVE_LOG_CAP = 250

// ─────────────────────────── stats ────────────────────────────

export function useOverview() {
  return useQuery({
    queryKey: ['overview'],
    queryFn: api.overview,
    refetchInterval: 20_000, // safety net behind the socket pushes
  })
}

export function useTimeseries(days = 14) {
  return useQuery({
    queryKey: ['timeseries', days],
    queryFn: () => api.timeseries(days),
    refetchInterval: 30_000,
  })
}

// ─────────────────────────── jobs ─────────────────────────────

export function useJobs(page: number, status?: string) {
  return useQuery({
    queryKey: ['jobs', page, status ?? 'all'],
    queryFn: () => api.jobs(page, status === 'all' ? undefined : status),
    refetchInterval: 8_000,
  })
}

export function useJob(id: string | null) {
  return useQuery({
    queryKey: ['job', id],
    queryFn: () => api.job(id as string),
    enabled: Boolean(id),
    refetchInterval: (query) =>
      query.state.data?.job.status === 'running' ? 2_500 : false,
  })
}

export function useCreateJob() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: api.createJob,
    onSuccess: () => {
      toast({ title: 'أُنشئت الوظيفة', description: 'أُضيفت إلى الطابور وبدأت المعالجة' })
      void client.invalidateQueries({ queryKey: ['jobs'] })
      void client.invalidateQueries({ queryKey: ['overview'] })
    },
    onError: (err: Error) => toast({ title: 'تعذر إنشاء الوظيفة', description: err.message, variant: 'destructive' }),
  })
}

export function useControlJob() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'pause' | 'resume' | 'cancel' | 'retry' }) =>
      api.controlJob(id, action),
    onSuccess: (job) => {
      toast({ title: 'حُدّثت حالة الوظيفة', description: `الحالة الآن: ${jobStatusLabel(job.status)}` })
      void client.invalidateQueries({ queryKey: ['jobs'] })
      void client.invalidateQueries({ queryKey: ['job', job.id] })
      void client.invalidateQueries({ queryKey: ['overview'] })
    },
    onError: (err: Error) => toast({ title: 'تعذر تنفيذ الإجراء', description: err.message, variant: 'destructive' }),
  })
}

export function useDeleteJob() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: api.deleteJob,
    onSuccess: () => {
      toast({ title: 'حُذفت الوظيفة' })
      void client.invalidateQueries({ queryKey: ['jobs'] })
      void client.invalidateQueries({ queryKey: ['overview'] })
    },
    onError: (err: Error) => toast({ title: 'تعذر الحذف', description: err.message, variant: 'destructive' }),
  })
}

export function jobStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    queued: 'في الطابور',
    running: 'قيد التنفيذ',
    paused: 'متوقفة مؤقتًا',
    completed: 'مكتملة',
    failed: 'فاشلة',
    cancelled: 'ملغاة',
  }
  return labels[status] ?? status
}

export function jobTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    search: 'بحث',
    user_timeline: 'منشورات حساب',
    tweet_detail: 'منشور وردوده',
    user_info: 'معلومات حساب',
  }
  return labels[type] ?? type
}

// ─────────────────────────── posts ────────────────────────────

export interface PostFiltersState {
  q?: string
  author?: string
  source?: string
  from?: string
  to?: string
  sort?: string
}

export function usePosts(filters: PostFiltersState, page: number) {
  return useQuery({
    queryKey: ['posts', filters, page],
    queryFn: () => api.posts({ page, ...filters }),
    placeholderData: (prev) => prev,
  })
}

export function useJobPosts(jobId: string | null, page: number) {
  return useQuery({
    queryKey: ['jobPosts', jobId, page],
    queryFn: () => api.jobPosts(jobId as string, page),
    enabled: Boolean(jobId),
    placeholderData: (prev) => prev,
  })
}

export function usePost(id: string | null) {
  return useQuery({
    queryKey: ['post', id],
    queryFn: () => api.post(id as string),
    enabled: Boolean(id),
  })
}

// ─────────────────────────── accounts ─────────────────────────

export function useAccounts() {
  return useQuery({
    queryKey: ['accounts'],
    queryFn: api.accounts,
    refetchInterval: 15_000,
  })
}

export function useAddAccount() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: api.addAccount,
    onSuccess: (account) => {
      toast({ title: 'أُضيف الحساب', description: `@${account.username} جاهز في المجمع` })
      void client.invalidateQueries({ queryKey: ['accounts'] })
      void client.invalidateQueries({ queryKey: ['overview'] })
    },
    onError: (err: Error) => toast({ title: 'تعذر إضافة الحساب', description: err.message, variant: 'destructive' }),
  })
}

export function useSetAccountStatus() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'active' | 'disabled' }) =>
      api.setAccountStatus(id, status),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['accounts'] }),
    onError: (err: Error) => toast({ title: 'تعذر تغيير الحالة', description: err.message, variant: 'destructive' }),
  })
}

export function useDeleteAccount() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: api.deleteAccount,
    onSuccess: () => {
      toast({ title: 'حُذف الحساب' })
      void client.invalidateQueries({ queryKey: ['accounts'] })
      void client.invalidateQueries({ queryKey: ['overview'] })
    },
    onError: (err: Error) => toast({ title: 'تعذر الحذف', description: err.message, variant: 'destructive' }),
  })
}

export function useVerifyAccount() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: api.verifyAccount,
    onSuccess: (result) => {
      if (result.ok) {
        toast({ title: 'التحقق ناجح', description: result.message })
      } else {
        toast({ title: 'فشل التحقق', description: result.message, variant: 'destructive' })
      }
      void client.invalidateQueries({ queryKey: ['accounts'] })
    },
    onError: (err: Error) => toast({ title: 'تعذر التحقق', description: err.message, variant: 'destructive' }),
  })
}

// ─────────────────────────── settings ─────────────────────────

export function useSettings() {
  return useQuery({ queryKey: ['settings'], queryFn: api.settings })
}

export function useUpdateSettings() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: api.updateSettings,
    onSuccess: () => {
      toast({ title: 'حُفظت الإعدادات', description: 'طُبّقت على المحرك فورًا' })
      void client.invalidateQueries({ queryKey: ['settings'] })
      void client.invalidateQueries({ queryKey: ['overview'] })
    },
    onError: (err: Error) => toast({ title: 'تعذر الحفظ', description: err.message, variant: 'destructive' }),
  })
}

export function useApplyPreset() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: api.applyPreset,
    onSuccess: () => {
      toast({ title: 'طُبّق الإعداد المسبق' })
      void client.invalidateQueries({ queryKey: ['settings'] })
      void client.invalidateQueries({ queryKey: ['overview'] })
    },
    onError: (err: Error) => toast({ title: 'تعذر التطبيق', description: err.message, variant: 'destructive' }),
  })
}

export function usePresets() {
  return useQuery({ queryKey: ['presets'], queryFn: api.presets, staleTime: Infinity })
}

// ─────────────────────────── logs ─────────────────────────────

export function useLogs(filters: { level?: string; category?: string; page: number }) {
  return useQuery({
    queryKey: ['logs', filters],
    queryFn: () => api.logs(filters),
    placeholderData: (prev) => prev,
  })
}

/**
 * Live log stream — collects socket `log:new` pushes, hydrates the rows in
 * small batches and keeps a bounded rolling buffer.
 */
export function useLiveLogs(enabled = true) {
  const { socket } = useSocket()
  const [logs, setLogs] = useState<LogDto[]>([])
  const pending = useRef<string[]>([])
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const flush = useCallback(
    (rows: LogDto[]) => {
      if (rows.length === 0) return
      setLogs((prev) => {
        const merged = [...rows, ...prev]
        // Deduplicate by id (socket + polling may overlap).
        const seen = new Set<string>()
        const unique = merged.filter((l) => (seen.has(l.id) ? false : (seen.add(l.id), true)))
        return unique.slice(0, LIVE_LOG_CAP)
      })
    },
    [],
  )

  useEffect(() => {
    if (!enabled || !socket) return

    const drainPending = () => {
      const ids = pending.current
      pending.current = []
      if (ids.length === 0) return
      socket.emit('logs:hydrate', ids, (rows: LogDto[]) => {
        flush(Array.isArray(rows) ? rows : [])
      })
    }

    const onNewLog = (payload: { id: string }) => {
      pending.current.push(payload.id)
      if (timer.current) return
      timer.current = setTimeout(() => {
        timer.current = null
        drainPending()
      }, 400)
    }

    socket.on('log:new', onNewLog)
    return () => {
      socket.off('log:new', onNewLog)
      if (timer.current) {
        clearTimeout(timer.current)
        timer.current = null
      }
    }
  }, [enabled, socket, flush])

  const clear = useCallback(() => setLogs([]), [])
  return { logs, clear }
}

// ─────────────────────────── engine controls ──────────────────

export function useEngineControl() {
  const client = useQueryClient()
  const pause = useMutation({
    mutationFn: api.pauseEngine,
    onSuccess: () => {
      toast({ title: 'أُوقف المحرك احترازيًا', description: 'لن تُنفّذ طلبات جديدة حتى الاستئناف', variant: 'destructive' })
      void client.invalidateQueries({ queryKey: ['overview'] })
      void client.invalidateQueries({ queryKey: ['health'] })
    },
  })
  const resume = useMutation({
    mutationFn: api.resumeEngine,
    onSuccess: () => {
      toast({ title: 'استؤنف المحرك' })
      void client.invalidateQueries({ queryKey: ['overview'] })
      void client.invalidateQueries({ queryKey: ['health'] })
    },
  })
  return { pause, resume }
}
