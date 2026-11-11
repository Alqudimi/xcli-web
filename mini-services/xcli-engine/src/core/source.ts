/**
 * ExtractionSource — the abstraction every job processor depends on.
 * Two implementations exist:
 *   • RealXSource — talks to X's GraphQL API with real account cookies
 *   • DemoSource  — generates realistic simulated data (labeled demo)
 * The processor cannot tell them apart, which keeps mode switching trivial.
 */
import type { PageResult, SearchProduct, XUser } from './types'
import type { AccountLease } from './types'
import type { RateHeaders } from './x-client'

export interface SourcePage extends PageResult {
  rate: RateHeaders
}

export interface ExtractionSource {
  readonly name: 'real' | 'demo'

  searchPage(
    query: string,
    product: SearchProduct,
    cursor: string | null,
    lease: AccountLease,
  ): Promise<SourcePage>

  userTweetsPage(
    userId: string,
    cursor: string | null,
    lease: AccountLease,
    options: { includeReplies: boolean },
  ): Promise<SourcePage>

  tweetDetailPage(
    tweetId: string,
    cursor: string | null,
    lease: AccountLease,
  ): Promise<SourcePage & { focalFound: boolean }>

  userInfo(username: string, lease: AccountLease): Promise<{ user: XUser; rate: RateHeaders }>
}
