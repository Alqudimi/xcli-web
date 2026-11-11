/**
 * Route table — tiny path-pattern router plus every endpoint handler.
 * Handlers stay thin: validate → call domain services → sendJson.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { z } from 'zod'
import { guardian } from '../safety/guardian'
import { runner } from '../queue/runner'
import { operationFor } from '../queue/operations'
import { settings, SAFETY_PRESETS, type PresetName } from '../config/settings'
import { DEFAULT_QUERY_IDS, USED_OPERATIONS } from '../config/constants'
import {
  createAccount,
  deleteAccount,
  getAccountDto,
  listAccounts,
  markAccount,
  updateAccount,
} from '../data/accounts'
import {
  cancelJob,
  createJob,
  deleteJob,
  getJob,
  listJobs,
  pauseJob,
  resumeJob,
  retryJob,
  updateJob,
} from '../data/jobs'
import {
  countPosts,
  deleteAllPosts,
  getPost,
  listPosts,
  postJobIds,
  postsPerDay,
  type PostDto,
} from '../data/posts'
import { listLogs, log, getLogsByIds, pruneLogs } from '../data/logs'
import { globalRequestsToday, requestsPerDay } from '../data/usage'
import { bus } from '../events/bus'
import { RealXSource } from '../core/real-source'
import { DemoSource } from '../core/demo-source'
import {
  AuthError,
  BlockedError,
  NetworkError,
  ParseError,
  RateLimitError,
  ValidationError,
} from '../core/errors'
import { toLease, loadPool } from '../data/accounts'
import { sendJson, type ApiContext } from './server'

export type RouteHandler = (
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  body: unknown,
) => Promise<void>

export function registerRoutes(context: ApiContext): Map<string, RouteHandler> {
  const routes = new Map<string, RouteHandler>()
  const add = (method: string, path: string, handler: RouteHandler) =>
    routes.set(`${method} ${path}`, handler)

  // ─────────────────────── health & stats ───────────────────────

  add('GET', '/api/health', async (_req, res) => {
    sendJson(res, 200, {
      ok: true,
      version: context.version,
      mode: await guardian.currentMode(),
      requestedMode: (await settings.get()).mode,
      paused: guardian.isPaused(),
      pauseReason: guardian.panicReasonText(),
      busyJobs: runner.busyCount(),
      uptimeSec: Math.round((Date.now() - context.bootTime) / 1000),
    })
  })

  add('GET', '/api/stats/overview', async (_req, res) => {
    const [accountRows, jobsByStatus, posts, requestsToday, mode, cfg] = await Promise.all([
      loadPool(),
      listJobs({ pageSize: 1 }).then(({ total }) => total),
      countPosts(),
      globalRequestsToday(),
      guardian.currentMode(),
      settings.get(),
    ])
    const [queued, running, completed, failed] = await Promise.all([
      listJobs({ status: 'queued', pageSize: 1 }).then((r) => r.total),
      listJobs({ status: 'running', pageSize: 1 }).then((r) => r.total),
      listJobs({ status: 'completed', pageSize: 1 }).then((r) => r.total),
      listJobs({ status: 'failed', pageSize: 1 }).then((r) => r.total),
    ])
    sendJson(res, 200, {
      engine: {
        mode,
        requestedMode: cfg.mode,
        paused: guardian.isPaused(),
        pauseReason: guardian.panicReasonText(),
        uptimeSec: Math.round((Date.now() - context.bootTime) / 1000),
        version: context.version,
      },
      accounts: {
        total: accountRows.length,
        active: accountRows.filter((a) => a.status === 'active').length,
        real: accountRows.filter((a) => !a.isDemo).length,
        demo: accountRows.filter((a) => a.isDemo).length,
        coolingDown: accountRows.filter((a) => a.status === 'cooldown').length,
      },
      jobs: { total: jobsByStatus, queued, running, completed, failed },
      posts,
      requests: { today: requestsToday, globalQuota: cfg.safety.globalDailyQuota },
    })
  })

  add('GET', '/api/stats/timeseries', async (_req, res, url) => {
    const days = clamp(Number(url.searchParams.get('days') ?? 14), 1, 90)
    const [postsSeries, requestsSeries] = await Promise.all([
      postsPerDay(days),
      requestsPerDay(days),
    ])
    const byDay = new Map(requestsSeries.map((r) => [r.day, r.requests]))
    const merged = postsSeries.map((p) => ({
      day: p.day,
      posts: p.posts,
      requests: byDay.get(p.day) ?? 0,
    }))
    // Fill days that have requests but no posts.
    for (const r of requestsSeries) {
      if (!merged.some((m) => m.day === r.day)) merged.push({ day: r.day, posts: 0, requests: r.requests })
    }
    merged.sort((a, b) => a.day.localeCompare(b.day))
    sendJson(res, 200, { days: merged })
  })

  // ─────────────────────────── jobs ─────────────────────────────

  add('GET', '/api/jobs', async (_req, res, url) => {
    const result = await listJobs({
      status: url.searchParams.get('status') ?? undefined,
      page: Number(url.searchParams.get('page') ?? 1),
      pageSize: Number(url.searchParams.get('pageSize') ?? 20),
    })
    sendJson(res, 200, result)
  })

  const createJobSchema = z.object({
    type: z.enum(['search', 'user_timeline', 'tweet_detail', 'user_info']),
    params: z.record(z.string(), z.unknown()),
    targetCount: z.number().int().min(1).max(5_000).default(100),
    priority: z.number().int().min(1).max(9).default(5),
  })

  add('POST', '/api/jobs', async (_req, res, _url, body) => {
    const parsed = createJobSchema.safeParse(body)
    if (!parsed.success) throwValidationError(parsed.error.issues[0].message)
    const { type, params, targetCount, priority } = parsed.data

    // Validate params through the operation itself before queueing.
    operationFor(type).parseParams(params)

    // user_info is a single lookup — target is always 1.
    const effectiveTarget = type === 'user_info' ? 1 : targetCount
    const mode = await guardian.currentMode()
    const job = await createJob({
      type,
      params: params as Record<string, unknown>,
      priority,
      targetCount: effectiveTarget,
      source: mode,
    })
    bus.emit('job:new', { id: job.id })
    await log.info('job', `أُنشئت وظيفة جديدة — ${operationFor(type).summarize(params as never)}`, {
      jobId: job.id,
    })
    bus.requestStatsRefresh()
    sendJson(res, 201, job)
  })

  add('GET', '/api/jobs/:id', async (_req, res, url) => {
    const job = await getJob(url.pathname.split('/')[3])
    if (!job) return sendJson(res, 404, { error: 'الوظيفة غير موجودة' })
    const recentLogs = await listLogs({ jobId: job.id, pageSize: 30 })
    sendJson(res, 200, { job, logs: recentLogs.items })
  })

  const jobControlSchema = z.object({ action: z.enum(['pause', 'resume', 'cancel', 'retry']) })

  add('PATCH', '/api/jobs/:id', async (_req, res, url, body) => {
    const id = url.pathname.split('/')[3]
    const parsed = jobControlSchema.safeParse(body)
    if (!parsed.success) throwValidationError(parsed.error.issues[0].message)
    const job =
      parsed.data.action === 'pause'
        ? await pauseJob(id)
        : parsed.data.action === 'resume'
          ? await resumeJob(id)
          : parsed.data.action === 'cancel'
            ? await cancelJob(id)
            : await retryJob(id)
    if (!job) return sendJson(res, 404, { error: 'الوظيفة غير موجودة أو الحالة لا تسمح بهذا الإجراء' })
    bus.emit('job:update', { id })
    bus.requestStatsRefresh()
    sendJson(res, 200, job)
  })

  add('DELETE', '/api/jobs/:id', async (_req, res, url) => {
    const ok = await deleteJob(url.pathname.split('/')[3])
    if (!ok) return sendJson(res, 404, { error: 'الوظيفة غير موجودة' })
    bus.requestStatsRefresh()
    sendJson(res, 200, { ok: true })
  })

  add('GET', '/api/jobs/:id/posts', async (_req, res, url) => {
    const jobId = url.pathname.split('/')[3]
    const result = await listPosts({
      jobId,
      page: Number(url.searchParams.get('page') ?? 1),
      pageSize: Number(url.searchParams.get('pageSize') ?? 25),
    })
    sendJson(res, 200, result)
  })

  // ─────────────────────────── posts ────────────────────────────

  add('GET', '/api/posts', async (_req, res, url) => {
    const result = await listPosts({
      q: url.searchParams.get('q') ?? undefined,
      author: url.searchParams.get('author') ?? undefined,
      source: (url.searchParams.get('source') as 'real' | 'demo' | null) ?? undefined,
      from: url.searchParams.get('from') ?? undefined,
      to: url.searchParams.get('to') ?? undefined,
      sort: (url.searchParams.get('sort') as 'newest' | 'oldest' | 'likes' | null) ?? undefined,
      page: Number(url.searchParams.get('page') ?? 1),
      pageSize: Number(url.searchParams.get('pageSize') ?? 25),
    })
    sendJson(res, 200, result)
  })

  add('GET', '/api/posts/:id', async (_req, res, url) => {
    const post = await getPost(url.pathname.split('/')[3])
    if (!post) return sendJson(res, 404, { error: 'المنشور غير موجود' })
    sendJson(res, 200, { post, jobIds: await postJobIds(post.id) })
  })

  // ─────────────────────────── export ───────────────────────────

  add('GET', '/api/export', async (_req, res, url) => {
    const format = url.searchParams.get('format') === 'csv' ? 'csv' : 'json'
    const jobId = url.searchParams.get('jobId') ?? undefined
    const { items } = await listPosts({
      jobId,
      q: url.searchParams.get('q') ?? undefined,
      author: url.searchParams.get('author') ?? undefined,
      source: (url.searchParams.get('source') as 'real' | 'demo' | null) ?? undefined,
      from: url.searchParams.get('from') ?? undefined,
      to: url.searchParams.get('to') ?? undefined,
      page: 1,
      pageSize: 100,
    })
    // Export everything matching the filters (paged fetch loop).
    const all = [...items]
    let page = 2
    while (all.length >= (page - 1) * 100) {
      const next = await listPosts({
        jobId,
        q: url.searchParams.get('q') ?? undefined,
        author: url.searchParams.get('author') ?? undefined,
        source: (url.searchParams.get('source') as 'real' | 'demo' | null) ?? undefined,
        from: url.searchParams.get('from') ?? undefined,
        to: url.searchParams.get('to') ?? undefined,
        page,
        pageSize: 100,
      })
      if (next.items.length === 0) break
      all.push(...next.items)
      page += 1
    }

    const stamp = new Date().toISOString().slice(0, 10)
    if (format === 'csv') {
      const csv = toCsv(all)
      res.writeHead(200, {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="xcli-posts-${stamp}.csv"`,
      })
      res.end('\uFEFF' + csv)
      return
    }
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="xcli-posts-${stamp}.json"`,
    })
    res.end(JSON.stringify(all, null, 2))
  })

  // ─────────────────────────── accounts ─────────────────────────

  add('GET', '/api/accounts', async (_req, res) => {
    sendJson(res, 200, { items: await listAccounts() })
  })

  const createAccountSchema = z.object({
    username: z.string().trim().min(1).max(20),
    authToken: z.string().trim().min(20, 'قيمة auth_token قصيرة جدًا'),
    ct0: z.string().trim().optional().nullable(),
  })

  add('POST', '/api/accounts', async (_req, res, _url, body) => {
    const parsed = createAccountSchema.safeParse(body)
    if (!parsed.success) throwValidationError(parsed.error.issues[0].message)
    const account = await createAccount(parsed.data)
    await log.success('account', `أُضيف الحساب @${account.username} إلى المجمع`, { accountId: account.id })
    bus.requestStatsRefresh()
    sendJson(res, 201, account)
  })

  add('PATCH', '/api/accounts/:id', async (_req, res, url, body) => {
    const id = url.pathname.split('/')[3]
    const parsed = z
      .object({ status: z.enum(['active', 'disabled']) })
      .safeParse(body)
    if (!parsed.success) throwValidationError(parsed.error.issues[0].message)
    const account = await updateAccount(id, { status: parsed.data.status })
    if (!account) return sendJson(res, 404, { error: 'الحساب غير موجود' })
    await log.info('account', `حالة @${account.username}: ${parsed.data.status === 'active' ? 'مفعّل' : 'معطّل'}`, {
      accountId: id,
    })
    bus.requestStatsRefresh()
    sendJson(res, 200, account)
  })

  add('DELETE', '/api/accounts/:id', async (_req, res, url) => {
    const id = url.pathname.split('/')[3]
    const account = await getAccountDto(id)
    if (!account) return sendJson(res, 404, { error: 'الحساب غير موجود' })
    if (account.isDemo) return sendJson(res, 400, { error: 'لا يمكن حذف الحساب التجريبي المدمج' })
    await deleteAccount(id)
    await log.warn('account', `حُذف الحساب @${account.username} من المجمع`)
    bus.requestStatsRefresh()
    sendJson(res, 200, { ok: true })
  })

  add('POST', '/api/accounts/:id/verify', async (_req, res, url) => {
    const id = url.pathname.split('/')[3]
    const pool = await loadPool()
    const row = pool.find((a) => a.id === id)
    if (!row) return sendJson(res, 404, { error: 'الحساب غير موجود' })

    if (row.isDemo) {
      const demo = new DemoSource()
      const { user } = await demo.userInfo(row.username, toLease(row))
      await markAccount(row.id, { status: 'active', healthScore: 100, lastError: null })
      sendJson(res, 200, { ok: true, demo: true, message: `حساب تجريبي — تحقق افتراضي ناجح (@${user.handle})`, user })
      return
    }

    try {
      const lease = await guardian.acquireSpecific(row.id, 'UserByScreenName')
      const source = new RealXSource()
      const { user, rate } = await source.userInfo(row.username, lease)
      await guardian.reportRateLimitHeaders(lease, 'UserByScreenName', rate)
      await markAccount(row.id, {
        status: 'active',
        healthScore: 100,
        consecFailures: 0,
        lastError: null,
        displayName: user.name,
      })
      await log.success('account', `تحقق ناجح من @${user.handle} — ${user.followers} متابع`, { accountId: row.id })
      sendJson(res, 200, { ok: true, message: `تم التحقق بنجاح — @${user.handle} (${user.followers} متابع)`, user })
    } catch (err) {
      const message = (err as Error).message
      if (err instanceof AuthError) {
        await guardian.reportAuthFailure(toLease(row), err.kind, err.message)
      } else if (err instanceof RateLimitError) {
        await guardian.reportRateLimit(toLease(row), err.resetAt)
      } else if (err instanceof NetworkError || err instanceof BlockedError || err instanceof ParseError) {
        await guardian.reportError(toLease(row), message)
      }
      sendJson(res, 200, { ok: false, message })
    }
  })

  // ─────────────────────────── settings ─────────────────────────

  add('GET', '/api/settings', async (_req, res) => {
    sendJson(res, 200, await settings.get())
  })

  add('PUT', '/api/settings', async (_req, res, _url, body) => {
    const updated = await settings.update(body)
    await log.success('engine', 'حُدّثت إعدادات المحرك')
    bus.emit('engine:status', { paused: guardian.isPaused(), mode: await guardian.currentMode() })
    bus.requestStatsRefresh()
    sendJson(res, 200, updated)
  })

  add('POST', '/api/settings/preset/:name', async (_req, res, url) => {
    const name = url.pathname.split('/').pop() as PresetName
    if (!(name in SAFETY_PRESETS)) return sendJson(res, 404, { error: 'إعداد مسبق غير معروف' })
    const updated = await settings.applyPreset(name)
    await log.success('safety', `طُبّق إعداد الحماية «${SAFETY_PRESETS[name].label}»`)
    bus.requestStatsRefresh()
    sendJson(res, 200, updated)
  })

  add('POST', '/api/settings/reset', async (_req, res) => {
    const restored = await settings.reset()
    await log.warn('engine', 'أُعيدت الإعدادات إلى الوضع الافتراضي')
    sendJson(res, 200, restored)
  })

  add('GET', '/api/presets', async (_req, res) => {
    sendJson(res, 200, {
      items: Object.entries(SAFETY_PRESETS).map(([key, preset]) => ({
        key,
        label: preset.label,
        description: preset.description,
        values: preset.values,
      })),
    })
  })

  // ─────────────────────────── logs ─────────────────────────────

  add('GET', '/api/logs', async (_req, res, url) => {
    const result = await listLogs({
      level: url.searchParams.get('level') ?? undefined,
      category: url.searchParams.get('category') ?? undefined,
      page: Number(url.searchParams.get('page') ?? 1),
      pageSize: Number(url.searchParams.get('pageSize') ?? 50),
    })
    sendJson(res, 200, result)
  })

  add('POST', '/api/logs/by-ids', async (_req, res, _url, body) => {
    const ids = Array.isArray(body) ? (body as unknown[]).filter((v): v is string => typeof v === 'string') : []
    sendJson(res, 200, { items: await getLogsByIds(ids.slice(0, 100)) })
  })

  // ─────────────────────────── engine controls ──────────────────

  add('POST', '/api/engine/pause', async (_req, res) => {
    await guardian.panicStop('إيقاف يدوي من لوحة التحكم')
    sendJson(res, 200, { ok: true, paused: true })
  })

  add('POST', '/api/engine/resume', async (_req, res) => {
    await guardian.resume()
    sendJson(res, 200, { ok: true, paused: false })
  })

  // ─────────────────────────── endpoints registry ───────────────

  add('GET', '/api/endpoints', async (_req, res) => {
    const current = await settings.get()
    sendJson(res, 200, {
      used: USED_OPERATIONS,
      endpoints: current.endpoints,
      defaults: DEFAULT_QUERY_IDS,
    })
  })

  add('PUT', '/api/endpoints', async (_req, res, _url, body) => {
    const parsed = z.record(z.string(), z.string()).safeParse(body)
    if (!parsed.success) throwValidationError('صيغة السجل غير صالحة')
    const current = await settings.get()
    const updated = await settings.update({
      ...current,
      endpoints: { ...current.endpoints, ...parsed.data },
    })
    await log.info('engine', 'حُدّث سجل معرفات الاستعلام')
    sendJson(res, 200, updated.endpoints)
  })

  add('POST', '/api/endpoints/discover', async (_req, res) => {
    // Discover tries to read x.com's public bundles; works from most networks.
    const { discoverQueryIds } = await import('../core/discovery')
    try {
      const found = await discoverQueryIds()
      const current = await settings.get()
      const merged: Record<string, string> = { ...current.endpoints }
      let updatedCount = 0
      for (const op of USED_OPERATIONS) {
        if (found[op]) {
          if (merged[op] !== found[op]) updatedCount += 1
          merged[op] = found[op]
        }
      }
      await settings.update({ ...current, endpoints: merged })
      await log.success('engine', `اكتشاف تلقائي: حُدّث ${updatedCount} معرف عملية`)
      sendJson(res, 200, { ok: true, updatedCount, endpoints: merged })
    } catch (err) {
      sendJson(res, 200, { ok: false, message: `تعذر الاكتشاف التلقائي: ${(err as Error).message}` })
    }
  })

  // ─────────────────────────── maintenance ──────────────────────

  add('POST', '/api/maintenance/prune', async (_req, res) => {
    const deletedPosts = await deleteAllPosts()
    await pruneLogs()
    await log.warn('engine', `تفريغ صيانة: حُذف ${deletedPosts} منشور وقُلّمت السجلات`)
    bus.requestStatsRefresh()
    sendJson(res, 200, { ok: true, deletedPosts })
  })

  return routes
}

// ─────────────────────────── helpers ────────────────────────────

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min
  return Math.min(max, Math.max(min, value))
}

function throwValidationError(message: string): never {
  const err = new ValidationError(message) as ValidationError & { status?: number }
  err.status = 422
  throw err
}

const CSV_COLUMNS: Array<[string, (p: PostDto) => string]> = [
  ['id', (p) => p.id],
  ['url', (p) => p.url],
  ['author_handle', (p) => p.authorHandle],
  ['author_name', (p) => p.authorName],
  ['text', (p) => p.text],
  ['posted_at', (p) => p.postedAt ?? ''],
  ['likes', (p) => String(p.likeCount)],
  ['retweets', (p) => String(p.retweetCount)],
  ['replies', (p) => String(p.replyCount)],
  ['views', (p) => (p.viewCount === null ? '' : String(p.viewCount))],
  ['lang', (p) => p.lang ?? ''],
  ['is_reply', (p) => String(p.isReply)],
  ['is_retweet', (p) => String(p.isRetweet)],
  ['source', (p) => p.source],
]

function toCsv(posts: PostDto[]): string {
  const escape = (value: string) => `"${value.replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`
  const header = CSV_COLUMNS.map(([name]) => name).join(',')
  const rows = posts.map((p) => CSV_COLUMNS.map(([, get]) => escape(get(p))).join(','))
  return [header, ...rows].join('\n')
}
