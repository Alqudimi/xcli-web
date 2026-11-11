/**
 * Jobs repository — CRUD plus the queue semantics (claim, pause, resume,
 * retry) used by the runner. All mutations are guarded by status checks so
 * two workers can never claim the same job.
 */
import { db } from './db'

export type JobStatus = 'queued' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled'

export interface JobDto {
  id: string
  type: string
  params: Record<string, unknown>
  status: JobStatus
  priority: number
  source: string
  targetCount: number
  foundCount: number
  newCount: number
  pagesDone: number
  error: string | null
  cursor: string | null
  result: Record<string, unknown> | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
}

export interface CreateJobInput {
  type: string
  params: Record<string, unknown>
  priority: number
  targetCount: number
  source: 'real' | 'demo'
}

function toDto(row: {
  id: string
  type: string
  paramsJson: string
  status: string
  priority: number
  source: string
  targetCount: number
  foundCount: number
  newCount: number
  pagesDone: number
  error: string | null
  cursor: string | null
  resultJson: string | null
  createdAt: Date
  startedAt: Date | null
  finishedAt: Date | null
}): JobDto {
  return {
    id: row.id,
    type: row.type,
    params: JSON.parse(row.paramsJson) as Record<string, unknown>,
    status: row.status as JobStatus,
    priority: row.priority,
    source: row.source,
    targetCount: row.targetCount,
    foundCount: row.foundCount,
    newCount: row.newCount,
    pagesDone: row.pagesDone,
    error: row.error,
    cursor: row.cursor,
    result: row.resultJson ? (JSON.parse(row.resultJson) as Record<string, unknown>) : null,
    createdAt: row.createdAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    finishedAt: row.finishedAt?.toISOString() ?? null,
  }
}

export async function createJob(input: CreateJobInput): Promise<JobDto> {
  const row = await db.extractionJob.create({
    data: {
      type: input.type,
      paramsJson: JSON.stringify(input.params),
      priority: input.priority,
      targetCount: input.targetCount,
      source: input.source,
    },
  })
  return toDto(row)
}

export interface ListJobsFilter {
  status?: string
  page?: number
  pageSize?: number
}

export async function listJobs(filter: ListJobsFilter = {}): Promise<{ items: JobDto[]; total: number }> {
  const page = Math.max(1, filter.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, filter.pageSize ?? 20))
  const where = filter.status ? { status: filter.status } : {}
  const [rows, total] = await Promise.all([
    db.extractionJob.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.extractionJob.count({ where }),
  ])
  return { items: rows.map(toDto), total }
}

export async function getJob(id: string): Promise<JobDto | null> {
  const row = await db.extractionJob.findUnique({ where: { id } })
  return row ? toDto(row) : null
}

export interface JobProgressPatch {
  foundCount?: number
  newCount?: number
  pagesDone?: number
  cursor?: string | null
  status?: JobStatus
  source?: 'real' | 'demo'
  error?: string | null
  resultJson?: string | null
  startedAt?: Date
  finishedAt?: Date
}

export async function updateJob(id: string, patch: JobProgressPatch): Promise<JobDto | null> {
  const row = await db.extractionJob
    .update({ where: { id }, data: patch })
    .catch(() => null)
  return row ? toDto(row) : null
}

/**
 * Atomically claim the next queued job (priority first, then FIFO).
 * The conditional update guarantees single ownership even with concurrency.
 */
export async function claimNextJob(): Promise<JobDto | null> {
  const candidate = await db.extractionJob.findFirst({
    where: { status: 'queued' },
    orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
  })
  if (!candidate) return null
  const claimed = await db.extractionJob.updateMany({
    where: { id: candidate.id, status: 'queued' },
    data: { status: 'running', startedAt: new Date() },
  })
  if (claimed.count === 0) return null
  return getJob(candidate.id)
}

/** Queue control transitions — each is only valid from specific states. */
export async function pauseJob(id: string): Promise<JobDto | null> {
  await db.extractionJob.updateMany({ where: { id, status: 'running' }, data: { status: 'paused' } })
  return getJob(id)
}

export async function resumeJob(id: string): Promise<JobDto | null> {
  await db.extractionJob.updateMany({
    where: { id, status: 'paused' },
    data: { status: 'queued', error: null },
  })
  return getJob(id)
}

export async function cancelJob(id: string): Promise<JobDto | null> {
  await db.extractionJob.updateMany({
    where: { id, status: { in: ['queued', 'running', 'paused'] } },
    data: { status: 'cancelled', finishedAt: new Date() },
  })
  return getJob(id)
}

export async function retryJob(id: string): Promise<JobDto | null> {
  await db.extractionJob.updateMany({
    where: { id, status: 'failed' },
    data: { status: 'queued', error: null },
  })
  return getJob(id)
}

export async function deleteJob(id: string): Promise<boolean> {
  const row = await db.extractionJob.delete({ where: { id } }).catch(() => null)
  return row !== null
}
