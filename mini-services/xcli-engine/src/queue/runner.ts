/**
 * Queue runner — claims queued jobs and walks them to completion through
 * the guardian's safety pipeline. One generic loop serves every job type;
 * type-specific behaviour lives in the operation strategies.
 *
 * Error policy (per page attempt):
 *   • RateLimitError / AuthError → report to guardian, rotate account, retry
 *   • Network / Blocked / Parse   → report, exponential backoff, retry
 *   • NoAccountAvailable          → wait for the nearest reset, then retry
 *   • retries exhausted           → job fails with the last error
 *   • panic stop / user pause     → job returns to a safe state, resumable
 */
import { settings } from '../config/settings'
import { guardian } from '../safety/guardian'
import { DemoSource } from '../core/demo-source'
import { RealXSource } from '../core/real-source'
import type { ExtractionSource } from '../core/source'
import type { AccountLease, XPost } from '../core/types'
import {
  AuthError,
  BlockedError,
  NetworkError,
  NoAccountAvailableError,
  ParseError,
  RateLimitError,
  ValidationError,
} from '../core/errors'
import { bumpDailyUsage } from '../data/usage'
import { log } from '../data/logs'
import { savePostsForJob } from '../data/posts'
import {
  claimNextJob,
  getJob,
  updateJob,
  type JobDto,
} from '../data/jobs'
import { bus } from '../events/bus'
import { sleep } from '../safety/pacing'
import { PREPARED_CURSOR, operationFor, type OperationState } from './operations'

const MAX_WAIT_ROUNDS = 40 // ~8 minutes of "no account available" before pausing

