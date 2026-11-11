/**
 * Job operations — one strategy per job type. Each operation knows how to
 * validate its params, describe itself in the UI, pick the rate-limit
 * endpoint for the next page and fetch that page through a source.
 *
 * The processor (runner.ts) owns the generic loop: pacing, retries, error
 * classification and progress persistence. Operations stay declarative.
 */
import { z } from 'zod'
import type { AccountLease, JobType, XPost, XUser } from '../core/types'
import { ValidationError } from '../core/errors'
import type { ExtractionSource, SourcePage } from '../core/source'

/** Marker cursor meaning "preparation step finished, start real pages". */
export const PREPARED_CURSOR = '__prepared__'

// ───────────────────────── Param schemas ─────────────────────────

const searchParamsSchema = z.object({
  query: z.string().trim().min(2, 'استعلام البحث قصير جدًا').max(500),
  product: z.enum(['Top', 'Latest', 'Media']).default('Latest'),
})

const userTimelineParamsSchema = z.object({
  username: z.string().trim().min(1).max(20).regex(/^@?[\w.]+$/, 'اسم مستخدم غير صالح'),
  includeReplies: z.boolean().default(false),
  includeRetweets: z.boolean().default(true),
})

const tweetDetailParamsSchema = z.object({
  tweetUrl: z.string().trim().min(4),
})

const userInfoParamsSchema = z.object({
  username: z.string().trim().min(1).max(20).regex(/^@?[\w.]+$/, 'اسم مستخدم غير صالح'),
})

// ───────────────────────── Operation shape ───────────────────────

/** Mutable per-run state (never persisted; cursor lives on the job). */
export interface OperationState {
  /** Resolved user id for timeline jobs. */
  userId?: string
  /** Structured result saved to the job when it finishes. */
  result?: Record<string, unknown>
}

export interface JobOperation<P> {
  type: JobType
  parseParams(raw: unknown): P
  summarize(params: P): string
  /** Rate-limit key for the request the next fetchPage will make. */
  endpointFor(params: P, state: OperationState): string
  /** Fetch the next page (may be a preparation step returning the marker). */
  fetchPage(
    source: ExtractionSource,
    params: P,
    state: OperationState,
    cursor: string | null,
    lease: AccountLease,
  ): Promise<SourcePage>
  /** Optional client-side post filter (replies/retweets preferences). */
  filter?(params: P, post: XPost): boolean
}

// ───────────────────────── search ────────────────────────────────

export const searchOperation: JobOperation<z.infer<typeof searchParamsSchema>> = {
  type: 'search',
  parseParams(raw) {
    const parsed = searchParamsSchema.safeParse(raw)
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0].message)
    return parsed.data
  },
  summarize: (p) => `بحث: «${p.query}» (${p.product === 'Top' ? 'الأكثر تفاعلًا' : p.product === 'Media' ? 'وسائط' : 'الأحدث'})`,
  endpointFor: () => 'SearchTimeline',
  fetchPage: (source, params, _state, cursor, lease) =>
    source.searchPage(params.query, params.product, cursor, lease),
}

// ───────────────────────── user_timeline ─────────────────────────

export const userTimelineOperation: JobOperation<z.infer<typeof userTimelineParamsSchema>> = {
  type: 'user_timeline',
  parseParams(raw) {
    const parsed = userTimelineParamsSchema.safeParse(raw)
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0].message)
    return parsed.data
  },
  summarize: (p) =>
    `منشورات @${p.username.replace(/^@/, '')}${p.includeReplies ? ' مع الردود' : ''}${p.includeRetweets ? '' : ' دون إعادات النشر'}`,
  endpointFor: (params, state) =>
    state.userId
      ? params.includeReplies
        ? 'UserTweetsAndReplies'
        : 'UserTweets'
      : 'UserByScreenName',
  async fetchPage(source, params, state, cursor, lease) {
    if (!state.userId) {
      // Preparation page: resolve the handle into a user id (one request).
      const { user, rate } = await source.userInfo(params.username, lease)
      state.userId = user.id
      state.result = { user: userSummary(user) }
      return { posts: [], cursor: PREPARED_CURSOR, endpoint: 'UserByScreenName', rate }
    }
    const page = await source.userTweetsPage(state.userId, cursor, lease, {
      includeReplies: params.includeReplies,
    })
    // After resolving, the rate key switches to the timeline operation.
    return { ...page, endpoint: params.includeReplies ? 'UserTweetsAndReplies' : 'UserTweets' }
  },
  filter: (params, post) => {
    if (!params.includeReplies && post.isReply) return false
    if (!params.includeRetweets && post.isRetweet) return false
    return true
  },
}

