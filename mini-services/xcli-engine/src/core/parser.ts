/**
 * GraphQL response parser — turns X's deeply nested timeline payloads into
 * clean domain objects. Defensive by design: X changes shapes often, so
 * every access is guarded and unknown structures degrade to skips, never
 * crashes.
 */
import type { XPost, XUser } from './types'
import { ParseError } from './errors'

/** Walk a nested object by dot-path, returning the first non-null hit. */
export function getByPath(obj: unknown, path: string): any {
  let current: any = obj
  for (const key of path.split('.')) {
    if (current == null || typeof current !== 'object') return null
    current = current[key]
  }
  return current ?? null
}

/** Extract timeline entries from any known response shape. */
function extractEntries(obj: unknown): any[] {
  const candidates = [
    'data.search_by_raw_query.search_timeline.timeline.instructions',
    'data.user.result.timeline_v2.timeline.instructions',
    'data.user.result.timeline.timeline.instructions',
    'data.threaded_conversation_with_injections_v2.instructions',
  ]
  for (const path of candidates) {
    const instructions = getByPath(obj, path)
    if (Array.isArray(instructions)) {
      const entries: any[] = []
      for (const ins of instructions) {
        if (ins?.type === 'TimelineAddEntries' && Array.isArray(ins.entries)) {
          entries.push(...ins.entries)
        }
        if (ins?.type === 'TimelineAddToModule' && Array.isArray(ins.moduleItems)) {
          entries.push(...(ins.moduleItems ?? []))
        }
      }
      if (entries.length > 0) return entries
    }
  }
  // Single-item responses (UserByScreenName, TweetResultByRestId) have no entries.
  return []
}

/** Bottom pagination cursor, if present. */
export function extractCursor(obj: unknown): string | null {
  for (const entry of extractEntries(obj)) {
    const entryId: string = entry?.entryId ?? ''
    if (entryId.startsWith('cursor-bottom')) {
      const value = entry?.content?.value ?? entry?.content?.itemContent?.value
      if (typeof value === 'string' && value.length > 0) return value
    }
  }
  return null
}

/** Map a tweet result node (any nesting) to a domain post. */
export function parseTweetResult(result: any): XPost | null {
  // Retweets wrap the original tweet; surface the original but flag it.
  if (result?.__typename === 'TweetWithVisibilityResults') {
    result = result.tweet
  }
  const legacy = result?.legacy
  if (!result || !legacy) return null

  const user = result?.core?.user_results?.result
  const userLegacy = user?.legacy
  const noteText = getByPath(result, 'note_tweet.note_tweet_results.result.text')
  const text: string = noteText ?? legacy.full_text ?? ''
  if (!text && !Array.isArray(legacy.entities?.media)) return null

  const mediaUrls: string[] = (legacy.entities?.media ?? [])
    .map((m: any) => m?.media_url_https)
    .filter((u: unknown): u is string => typeof u === 'string')

  const quoted = getByPath(result, 'quoted_status_result.result')
  const quotedLegacy = quoted?.legacy
  const quotedAuthor = quoted?.core?.user_results?.result?.legacy?.screen_name ?? null

  return {
    id: String(legacy.id_str ?? result.rest_id ?? ''),
    authorHandle: userLegacy?.screen_name ?? 'unknown',
    authorName: userLegacy?.name ?? 'Unknown',
    authorVerified: Boolean(user?.is_blue_verified),
    authorFollowers: Number(userLegacy?.followers_count ?? 0),
    text,
    lang: legacy.lang ?? null,
    likeCount: Number(legacy.favorite_count ?? 0),
    retweetCount: Number(legacy.retweet_count ?? 0),
    replyCount: Number(legacy.reply_count ?? 0),
    quoteCount: Number(legacy.quote_count ?? 0),
    viewCount: result.views?.count ? Number(result.views.count) : null,
    postedAt: legacy.created_at ? parseTwitterDate(legacy.created_at) : null,
    isRetweet: text.startsWith('RT @') || Boolean(legacy.retweeted_status_result),
    isReply: Boolean(legacy.in_reply_to_screen_name),
    isQuote: Boolean(quoted),
    replyToHandle: legacy.in_reply_to_screen_name ?? null,
    quotedAuthor,
    quotedText: quotedLegacy?.full_text?.slice(0, 280) ?? null,
    conversationId: legacy.conversation_id_str ? String(legacy.conversation_id_str) : null,
    mediaUrls,
    url: `https://x.com/${userLegacy?.screen_name ?? 'i'}/status/${legacy.id_str ?? result.rest_id}`,
  }
}