export class QueueRunner {
  private active = 0
  private timer: ReturnType<typeof setInterval> | null = null
  private readonly sources: Record<'real' | 'demo', ExtractionSource> = {
    real: new RealXSource(),
    demo: new DemoSource(),
  }

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => void this.tick(), 1_500)
    void this.tick()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  busyCount(): number {
    return this.active
  }

  /** Claim and launch jobs while concurrency allows. */
  private async tick(): Promise<void> {
    try {
      const current = await settings.get()
      while (this.active < current.queue.concurrency) {
        const job = await claimNextJob()
        if (!job) break
        this.active += 1
        void this.run(job).finally(() => {
          this.active -= 1
        })
      }
    } catch (err) {
      console.error('runner tick failed:', err)
    }
  }

  /** Full lifecycle of one job. */
  private async run(job: JobDto): Promise<void> {
    const mode = await guardian.currentMode()
    const source = this.sources[mode]
    await updateJob(job.id, { source: mode })
    await log.info('job', `بدأت معالجة الوظيفة — ${summarizeJob(job)} [وضع ${mode === 'demo' ? 'تجريبي' : 'حقيقي'}]`, {
      jobId: job.id,
    })
    bus.emit('job:update', { id: job.id })

    try {
      await this.process(job, source, mode)
    } catch (err) {
      // Only programming errors land here — operational ones are handled below.
      console.error('job processing crashed:', err)
      await log.error('job', `خطأ غير متوقع أثناء المعالجة: ${(err as Error).message}`, { jobId: job.id })
      await updateJob(job.id, {
        status: 'failed',
        error: (err as Error).message.slice(0, 500),
        finishedAt: new Date(),
      })
    }
    bus.emit('job:update', { id: job.id })
    bus.requestStatsRefresh()
  }

  private async process(job: JobDto, source: ExtractionSource, mode: 'real' | 'demo'): Promise<void> {
    const op = operationFor(job.type)
    const params = op.parseParams(job.params)
    const state: OperationState = {}
    const queueCfg = (await settings.get()).queue

    let cursor = job.cursor
    let found = job.foundCount
    let fresh = job.newCount
    let pages = job.pagesDone
    let pageFailures = 0
    let waitRounds = 0
    let lastError = 'خطأ غير معروف'

    while (found < job.targetCount) {
      // Honour user pause / cancel mid-run (cursor is saved every page).
      const live = await getJob(job.id)
      if (!live || live.status !== 'running') {
        await log.info('job', `أُوقفت المعالجة (الحالة الحالية: ${live?.status ?? 'محذوفة'})`, { jobId: job.id })
        return
      }

      const endpoint = op.endpointFor(params, state)
      let lease: AccountLease
      try {
        lease = await guardian.acquire({ endpoint, demo: mode === 'demo', jobId: job.id })
        waitRounds = 0
      } catch (err) {
        if (err instanceof NoAccountAvailableError) {
          // Global panic stop → park the job as paused, resumable later.
          if (guardian.isPaused()) {
            await updateJob(job.id, { status: 'paused', cursor })
            await log.warn('job', 'أُوقفت الوظيفة مؤقتًا لأن المحرك متوقف احترازيًا', { jobId: job.id })
            return
          }
          waitRounds += 1
          if (waitRounds >= MAX_WAIT_ROUNDS) {
            await updateJob(job.id, {
              status: 'paused',
              cursor,
              error: 'لا يوجد حساب متاح — الوظيفة متوقفة مؤقتًا ويمكن استئنافها',
            })
            await log.warn('job', 'أُوقفت الوظيفة مؤقتًا لغياب حسابات متاحة', { jobId: job.id })
            return
          }
          await sleep(err.retryAt ? Math.min(15_000, Math.max(1_000, err.retryAt.getTime() - Date.now())) : 12_000)
          continue
        }
        throw err
      }

      try {
        const page = await op.fetchPage(source, params, state, cursor, lease)

        // Mirror rate-limit state from X's response headers.
        await guardian.reportRateLimitHeaders(lease, page.endpoint, {
          limit: page.rate.limit,
          remaining: page.rate.remaining,
          resetEpochSec: page.rate.resetEpochSec,
        })
        await guardian.reportSuccess(lease)
        pageFailures = 0

        // Preparation pages carry no posts — just continue with the marker.
        if (page.cursor === PREPARED_CURSOR && page.posts.length === 0) {
          cursor = null
          pages += 1
          await updateJob(job.id, { pagesDone: pages, cursor: null })
          continue
        }

        const accepted = op.filter ? page.posts.filter((p) => op.filter!(params, p)) : page.posts
        if (accepted.length > 0) {
          const saved = await savePostsForJob(job.id, accepted, mode)
          await bumpDailyUsage({ postsFound: saved.fresh })
          found += accepted.length
          fresh += saved.fresh
          await log.success(
            'job',
            `صفحة ${pages + 1}: ${accepted.length} منشور (${saved.fresh} جديد) — الإجمالي ${found}/${job.targetCount}`,
            { jobId: job.id, accountId: lease.id },
          )
        }

        pages += 1
        cursor = page.cursor
        await updateJob(job.id, {
          foundCount: found,
          newCount: fresh,
          pagesDone: pages,
          cursor,
        })
        bus.emit('job:update', { id: job.id })
        bus.requestStatsRefresh()

        if (!cursor) break // Source exhausted its results.
      } catch (err) {
        lastError = (err as Error).message
        pageFailures += 1

        if (err instanceof RateLimitError) {
          await guardian.reportRateLimit(lease, err.resetAt)
        } else if (err instanceof AuthError) {
          await guardian.reportAuthFailure(lease, err.kind, err.message)
        } else if (err instanceof NetworkError || err instanceof BlockedError || err instanceof ParseError) {
          await guardian.reportError(lease, err.message)
          const backoff = queueCfg.retryBackoffMs * 2 ** Math.min(pageFailures, 4)
          await log.warn('job', `تعثر الطلب (${err.name}) — انتظار ${Math.round(backoff / 1000)}ث قبل الإعادة`, {
            jobId: job.id,
          })
          await sleep(backoff)
        } else if (err instanceof ValidationError) {
          // Bad params: fail fast, no retry can help.
          await updateJob(job.id, { status: 'failed', error: err.message, finishedAt: new Date() })
          await log.error('job', `فشلت الوظيفة: ${err.message}`, { jobId: job.id })
          return
        } else {
          await guardian.reportError(lease, lastError)
        }

        if (pageFailures > queueCfg.maxRetries) {
          await updateJob(job.id, {
            status: 'failed',
            error: lastError.slice(0, 500),
            cursor,
            finishedAt: new Date(),
          })
          await log.error('job', `فشلت الوظيفة بعد ${pageFailures} محاولات — ${lastError.slice(0, 160)}`, {
            jobId: job.id,
          })
          return
        }
      }
    }

    // The loop only exits when the target is reached or results are exhausted.
    await updateJob(job.id, {
      status: 'completed',
      finishedAt: new Date(),
      resultJson: state.result ? JSON.stringify(state.result) : undefined,
    })
    await log.success(
      'job',
      `اكتملت الوظيفة — ${found} منشور (${fresh} جديد) عبر ${pages} صفحة`,
      { jobId: job.id },
    )
  }
}

function summarizeJob(job: JobDto): string {
  try {
    return operationFor(job.type).summarize(job.params as never)
  } catch {
    return job.type
  }
}

export const runner = new QueueRunner()
