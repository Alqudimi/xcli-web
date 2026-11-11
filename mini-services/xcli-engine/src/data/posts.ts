/**
 * Posts repository — globally deduplicated post storage plus per-job
 * membership records, filtered listing and CSV/JSON export shaping.
 */
import type { XPost } from '../core/types'
import { db } from './db'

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

type PostRow = Awaited<ReturnType<typeof db.post.findFirstOrThrow>>

function toDto(row: PostRow): PostDto {
  return {
    id: row.id,
    source: row.source,
    authorHandle: row.authorHandle,
    authorName: row.authorName,
    authorVerified: row.authorVerified,
    authorFollowers: row.authorFollowers,
    text: row.text,
    lang: row.lang,
    likeCount: row.likeCount,
    retweetCount: row.retweetCount,
    replyCount: row.replyCount,
    quoteCount: row.quoteCount,
    viewCount: row.viewCount,
    postedAt: row.postedAt?.toISOString() ?? null,
    isRetweet: row.isRetweet,
    isReply: row.isReply,
    isQuote: row.isQuote,
    replyToHandle: row.replyToHandle,
    quotedAuthor: row.quotedAuthor,
    quotedText: row.quotedText,
    conversationId: row.conversationId,
    mediaUrls: row.mediaUrls ? (JSON.parse(row.mediaUrls) as string[]) : [],
    url: row.url,
    createdAt: row.createdAt.toISOString(),
  }
}

/** Persist a batch of posts; returns how many were new for this job. */
export async function savePostsForJob(
  jobId: string,
  posts: XPost[],
  source: 'real' | 'demo',
): Promise<{ saved: number; fresh: number }> {
  let fresh = 0
  const orderBase = await db.extractionRecord.count({ where: { jobId } })
  for (let i = 0; i < posts.length; i++) {
    const post = posts[i]
    await db.post.upsert({
      where: { id: post.id },
      create: {
        id: post.id,
        source,
        authorHandle: post.authorHandle,
        authorName: post.authorName,
        authorVerified: post.authorVerified,
        authorFollowers: post.authorFollowers,
        text: post.text,
        lang: post.lang,
        likeCount: post.likeCount,
        retweetCount: post.retweetCount,
        replyCount: post.replyCount,
        quoteCount: post.quoteCount,
        viewCount: post.viewCount,
        postedAt: post.postedAt ? new Date(post.postedAt) : null,
        isRetweet: post.isRetweet,
        isReply: post.isReply,
        isQuote: post.isQuote,
        replyToHandle: post.replyToHandle,
        quotedAuthor: post.quotedAuthor,
        quotedText: post.quotedText,
        conversationId: post.conversationId,
        mediaCount: post.mediaUrls.length,
        mediaUrls: JSON.stringify(post.mediaUrls),
        url: post.url,
      },
      // Re-extracted posts refresh their metrics but keep the original row.
      update: {
        likeCount: post.likeCount,
        retweetCount: post.retweetCount,
        replyCount: post.replyCount,
        quoteCount: post.quoteCount,
        viewCount: post.viewCount,
      },
    })
    // Membership is what tells us whether this job found something new.
    const membership = await db.extractionRecord.findUnique({
      where: { jobId_postId: { jobId, postId: post.id } },
      select: { id: true },
    })
    if (!membership) {
      await db.extractionRecord.create({
        data: { jobId, postId: post.id, orderIdx: orderBase + i },
      })
      fresh += 1
    }
  }
  return { saved: posts.length, fresh }
}

export interface PostFilters {
  jobId?: string
  q?: string
  author?: string
  source?: 'real' | 'demo'
  from?: string
  to?: string
  sort?: 'newest' | 'oldest' | 'likes'
  page?: number
  pageSize?: number
}

function buildWhere(filters: PostFilters) {
  const where: {
    source?: string
    authorHandle?: { contains: string }
    text?: { contains: string }
    postedAt?: { gte?: Date; lte?: Date }
  } = {}
  if (filters.source) where.source = filters.source
  if (filters.author) where.authorHandle = { contains: filters.author.replace(/^@/, '') }
  if (filters.q) where.text = { contains: filters.q }
  if (filters.from || filters.to) {
    where.postedAt = {}
    if (filters.from) where.postedAt.gte = new Date(filters.from)
    if (filters.to) where.postedAt.lte = new Date(`${filters.to.slice(0, 10)}T23:59:59.999Z`)
  }
  return where
}

export async function listPosts(
  filters: PostFilters,
): Promise<{ items: PostDto[]; total: number }> {
  const page = Math.max(1, filters.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 25))
  const where = buildWhere(filters)
  const orderBy =
    filters.sort === 'oldest'
      ? [{ postedAt: 'asc' as const }]
      : filters.sort === 'likes'
        ? [{ likeCount: 'desc' as const }]
        : [{ postedAt: 'desc' as const }]

  if (filters.jobId) {
    const [records, total] = await Promise.all([
      db.extractionRecord.findMany({
        where: { jobId: filters.jobId },
        orderBy: { orderIdx: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { post: true },
      }),
      db.extractionRecord.count({ where: { jobId: filters.jobId } }),
    ])
    return { items: records.map((r) => toDto(r.post)), total }
  }

  const [rows, total] = await Promise.all([
    db.post.findMany({ where, orderBy, skip: (page - 1) * pageSize, take: pageSize }),
    db.post.count({ where }),
  ])
  return { items: rows.map(toDto), total }
}

export async function getPost(id: string): Promise<PostDto | null> {
  const row = await db.post.findUnique({ where: { id } })
  if (!row) return null
  const dto = toDto(row)
  return dto
}

/** Jobs that extracted a given post (for the detail dialog). */
export async function postJobIds(postId: string): Promise<string[]> {
  const records = await db.extractionRecord.findMany({
    where: { postId },
    select: { jobId: true },
  })
  return records.map((r) => r.jobId)
}

export async function countPosts(): Promise<{ total: number; today: number; real: number; demo: number }> {
  const now = new Date()
  const dayStart = new Date(now)
  dayStart.setUTCHours(0, 0, 0, 0)
  const [total, today, real, demo] = await Promise.all([
    db.post.count(),
    db.post.count({ where: { postedAt: { gte: dayStart } } }),
    db.post.count({ where: { source: 'real' } }),
    db.post.count({ where: { source: 'demo' } }),
  ])
  return { total, today, real, demo }
}

/** Posts per day for the overview chart (last N days, inclusive). */
export async function postsPerDay(days: number): Promise<Array<{ day: string; posts: number }>> {
  // Prisma/SQLite stores DateTime as epoch milliseconds — divide to seconds.
  const rows = (await db.$queryRawUnsafe(`
    SELECT date(COALESCE(postedAt, createdAt) / 1000, 'unixepoch') AS day, COUNT(*) AS posts
    FROM Post
    WHERE COALESCE(postedAt, createdAt) >= (strftime('%s', 'now', '-${days - 1} days') * 1000)
    GROUP BY day ORDER BY day ASC
  `)) as Array<{ day: string; posts: number }>
  return rows.map((r) => ({ day: r.day, posts: Number(r.posts) }))
}

export async function deleteAllPosts(): Promise<number> {
  const result = await db.post.deleteMany()
  return result.count
}
