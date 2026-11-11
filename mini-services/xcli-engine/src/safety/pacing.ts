/**
 * Pacing engine — the "human rhythm" of the extractor. Every request is
 * preceded by a randomised delay; every N requests an account takes a
 * longer rest, exactly like a person scrolling and walking away.
 *
 * A small global gap additionally prevents bursts when concurrency > 1.
 */
import type { EngineSettings } from '../config/settings'
import { randInt } from '../utils/random'

const GLOBAL_MIN_GAP_MS = 600

export class PacingEngine {
  private perAccountLast = new Map<string, number>()
  private perAccountCount = new Map<string, number>()
  private globalLast = 0

  /**
   * Sleep until it is safe for `accountId` to fire its next request.
   * In demo mode delays are divided by the speed factor for a snappier UX.
   */
  async pace(accountId: string, settings: EngineSettings, demo: boolean): Promise<number> {
    const waited = this.computeWait(accountId, settings, demo)
    if (waited > 0) await sleep(waited)
    this.perAccountLast.set(accountId, Date.now())
    this.perAccountCount.set(accountId, (this.perAccountCount.get(accountId) ?? 0) + 1)
    this.globalLast = Date.now()
    return waited
  }

  /** Pure computation (testable, and used by logs before sleeping). */
  private computeWait(accountId: string, settings: EngineSettings, demo: boolean): number {
    const { safety, demo: demoCfg } = settings
    const factor = demo ? Math.max(1, demoCfg.speedFactor) : 1
    const sinceLast = Date.now() - (this.perAccountLast.get(accountId) ?? 0)
    const count = this.perAccountCount.get(accountId) ?? 0

    // Base randomised delay for this request.
    let required = randInt(safety.minDelayMs, safety.maxDelayMs) / factor

    // Periodic long rest — a human leaves the keyboard once in a while.
    if (count > 0 && count % safety.restEveryNRequests === 0) {
      required = randInt(safety.restMinMs, safety.restMaxMs) / factor
    }

    // Never burst globally, even with multiple workers running.
    const sinceGlobal = Date.now() - this.globalLast
    required = Math.max(required, GLOBAL_MIN_GAP_MS - sinceGlobal)

    // Time already elapsed since the account's last request counts in.
    return Math.max(0, Math.round(required - sinceLast))
  }

  /** Reset pacing state (used when settings change). */
  reset(): void {
    this.perAccountLast.clear()
    this.perAccountCount.clear()
    this.globalLast = 0
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Format milliseconds as a short human string for Arabic logs. */
export function describeWait(ms: number): string {
  if (ms < 1_000) return `${Math.round(ms)} م.ث`
  const seconds = ms / 1_000
  if (seconds < 60) return `${seconds.toFixed(1)} ثانية`
  const minutes = Math.floor(seconds / 60)
  return `${minutes} دقيقة و${Math.round(seconds % 60)} ثانية`
}