/** "Wed Nov 06 12:34:56 +0000 2024" → ISO string. */
export function parseTwitterDate(value: string): string | null {
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

/** Collect tweet nodes from timeline entries (flattens conversations). */
export function parseTimelinePosts(obj: unknown, seenIds: Set<string>): XPost[] {
  const posts: XPost[] = []
  for (const entry of extractEntries(obj)) {
    const entryId: string = entry?.entryId ?? ''
    if (entryId.startsWith('cursor-') || entryId.startsWith('messageprompt-')) continue

    const items =
      entry?.content?.items ??
      (entry?.content?.itemContent ? [{ itemContent: entry.content.itemContent }] : [])
    for (const item of items) {
      const result = item?.item?.itemContent?.tweet_results?.result ?? item?.itemContent?.tweet_results?.result
      const post = parseTweetResult(result)
      if (post && post.id && !seenIds.has(post.id)) {
        seenIds.add(post.id)
        posts.push(post)
      }
    }
  }
  return posts
}

/** Parse a user object from UserByScreenName responses. */
export function parseUser(obj: unknown): XUser {
  const user = getByPath(obj, 'data.user.result')
  const legacy = user?.legacy
  if (!legacy) throw new ParseError('تعذر تحليل استجابة معلومات الحساب — ربما الحساب غير موجود')

  return {
    id: String(user.rest_id ?? legacy.id_str ?? ''),
    handle: legacy.screen_name ?? '',
    name: legacy.name ?? '',
    verified: Boolean(user.is_blue_verified),
    followers: Number(legacy.followers_count ?? 0),
    following: Number(legacy.friends_count ?? 0),
    tweets: Number(legacy.statuses_count ?? 0),
    bio: legacy.description ?? '',
    createdAt: parseTwitterDate(legacy.created_at ?? ''),
    profileUrl: `https://x.com/${legacy.screen_name ?? ''}`,
  }
}

/** Parse the focal tweet from a TweetDetail response. */
export function parseFocalTweet(obj: unknown, tweetId: string): XPost {
  const result = getByPath(obj, `data.threaded_conversation_with_injections_v2.instructions`)
    ? findFocalTweet(extractEntries(obj), tweetId)
    : getByPath(obj, 'data.tweet.result')
  const post = parseTweetResult(result)
  if (!post) throw new ParseError('لم يتم العثور على المنشور المطلوب — قد يكون محذوفًا أو خاصًا')
  return post
}

function findFocalTweet(entries: any[], tweetId: string): any {
  for (const entry of entries) {
    const result =
      entry?.content?.itemContent?.tweet_results?.result ??
      entry?.content?.content?.tweetResult?.result
    const id = result?.legacy?.id_str ?? result?.rest_id
    if (id === tweetId) return result
  }
  // First tweet entry is the focal one in practice.
  for (const entry of entries) {
    const result = entry?.content?.itemContent?.tweet_results?.result
    if (result) return result
  }
  return null
}

/** Detect X's structured API errors inside a 200 response. */
export function extractApiErrors(obj: unknown): string[] {
  const errors = (obj as any)?.errors
  if (!Array.isArray(errors)) return []
  return errors.map((e: any) => String(e?.message ?? e?.code ?? 'خطأ غير معروف'))
}
