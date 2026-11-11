/**
 * RealXSource — performs live GraphQL requests against x.com using the
 * account lease supplied by the guardian. Pure in the sense that it only
 * requests + parses + throws typed errors; all safety bookkeeping is done
 * by the caller (job processor) via the guardian.
 */
import {
  USER_BY_SCREEN_NAME_FEATURES,
  X_GQL_FEATURES,
} from '../config/constants'
import type { AccountLease, SearchProduct, XPost, XUser } from './types'
import type { RateHeaders } from './x-client'
import { gqlRequest } from './x-client'
import {
  extractCursor,
  parseFocalTweet,
  parseTimelinePosts,
  parseUser,
} from './parser'
import type { ExtractionSource, SourcePage } from './source'

const SEARCH_TOGGLES = { withArticleRichContentState: false }
const DETAIL_TOGGLES = { withArticleRichContentState: false }

export class RealXSource implements ExtractionSource {
  readonly name = 'real' as const

  async searchPage(
    query: string,
    product: SearchProduct,
    cursor: string | null,
    lease: AccountLease,
  ): Promise<SourcePage> {
    const { json, rate } = await gqlRequest(lease, {
      operation: 'SearchTimeline',
      variables: {
        rawQuery: query,
        count: 20,
        querySource: 'typed_query',
        product,
        ...(cursor ? { cursor } : {}),
      },
      features: X_GQL_FEATURES,
      fieldToggles: SEARCH_TOGGLES,
    })
    return {
      posts: parseTimelinePosts(json, new Set()),
      cursor: extractCursor(json),
      endpoint: 'SearchTimeline',
      rate,
    }
  }

  async userTweetsPage(
    userId: string,
    cursor: string | null,
    lease: AccountLease,
    options: { includeReplies: boolean },
  ): Promise<SourcePage> {
    const operation = options.includeReplies ? 'UserTweetsAndReplies' : 'UserTweets'
    const { json, rate } = await gqlRequest(lease, {
      operation,
      variables: {
        userId,
        count: 40,
        includePromotedContent: true,
        withQuickPromoteEligibilityTweetFields: true,
        withVoice: true,
        withV2Timeline: true,
        ...(options.includeReplies ? { withCommunity: true } : {}),
        ...(cursor ? { cursor } : {}),
      },
      features: X_GQL_FEATURES,
    })
    return {
      posts: parseTimelinePosts(json, new Set()),
      cursor: extractCursor(json),
      endpoint: operation,
      rate,
    }
  }

  async tweetDetailPage(
    tweetId: string,
    cursor: string | null,
    lease: AccountLease,
  ): Promise<SourcePage & { focalFound: boolean }> {
    const { json, rate } = await gqlRequest(lease, {
      operation: 'TweetDetail',
      variables: {
        focalTweetId: tweetId,
        referrer: 'tweet',
        with_rux_injections: false,
        includePromotedContent: true,
        withCommunity: true,
        withQuickPromoteEligibilityTweetFields: true,
        withBirdwatchNotes: true,
        withVoice: true,
        withV2Timeline: true,
        ...(cursor ? { cursor } : {}),
      },
      features: X_GQL_FEATURES,
      fieldToggles: DETAIL_TOGGLES,
    })

    const posts: XPost[] = []
    let focalFound = false
    try {
      posts.push(parseFocalTweet(json, tweetId))
      focalFound = true
    } catch {
      // Focal tweet may be unavailable; replies still parse below.
    }
    posts.push(...parseTimelinePosts(json, new Set(posts.map((p) => p.id))))

    return {
      posts,
      cursor: extractCursor(json),
      endpoint: 'TweetDetail',
      rate,
      focalFound,
    }
  }

  async userInfo(username: string, lease: AccountLease): Promise<{ user: XUser; rate: RateHeaders }> {
    const { json, rate } = await gqlRequest(lease, {
      operation: 'UserByScreenName',
      variables: { screen_name: username.replace(/^@/, ''), withSafetyModeUserFields: true },
      features: USER_BY_SCREEN_NAME_FEATURES,
    })
    return { user: parseUser(json), rate }
  }
}
