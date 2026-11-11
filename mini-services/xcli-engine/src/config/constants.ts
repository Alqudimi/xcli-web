/**
 * X API constants — everything the extraction core needs to talk to X's
 * internal GraphQL API exactly like the official web client does.
 *
 * The bearer token below is the PUBLIC web-client token that ships inside
 * every browser bundle of x.com (it is not a secret and carries no privileges
 * on its own — authentication always requires the user's cookies).
 */

export const X_GQL_BASE = 'https://x.com/i/api/graphql'

/** Public web-client bearer token (visible in x.com's JS bundle). */
export const X_BEARER_TOKEN =
  'AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA'

/**
 * Default GraphQL query ids per operation. X rotates these periodically;
 * they can be refreshed from the settings screen or auto-discovery.
 * (Current values sourced from the twscrape project, Nov 2026.)
 */
export const DEFAULT_QUERY_IDS: Record<string, string> = {
  SearchTimeline: 'vLHjqbDv7TPFMBkIIO1nOA',
  UserTweets: 'D6z-FJI2pKuwEeYYxVIGbg',
  UserTweetsAndReplies: 'FmuxExUC21Xn_C2NwtX5sQ',
  UserByScreenName: 'AMIBMjtxEEATh4z8V9GtRg',
  UserByRestId: 'mxaYWwt52eAb6OAzYHMVzg',
  TweetDetail: 'dQDdKtt882nl-Km98FJGSQ',
  UserMedia: 'iTSlWbsmD00dAE7Sk9xvIw',
  Followers: 'Xe3y9_ndZ9-RtWz8zd_wpg',
  Following: 'eDqlbOS46zda8jDT8dEQ_Q',
  Retweeters: 'VzgCyBwfqzAvPjK2E4U2vA',
}

/** Operations the engine actually uses (subset kept for the registry UI). */
export const USED_OPERATIONS = [
  'SearchTimeline',
  'UserTweets',
  'UserTweetsAndReplies',
  'UserByScreenName',
  'TweetDetail',
] as const

export type UsedOperation = (typeof USED_OPERATIONS)[number]

/** Feature flags the web client sends with every GraphQL request. */
export const X_GQL_FEATURES: Record<string, boolean> = {
  articles_preview_enabled: true,
  c9s_tweet_anatomy_moderator_badge_enabled: true,
  communities_web_enable_tweet_community_results_fetch: true,
  creator_subscriptions_quote_tweet_preview_enabled: false,
  creator_subscriptions_tweet_preview_api_enabled: true,
  freedom_of_speech_not_reach_fetch_enabled: true,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
  longform_notetweets_consumption_enabled: true,
  longform_notetweets_inline_media_enabled: true,
  longform_notetweets_rich_text_read_enabled: true,
  responsive_web_edit_tweet_api_enabled: true,
  responsive_web_enhance_cards_enabled: false,
  responsive_web_graphql_exclude_directive_enabled: true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  responsive_web_grok_community_note_auto_translation_is_enabled: false,
  responsive_web_graphql_timeline_navigation_enabled: true,
  responsive_web_grok_imagine_annotation_enabled: false,
  responsive_web_media_download_video_enabled: false,
  responsive_web_profile_redirect_enabled: true,
  responsive_web_twitter_article_tweet_consumption_enabled: true,
  rweb_tipjar_consumption_enabled: true,
  rweb_video_timestamps_enabled: true,
  standardized_nudges_misinfo: true,
  tweet_awards_web_tipping_enabled: false,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
  tweet_with_visibility_results_prefer_gql_media_interstitial_enabled: false,
  tweetypie_unmention_optimization_enabled: true,
  verified_phone_label_enabled: false,
  view_counts_everywhere_api_enabled: true,
  responsive_web_grok_analyze_button_fetch_trends_enabled: false,
  premium_content_api_read_enabled: false,
  profile_label_improvements_pcf_label_in_post_enabled: false,
  responsive_web_grok_share_attachment_enabled: false,
  responsive_web_grok_analyze_post_followups_enabled: false,
  responsive_web_grok_image_annotation_enabled: false,
  responsive_web_grok_analysis_button_from_backend: false,
  responsive_web_jetfuel_frame: false,
  rweb_video_screen_enabled: true,
  responsive_web_grok_show_grok_translated_post: true,
}

/** Extra feature flags required by UserByScreenName. */
export const USER_BY_SCREEN_NAME_FEATURES: Record<string, boolean> = {
  ...X_GQL_FEATURES,
  highlights_tweets_tab_ui_enabled: true,
  hidden_profile_likes_enabled: true,
  hidden_profile_subscriptions_enabled: true,
  subscriptions_verification_info_verified_since_enabled: true,
  subscriptions_verification_info_is_identity_verified_enabled: false,
  responsive_web_twitter_article_notes_tab_enabled: false,
  subscriptions_feature_can_gift_premium: false,
}

/** Realistic browser fingerprints — one is pinned to each account. */
export const USER_AGENT_POOL: string[] = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15',
  'Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0',
]

/** Built-in simulated account used when the engine runs in demo mode. */
export const DEMO_ACCOUNT_USERNAME = 'demo_account'

/** Engine service port (matches the gateway XTransformPort convention). */
export const ENGINE_PORT = Number(process.env.ENGINE_PORT ?? 3030)

/** How long a paused/queued job stays picked up by the runner poll loop. */
export const RUNNER_POLL_MS = 1_500

/** Cap of log rows kept for the UI history endpoints. */
export const LOG_RETENTION_ROWS = 5_000
