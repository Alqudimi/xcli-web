/**
 * Engine API client — the single place the dashboard talks to the XCli
 * engine. All requests go through the gateway with the XTransformPort
 * query parameter (relative URLs only).
 */
import type {
  AccountDto,
  EngineSettings,
  JobDto,
  LogDto,
  OverviewStats,
  Paged,
  PostDto,
  TimeseriesPoint,
  PresetDto,
} from './types'

const ENGINE_PORT = 3030

export class EngineApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'EngineApiError'
  }
}

function engineUrl(path: string, params?: Record<string, string | number | undefined>): string {
  const url = new URL(path, window.location.origin)
  url.searchParams.set('XTransformPort', String(ENGINE_PORT))
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== '') url.searchParams.set(key, String(value))
  }
  return url.toString()
}

async function request<T>(path: string, init?: RequestInit & { params?: Record<string, string | number | undefined> }): Promise<T> {
  const { params, ...rest } = init ?? {}
  const res = await fetch(engineUrl(path, params), {
    ...rest,
    headers: { 'content-type': 'application/json', ...(rest.headers ?? {}) },
  })
  const text = await res.text()
  const body = text ? (JSON.parse(text) as unknown) : null
  if (!res.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body
        ? String((body as { error: unknown }).error)
        : `فشل الطلب (${res.status})`
    throw new EngineApiError(message, res.status)
  }
  return body as T
}

export const api = {
  // ── health & stats ──
  health: () =>
    request<{
      ok: boolean
      mode: 'real' | 'demo'
      requestedMode: 'auto' | 'real' | 'demo'
      paused: boolean
      pauseReason: string | null
      busyJobs: number
      uptimeSec: number
      version: string
    }>('/api/health'),
  overview: () => request<OverviewStats>('/api/stats/overview'),
  timeseries: (days = 14) =>
    request<{ days: TimeseriesPoint[] }>('/api/stats/timeseries', { params: { days } }),

  // ── jobs ──
  jobs: (page = 1, status?: string) =>
    request<Paged<JobDto>>('/api/jobs', { params: { page, pageSize: 20, status } }),
  job: (id: string) => request<{ job: JobDto; logs: LogDto[] }>(`/api/jobs/${id}`),
  createJob: (payload: {
    type: string
    params: Record<string, unknown>
    targetCount: number
    priority: number
  }) => request<JobDto>('/api/jobs', { method: 'POST', body: JSON.stringify(payload) }),
  controlJob: (id: string, action: 'pause' | 'resume' | 'cancel' | 'retry') =>
    request<JobDto>(`/api/jobs/${id}`, { method: 'PATCH', body: JSON.stringify({ action }) }),
  deleteJob: (id: string) => request<{ ok: boolean }>(`/api/jobs/${id}`, { method: 'DELETE' }),
  jobPosts: (id: string, page = 1) =>
    request<Paged<PostDto>>(`/api/jobs/${id}/posts`, { params: { page, pageSize: 25 } }),

  // ── posts ──
  posts: (filters: {
    page?: number
    q?: string
    author?: string
    source?: string
    from?: string
    to?: string
    sort?: string
  }) => request<Paged<PostDto>>('/api/posts', { params: { pageSize: 25, ...filters } }),
  post: (id: string) => request<{ post: PostDto; jobIds: string[] }>(`/api/posts/${id}`),

  // ── accounts ──
  accounts: () => request<{ items: AccountDto[] }>('/api/accounts'),
  addAccount: (payload: { username: string; authToken: string; ct0?: string | null }) =>
    request<AccountDto>('/api/accounts', { method: 'POST', body: JSON.stringify(payload) }),
  setAccountStatus: (id: string, status: 'active' | 'disabled') =>
    request<AccountDto>(`/api/accounts/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  deleteAccount: (id: string) => request<{ ok: boolean }>(`/api/accounts/${id}`, { method: 'DELETE' }),
  verifyAccount: (id: string) =>
    request<{ ok: boolean; message: string; user?: Record<string, unknown> }>(
      `/api/accounts/${id}/verify`,
      { method: 'POST' },
    ),

  // ── settings & presets ──
  settings: () => request<EngineSettings>('/api/settings'),
  updateSettings: (payload: EngineSettings) =>
    request<EngineSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(payload) }),
  applyPreset: (key: string) =>
    request<EngineSettings>(`/api/settings/preset/${key}`, { method: 'POST' }),
  resetSettings: () => request<EngineSettings>('/api/settings/reset', { method: 'POST' }),
  presets: () => request<{ items: PresetDto[] }>('/api/presets'),

  // ── logs ──
  logs: (filters: { page?: number; level?: string; category?: string; pageSize?: number }) =>
    request<Paged<LogDto>>('/api/logs', { params: { pageSize: 50, ...filters } }),

  // ── engine & endpoints ──
  pauseEngine: () => request<{ ok: boolean }>('/api/engine/pause', { method: 'POST' }),
  resumeEngine: () => request<{ ok: boolean }>('/api/engine/resume', { method: 'POST' }),
  endpoints: () =>
    request<{ used: string[]; endpoints: Record<string, string>; defaults: Record<string, string> }>(
      '/api/endpoints',
    ),
  updateEndpoints: (patch: Record<string, string>) =>
    request<Record<string, string>>('/api/endpoints', { method: 'PUT', body: JSON.stringify(patch) }),
  discoverEndpoints: () =>
    request<{ ok: boolean; updatedCount?: number; message?: string }>(
      '/api/endpoints/discover',
      { method: 'POST' },
    ),
  prune: () =>
    request<{ ok: boolean; deletedPosts: number }>('/api/maintenance/prune', { method: 'POST' }),
}

/** Build a download URL for exports (opened in a new tab). */
export function exportUrl(format: 'json' | 'csv', filters: Record<string, string | undefined> = {}): string {
  const params: Record<string, string | undefined> = { format, ...filters }
  for (const key of Object.keys(params)) {
    if (params[key] === undefined || params[key] === '') delete params[key]
  }
  return engineUrl('/api/export', params)
}
