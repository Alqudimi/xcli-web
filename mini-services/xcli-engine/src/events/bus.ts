/**
 * Event bus — the single bridge between engine internals and connected
 * dashboards. Modules publish domain events; the socket layer broadcasts
 * them. This keeps the engine decoupled from transport concerns.
 */
import type { Server } from 'socket.io'

export interface EngineEventMap {
  'job:update': { id: string }
  'job:new': { id: string }
  'log:new': { id: string }
  'engine:status': { paused: boolean; mode: 'real' | 'demo'; reason?: string }
  'rate-limit:update': { accountId: string }
  /** Coalesced signal that KPIs changed (throttled to ~1/sec). */
  'stats:update': { at: string }
}

class EventBus {
  private io: Server | null = null
  private statsDirty = false
  private statsTimer: ReturnType<typeof setInterval> | null = null

  /** Called once by the API server after socket.io is created. */
  attach(io: Server): void {
    this.io = io
  }

  emit<K extends keyof EngineEventMap>(event: K, payload: EngineEventMap[K]): void {
    if (!this.io) return
    this.io.emit(event, payload)
  }

  /** Request a KPI refresh on clients — coalesced so bursts cost nothing. */
  requestStatsRefresh(): void {
    this.statsDirty = true
    if (this.statsTimer) return
    this.statsTimer = setInterval(() => {
      if (!this.statsDirty) {
        if (this.statsTimer) clearInterval(this.statsTimer)
        this.statsTimer = null
        return
      }
      this.statsDirty = false
      this.emit('stats:update', { at: new Date().toISOString() })
    }, 1_000)
  }
}

export const bus = new EventBus()
