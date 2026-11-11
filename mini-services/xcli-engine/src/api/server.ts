/**
 * REST API + WebSocket server for the engine.
 *
 * Routes (all under /api, reached through the gateway with
 * `?XTransformPort=3030`):
 *
 *   GET    /api/health                     liveness + mode
 *   GET    /api/stats/overview             dashboard KPIs
 *   GET    /api/stats/timeseries?days=14   posts & requests per day
 *   GET    /api/jobs?status=&page=         job list
 *   POST   /api/jobs                       create job (validated)
 *   GET    /api/jobs/:id                   job detail
 *   PATCH  /api/jobs/:id                   control (pause|resume|cancel|retry)
 *   DELETE /api/jobs/:id
 *   GET    /api/jobs/:id/posts?page=       posts of a job
 *   GET    /api/posts?...filters           global post list
 *   GET    /api/posts/:id                  post detail
 *   GET    /api/export?format=&jobId=      JSON/CSV download
 *   GET    /api/accounts                   account pool
 *   POST   /api/accounts                   add account (cookies)
 *   PATCH  /api/accounts/:id               enable/disable
 *   DELETE /api/accounts/:id
 *   POST   /api/accounts/:id/verify        live cookie verification
 *   GET    /api/settings                   engine settings
 *   PUT    /api/settings                   update settings
 *   POST   /api/settings/preset/:name      apply safety preset
 *   POST   /api/settings/reset             factory reset
 *   GET    /api/presets                    preset catalogue
 *   GET    /api/logs?level=&category=      log history
 *   POST   /api/logs/by-ids                hydrate socket-pushed log ids
 *   POST   /api/engine/pause | resume      global panic controls
 *   GET    /api/endpoints                  query-id registry
 *   PUT    /api/endpoints                  update registry
 *   POST   /api/endpoints/discover         auto-discover from x.com
 *   POST   /api/maintenance/prune          delete old posts/logs
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { Server } from 'socket.io'
import { ENGINE_PORT } from '../config/constants'
import { SAFETY_PRESETS, settings, type PresetName } from '../config/settings'
import { guardian } from '../safety/guardian'
import { runner } from '../queue/runner'
import { bus } from '../events/bus'
import { log } from '../data/logs'
import { registerRoutes, type RouteHandler } from './router'
import { getLogsByIds } from '../data/logs'

const BOOT_TIME = Date.now()
const VERSION = '1.0.0'

export interface ApiContext {
  bootTime: number
  version: string
}

export function createApiServer(): { http: ReturnType<typeof createServer>; io: Server } {
  const context: ApiContext = { bootTime: BOOT_TIME, version: VERSION }
  const routes = registerRoutes(context)

  const http = createServer((req, res) => {
    void handle(req, res, routes).catch((err) => {
      console.error('unhandled api error:', err)
      sendJson(res, 500, { error: 'خطأ داخلي غير متوقع في المحرك' })
    })
  })

  // Combined REST + WebSocket server: socket.io keeps its default
  // "/socket.io" endpoint path so REST routes under /api stay untouched.
  // Clients connect with `io("/?XTransformPort=<port>")` — the gateway
  // routes on the query param and preserves the path.
  const io = new Server(http, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
    pingTimeout: 60_000,
    pingInterval: 25_000,
  })

  io.on('connection', (socket) => {
    socket.on('logs:hydrate', async (ids: unknown, ack?: (rows: unknown) => void) => {
      if (!Array.isArray(ids)) {
        ack?.([])
        return
      }
      const rows = await getLogsByIds(ids.filter((id): id is string => typeof id === 'string').slice(0, 100))
      ack?.(rows)
    })
  })

  bus.attach(io)
  return { http, io }
}

export function startListening(http: ReturnType<typeof createServer>): void {
  http.listen(ENGINE_PORT, () => {
    console.log(`[xcli-engine] listening on :${ENGINE_PORT}`)
  })

  const shutdown = () => {
    console.log('[xcli-engine] shutting down')
    http.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 3_000).unref()
  }
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

// ─────────────────────────── plumbing ────────────────────────────

type Routes = Map<string, RouteHandler>

/** Compile a route pattern like "/api/jobs/:id" into a matcher. */
function compilePattern(pattern: string): { regex: RegExp; keys: string[] } {
  const keys: string[] = []
  const source = pattern
    .split('/')
    .map((segment) => {
      if (segment.startsWith(':')) {
        keys.push(segment.slice(1))
        return '([^/]+)'
      }
      return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    })
    .join('/')
  return { regex: new RegExp(`^${source}$`), keys }
}

async function handle(req: IncomingMessage, res: ServerResponse, routes: Routes): Promise<void> {
  const url = new URL(req.url ?? '/', `http://localhost:${ENGINE_PORT}`)
  const method = (req.method ?? 'GET').toUpperCase()
  const key = `${method} ${url.pathname}`

  let handler: RouteHandler | undefined
  for (const [pattern, candidate] of routes) {
    if (!pattern.startsWith(`${method} `)) continue
    const { regex } = compilePattern(pattern.slice(method.length + 1))
    if (regex.test(url.pathname)) {
      handler = candidate
      break
    }
  }
  if (!handler) {
    sendJson(res, 404, { error: `مسار غير معروف: ${key}` })
    return
  }

  try {
    const body = await readBody(req)
    await handler(req, res, url, body)
  } catch (err) {
    const message = (err as Error).message ?? 'خطأ غير معروف'
    const status = (err as { status?: number }).status ?? 400
    sendJson(res, status, { error: message })
  }
}

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve) => {
    if (req.method === 'GET' || req.method === 'HEAD') {
      resolve(undefined)
      return
    }
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      if (chunks.length < 100) chunks.push(chunk)
    })
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve(undefined)
        return
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf-8')))
      } catch {
        resolve(undefined)
      }
    })
    req.on('error', () => resolve(undefined))
  })
}

export function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  if (res.writableEnded) return
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(body)
}
