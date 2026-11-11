/**
 * Domain types shared across the engine. These mirror what the API layer
 * serialises to the dashboard — keep them framework-free and prisma-free.
 */

// ─────────────────────────── Posts & users ───────────────────────────

export interface XUser {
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

export interface XPost {
  id: string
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
}

/** One page of results returned by an extraction source. */
export interface PageResult {
  posts: XPost[]
  cursor: string | null
  /** Present for operations that resolve a user profile. */
  user?: XUser
  /** Rate-limit key this request counted against (GraphQL operation name). */
  endpoint: string
}

// ─────────────────────────── Job params ──────────────────────────────

export type SearchProduct = 'Top' | 'Latest' | 'Media'

export interface SearchJobParams {
  query: string
  product: SearchProduct
}

export interface UserTimelineJobParams {
  username: string
  includeReplies: boolean
  includeRetweets: boolean
}

export interface TweetDetailJobParams {
  tweetUrl: string
}

export interface UserInfoJobParams {
  username: string
}

export type JobParams =
  | SearchJobParams
  | UserTimelineJobParams
  | TweetDetailJobParams
  | UserInfoJobParams

export type JobType = 'search' | 'user_timeline' | 'tweet_detail' | 'user_info'

export const JOB_TYPE_LABELS: Record<JobType, string> = {
  search: 'بحث في المنشورات',
  user_timeline: 'منشورات حساب',
  tweet_detail: 'تفاصيل منشور وردوده',
  user_info: 'معلومات حساب',
}

// ─────────────────────────── Accounts ────────────────────────────────

/** Account row decrypted and ready for use by the HTTP client. */
export interface AccountLease {
  id: string
  username: string
  isDemo: boolean
  authToken: string
  ct0: string | null
  userAgent: string
}

// ─────────────────────────── API DTOs ────────────────────────────────

export interface OverviewStats {
  engine: {
    mode: 'real' | 'demo'
    requestedMode: 'auto' | 'real' | 'demo'
    paused: boolean
    uptimeSec: number
    version: string
  }
  accounts: { total: number; active: number; real: number; demo: number; coolingDown: number }
  jobs: { total: number; queued: number; running: number; completed: number; failed: number }
  posts: { total: number; today: number; real: number; demo: number }
  requests: { today: number; globalQuota: number }
}
