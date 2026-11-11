/**
 * DemoSource — simulated extraction used when no real accounts exist yet
 * (or the user explicitly enables demo mode). Produces realistic Arabic
 * content so the whole pipeline — jobs, pacing, storage, export — can be
 * exercised and verified without risking a real account.
 *
 * Everything it creates is stored with source="demo" and labeled in the UI.
 */
import type { AccountLease, SearchProduct, XPost, XUser } from './types'
import type { ExtractionSource, SourcePage } from './source'
import { chance, pick, randInt, randomTweetId } from '../utils/random'

// ───────────────────────────── Content pools ─────────────────────────────

const AUTHORS: Array<{ handle: string; name: string; verified: boolean }> = [
  { handle: 'tech_hub_ar', name: 'مجتمع التقنية', verified: true },
  { handle: 'sara_dev', name: 'سارة | مطورة ويب', verified: false },
  { handle: 'khabar_now', name: 'أخبار الآن', verified: true },
  { handle: 'mohd_ali', name: 'محمد علي', verified: false },
  { handle: 'data_science', name: 'علم البيانات بالعربية', verified: false },
  { handle: 'layla_q', name: 'ليلى قاسم', verified: false },
  { handle: 'startup_ar', name: 'ريادة أعمال', verified: true },
  { handle: 'abufaisal', name: 'أبو فيصل', verified: false },
  { handle: 'nour_designs', name: 'نور | مصممة', verified: false },
  { handle: 'econ_watch', name: 'مرصد الاقتصاد', verified: true },
  { handle: 'ahmed_codes', name: 'أحمد يبرمج', verified: false },
  { handle: 'health_tip', name: 'صحتك أولاً', verified: false },
]

const TOPIC_SENTENCES: string[] = [
  'إطلاق جديد في عالم الذكاء الاصطناعي يقلب الموازين — التفاصيل مثيرة جدًا.',
  'خبر عاجل: ارتفاع قياسي في الأسواق العالمية بعد إعلان غير متوقع.',
  'أفضل نصيحة تلقيتها في مسيرتي المهنية: ابدأ صغيرًا لكن ابدأ اليوم.',
  'هل جربتم الأداة الجديدة؟ تجربة الاستخدام سلسة بشكل مذهل.',
  'تحليل: ما الذي تغير فعليًا خلال الأشهر الأخيرة في هذا القطاع؟',
  'مشاريع جانبية بسيطة تصنع فرقًا كبيرًا مع الوقت. استمرار هو السر.',
  'النتائج الأولية تشير إلى نمو متسارع في الاستخدام العربي للمنصة.',
  'دراسة جديدة تكشف علاقة مثيرة بين النوم المنتظم والإنتاجية.',
  'الحصة السوقية تتغير بسرعة — الشركات التي تتكيف تنجو فقط.',
  'ورشة عمل مجانية الأسبوع القادم عن تحليل البيانات للمبتدئين.',
  'تذكير: التوثيق الجيد يوفر عليك ساعات من العمل لاحقًا.',
  'المنافسة اشتدت بين المنصات والمستخدم هو الرابح الأكبر.',
  'أعلنوا عن تحديث كبير يعالج أبرز الشكاوى من المستخدمين.',
  'قصة نجاح بدأت من غرفة صغيرة وانتهت بشراكة عالمية.',
  'هل تعلم أن أغلب الأفكار العظيمة وُلدت من مشكلة شخصية مزعجة؟',
  'نصيحة عملية: راجع أهدافك كل أحد ولو لعشر دقائق فقط.',
]

const HASHTAG_POOL = ['#تقنية', '#ذكاء_اصطناعي', '#أخبار', '#ريادة', '#برمجة', '#تصميم', '#اقتصاد', '#صحة']
const QUESTION_TAILS = [' ما رأيكم؟', ' شاركونا تجاربكم.', ' وشاركوني رأيكم.', '']

// ───────────────────────────── Generators ─────────────────────────────

function cursorPage(cursor: string | null): number {
  if (!cursor) return 0
  const match = /^demo-page-(\d+)$/.exec(cursor)
  return match ? Number(match[1]) : 0
}