// ───────────────────────── tweet_detail ──────────────────────────

export const tweetDetailOperation: JobOperation<z.infer<typeof tweetDetailParamsSchema>> = {
  type: 'tweet_detail',
  parseParams(raw) {
    const parsed = tweetDetailParamsSchema.safeParse(raw)
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0].message)
    const tweetUrl = parsed.data.tweetUrl
    const id = extractTweetId(tweetUrl)
    if (!id) {
      throw new ValidationError('تعذر استخراج معرف المنشور من الرابط — تأكد من صيغته')
    }
    return { tweetUrl: id }
  },
  summarize: (p) => `منشور وردوده: ${p.tweetUrl}`,
  endpointFor: () => 'TweetDetail',
  async fetchPage(source, params, state, cursor, lease) {
    const page = await source.tweetDetailPage(params.tweetUrl, cursor, lease)
    if (page.focalFound && page.posts[0]) {
      state.result = { focal: postSummary(page.posts[0]) }
    }
    return page
  },
}

// ───────────────────────── user_info ─────────────────────────────

export const userInfoOperation: JobOperation<z.infer<typeof userInfoParamsSchema>> = {
  type: 'user_info',
  parseParams(raw) {
    const parsed = userInfoParamsSchema.safeParse(raw)
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0].message)
    return parsed.data
  },
  summarize: (p) => `معلومات الحساب @${p.username.replace(/^@/, '')}`,
  endpointFor: () => 'UserByScreenName',
  async fetchPage(source, params, state, _cursor, lease) {
    const { user, rate } = await source.userInfo(params.username, lease)
    state.result = { user: userSummary(user) }
    // Single-shot job: no further pages.
    return { posts: [], cursor: null, endpoint: 'UserByScreenName', rate }
  },
}

// ───────────────────────── Registry ──────────────────────────────

const OPERATIONS: Record<JobType, JobOperation<never>> = {
  search: searchOperation as unknown as JobOperation<never>,
  user_timeline: userTimelineOperation as unknown as JobOperation<never>,
  tweet_detail: tweetDetailOperation as unknown as JobOperation<never>,
  user_info: userInfoOperation as unknown as JobOperation<never>,
}

/** Look up the strategy for a job type (throws for unknown types). */
export function operationFor(type: string): JobOperation<never> {
  const op = OPERATIONS[type as JobType]
  if (!op) throw new ValidationError(`نوع وظيفة غير معروف: ${type}`)
  return op
}

// ───────────────────────── Helpers ───────────────────────────────

/** Accepts a full URL, an id, or a status path and returns the tweet id. */
export function extractTweetId(input: string): string | null {
  const trimmed = input.trim()
  if (/^\d{5,25}$/.test(trimmed)) return trimmed
  const match = /(?:x|twitter)\.com\/\w+\/status(?:es)?\/(\d{5,25})/i.exec(trimmed)
  return match ? match[1] : null
}

function userSummary(user: XUser): Record<string, unknown> {
  return {
    id: user.id,
    handle: user.handle,
    name: user.name,
    verified: user.verified,
    followers: user.followers,
    following: user.following,
    tweets: user.tweets,
    bio: user.bio,
    createdAt: user.createdAt,
    profileUrl: user.profileUrl,
  }
}

function postSummary(post: XPost): Record<string, unknown> {
  return {
    id: post.id,
    authorHandle: post.authorHandle,
    text: post.text.slice(0, 280),
    likeCount: post.likeCount,
    retweetCount: post.retweetCount,
    replyCount: post.replyCount,
    postedAt: post.postedAt,
    url: post.url,
  }
}
