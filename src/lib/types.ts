/**
 * Shared DTO types — mirror of the engine's API contracts.
 * Keep in sync with mini-services/xcli-engine/src/{core/types,data/*}.ts
 */

export type JobType = 'search' | 'user_timeline' | 'tweet_detail' | 'user_info'
export type JobStatus = 'queued' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled'
export type LogLevel = 'info' | 'success' | 'warn' | 'error'
export type LogCategory = 'engine' | 'safety' | 'queue' | 'account' | 'api' | 'job'
export type SearchProduct = 'Top' | 'Latest' | 'Media'
export type EngineMode = 'real' | 'demo'
export type RequestedMode = 'auto' | 'real' | 'demo'

export interface JobDto {
  id: string
  type: JobType | string
  params: Record<string, unknown>
  status: JobStatus
  priority: number
  source: 'real' | 'demo' | string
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

export interface PostDto {
  id: string
  source: string
  authorHandle: string
  authorName: string
  authorVerified: boolean
  authorFollowers: number
  text: string
  lang: string | null
  likeCount: number
  retweetCount: number
  replyCount: number
  quoteCount: number
  viewCount: number | null
  postedAt: string | null
  isRetweet: boolean
  isReply: boolean
  isQuote: boolean
  replyToHandle: string | null
  quotedAuthor: string | null
  quotedText: string | null
  conversationId: string | null
  mediaUrls: string[]
  url: string
  createdAt: string
}

export interface RateLimitDto {
  endpoint: string
  limit: number
  remaining: number
  resetAt: string | null
}

export interface AccountDto {
  id: string
  username: string
  displayName: string | null
  isDemo: boolean
  status: 'active' | 'cooldown' | 'disabled' | 'banned' | 'locked' | 'invalid' | string
  healthScore: number
  totalRequests: number
  failedRequests: number
  requestsToday: number
  requestsHour: number
  lastUsedAt: string | null
  lastError: string | null
  cooldownUntil: string | null
  createdAt: string
  authTokenMasked: string
  ct0Masked: string | null
  userAgent: string
  rateLimits: RateLimitDto[]
}

export interface LogDto {
  id: string
  level: LogLevel
  category: LogCategory
  message: string
  meta: Record<string, unknown> | null
  accountId: string | null
  jobId: string | null
  createdAt: string
}

export interface OverviewStats {
  engine: {
    mode: EngineMode
    requestedMode: RequestedMode
    paused: boolean
    pauseReason: string | null
    uptimeSec: number
    version: string
  }
  accounts: { total: number; active: number; real: number; demo: number; coolingDown: number }
  jobs: { total: number; queued: number; running: number; completed: number; failed: number }
  posts: { total: number; today: number; real: number; demo: number }
  requests: { today: number; globalQuota: number }
}

export interface TimeseriesPoint {
  day: string
  posts: number
  requests: number
}

export interface SafetySettings {
  preset: 'safe' | 'balanced' | 'fast' | 'custom'
  minDelayMs: number
  maxDelayMs: number
  restEveryNRequests: number
  restMinMs: number
  restMaxMs: number
  rateLimitReservePct: number
  dailyQuotaPerAccount: number
  hourlyQuotaPerAccount: number
  globalDailyQuota: number
  maxConsecutiveFailures: number
  cooldownAfterLimitSec: number
  requestTimeoutMs: number
}

export interface EngineSettings {
  mode: RequestedMode
  safety: SafetySettings
  queue: { concurrency: number; maxRetries: number; retryBackoffMs: number }
  endpoints: Record<string, string>
  demo: { speedFactor: number }
}

export interface PresetDto {
  key: 'safe' | 'balanced' | 'fast'
  label: string
  description: string
  values: SafetySettings
}

export interface UserResult {
  id: string
  handle: string
  name: string
  verified: boolean
  followers: number
  following: number
  tweets: number
  bio: string
  createdAt: string | null
  profileUrl: string
}

export interface FocalResult {
  id: string
  authorHandle: string
  text: string
  likeCount: number
  retweetCount: number
  replyCount: number
  postedAt: string | null
  url: string
}

export interface Paged<T> {
  items: T[]
  total: number
}