function buildPost(overrides: Partial<XPost> = {}): XPost {
  const author = pick(AUTHORS)
  const sentence = pick(TOPIC_SENTENCES)
  const hashtags = chance(0.55) ? ` ${pick(HASHTAG_POOL)}${chance(0.3) ? ` ${pick(HASHTAG_POOL)}` : ''}` : ''
  const question = pick(QUESTION_TAILS)
  const ageHours = randInt(1, 24 * 20)
  const postedAt = new Date(Date.now() - ageHours * 3_600_000)
  const virality = Math.random() ** 3
  const id = overrides.id ?? randomTweetId()

  return {
    id,
    authorHandle: author.handle,
    authorName: author.name,
    authorVerified: author.verified,
    authorFollowers: randInt(120, 480_000),
    text: `${sentence}${hashtags}${question}`,
    lang: 'ar',
    likeCount: Math.round(virality * 12_000 + randInt(0, 90)),
    retweetCount: Math.round(virality * 3_400 + randInt(0, 25)),
    replyCount: Math.round(virality * 900 + randInt(0, 12)),
    quoteCount: Math.round(virality * 400 + randInt(0, 8)),
    viewCount: Math.round(virality * 900_000 + randInt(500, 20_000)),
    postedAt: postedAt.toISOString(),
    isRetweet: chance(0.12),
    isReply: false,
    isQuote: chance(0.15),
    replyToHandle: null,
    quotedAuthor: null,
    quotedText: null,
    conversationId: id,
    mediaUrls: chance(0.25) ? ['https://picsum.photos/seed/xcli/800/450'] : [],
    url: `https://x.com/${author.handle}/status/${id}`,
    ...overrides,
  }
}

function makeUser(username: string): XUser {
  const author = pick(AUTHORS)
  const clean = username.replace(/^@/, '') || author.handle
  return {
    id: String(randInt(100_000, 999_999_999)),
    handle: clean,
    name: author.name,
    verified: chance(0.3),
    followers: randInt(150, 850_000),
    following: randInt(50, 3_000),
    tweets: randInt(200, 60_000),
    bio: pick([
      'مهتم بالتقنية ومتابع لأخبار الذكاء الاصطناعي',
      'أكتب عن ريادة الأعمال والاقتصاد',
      'مطور برمجيات أشارك ما أتعلمه يوميًا',
      'صانعة محتوى في مجال التصميم والإبداع',
    ]),
    createdAt: new Date(Date.now() - randInt(200, 3_600) * 86_400_000).toISOString(),
    profileUrl: `https://x.com/${clean}`,
  }
}

// ───────────────────────────── Source ─────────────────────────────

export class DemoSource implements ExtractionSource {
  readonly name = 'demo' as const

  async searchPage(
    query: string,
    product: SearchProduct,
    cursor: string | null,
    _lease: AccountLease,
  ): Promise<SourcePage> {
    const page = cursorPage(cursor)
    // Sprinkle the raw query into some texts for believable results.
    const cleanedQuery = query.replace(/[^\p{L}\p{N}\s]/gu, '').trim().slice(0, 40)
    const posts = Array.from({ length: 20 }, (_, i) => {
      const overrides: Partial<XPost> = {}
      if (i % 4 === 0 && cleanedQuery && !query.startsWith('from:')) {
        overrides.text = `${cleanedQuery} — ${pick(TOPIC_SENTENCES)}`
      }
      if (product === 'Latest') {
        overrides.postedAt = new Date(Date.now() - randInt(5, 400) * 60_000).toISOString()
      }
      return buildPost(overrides)
    })
    return {
      posts,
      // Occasionally report exhausted results so "completed" paths run too.
      cursor: page >= 3 && chance(0.12) ? null : `demo-page-${page + 1}`,
      endpoint: 'SearchTimeline',
      rate: {},
    }
  }

  async userTweetsPage(
    userId: string,
    cursor: string | null,
    _lease: AccountLease,
    options: { includeReplies: boolean },
  ): Promise<SourcePage> {
    const page = cursorPage(cursor)
    const posts = Array.from({ length: 20 }, () => {
      const isReply = options.includeReplies && chance(0.35)
      const other = pick(AUTHORS)
      return buildPost({
        isReply,
        replyToHandle: isReply ? other.handle : null,
      })
    })
    return {
      posts,
      cursor: page >= 4 && chance(0.15) ? null : `demo-page-${page + 1}`,
      endpoint: options.includeReplies ? 'UserTweetsAndReplies' : 'UserTweets',
      rate: {},
    }
  }

  async tweetDetailPage(
    tweetId: string,
    cursor: string | null,
    _lease: AccountLease,
  ): Promise<SourcePage & { focalFound: boolean }> {
    const page = cursorPage(cursor)
    if (!cursor) {
      const focal = buildPost({ id: tweetId, isReply: false, isRetweet: false })
      const replies = Array.from({ length: randInt(4, 10) }, () => {
        const other = pick(AUTHORS)
        return buildPost({
          isReply: true,
          replyToHandle: focal.authorHandle,
          conversationId: tweetId,
        })
      })
      return {
        posts: [focal, ...replies],
        cursor: `demo-page-1`,
        endpoint: 'TweetDetail',
        rate: {},
        focalFound: true,
      }
    }
    const more = Array.from({ length: 15 }, () =>
      buildPost({ isReply: true, conversationId: tweetId }),
    )
    return {
      posts: more,
      cursor: page >= 2 && chance(0.4) ? null : `demo-page-${page + 1}`,
      endpoint: 'TweetDetail',
      rate: {},
      focalFound: false,
    }
  }

  async userInfo(username: string, _lease: AccountLease): Promise<{ user: XUser; rate: Record<string, never> }> {
    return { user: makeUser(username), rate: {} }
  }
}
