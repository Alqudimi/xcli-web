'use client'

/**
 * Posts view — the extracted-data browser: rich filters, server-side
 * pagination, JSON/CSV export of the current filter set, and a detail
 * dialog with metrics and source links.
 */
import { useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  FileText,
  Heart,
  MessageCircle,
  Repeat2,
  Search,
  Eye,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { EmptyState, PageHeader, SourceBadge } from '@/components/common'
import { usePost, usePosts, type PostFiltersState } from '@/hooks/use-engine'
import { exportUrl } from '@/lib/api'
import { formatDateTime, formatNumber, timeAgo } from '@/lib/format'
import type { PostDto } from '@/lib/types'

export function PostsView() {
  const [filters, setFilters] = useState<PostFiltersState>({})
  const [draft, setDraft] = useState('')
  const [page, setPage] = useState(1)
  const [openPostId, setOpenPostId] = useState<string | null>(null)

  const posts = usePosts(filters, page)
  const totalPages = posts.data ? Math.max(1, Math.ceil(posts.data.total / 25)) : 1

  const applySearch = () => {
    setFilters((f) => ({ ...f, q: draft.trim() || undefined }))
    setPage(1)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="المنشورات المستخرجة"
        description="كل ما جمعه المحرك — مفهرس وقابل للتصفية والتصدير"
        actions={
          <>
            <Button variant="outline" className="gap-2" asChild>
              <a href={exportUrl('json', { q: filters.q, author: filters.author, source: filters.source, from: filters.from, to: filters.to })} target="_blank" rel="noreferrer">
                <FileJson className="size-4" /> JSON
              </a>
            </Button>
            <Button variant="outline" className="gap-2" asChild>
              <a href={exportUrl('csv', { q: filters.q, author: filters.author, source: filters.source, from: filters.from, to: filters.to })} target="_blank" rel="noreferrer">
                <FileSpreadsheet className="size-4" /> CSV
              </a>
            </Button>
          </>
        }
      />

      {/* Filters */}
      <Card className="py-0">
        <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="postSearch">بحث نصي</Label>
            <div className="flex gap-2">
              <Input
                id="postSearch"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && applySearch()}
                placeholder="كلمة داخل المنشور…"
              />
              <Button variant="secondary" size="icon" onClick={applySearch} aria-label="بحث">
                <Search className="size-4" />
              </Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>الحساب</Label>
            <Input
              value={filters.author ?? ''}
              onChange={(e) => {
                setFilters((f) => ({ ...f, author: e.target.value.trim() || undefined }))
                setPage(1)
              }}
              placeholder="مثال: sara_dev"
              dir="ltr"
              className="text-left"
            />
          </div>
          <div className="space-y-1.5">
            <Label>المصدر</Label>
            <Select
              value={filters.source ?? 'all'}
              onValueChange={(v) => {
                setFilters((f) => ({ ...f, source: v === 'all' ? undefined : v }))
                setPage(1)
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">الكل</SelectItem>
                <SelectItem value="real">حقيقي</SelectItem>
                <SelectItem value="demo">تجريبي</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>الترتيب</Label>
            <Select
              value={filters.sort ?? 'newest'}
              onValueChange={(v) => {
                setFilters((f) => ({ ...f, sort: v === 'newest' ? undefined : v }))
                setPage(1)
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">الأحدث أولًا</SelectItem>
                <SelectItem value="oldest">الأقدم أولًا</SelectItem>
                <SelectItem value="likes">الأكثر إعجابًا</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      {/* Table */}
      {posts.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-xl" />
          ))}
        </div>
      ) : posts.data && posts.data.items.length > 0 ? (
        <>
          <p className="text-sm text-muted-foreground">{formatNumber(posts.data.total)} منشور مطابق</p>
          <div className="space-y-2">
            {posts.data.items.map((post) => (
              <PostRow key={post.id} post={post} onOpen={() => setOpenPostId(post.id)} />
            ))}
          </div>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Button variant="outline" size="icon" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="الصفحة السابقة">
              <ChevronRight className="size-4" />
            </Button>
            <span className="text-sm tabular-nums text-muted-foreground">
              صفحة {page.toLocaleString('ar')} من {totalPages.toLocaleString('ar')}
            </span>
            <Button variant="outline" size="icon" disabled={page >= totalPages} onClick={() => setPage(page + 1)} aria-label="الصفحة التالية">
              <ChevronLeft className="size-4" />
            </Button>
          </div>
        </>
      ) : (
        <EmptyState
          icon={<FileText />}
          title="لا منشورات مطابقة"
          description="جرّب تخفيف الفلاتر أو أنشئ وظيفة استخراج جديدة."
        />
      )}

      <PostDetailDialog postId={openPostId} onClose={() => setOpenPostId(null)} />
    </div>
  )
}

function PostRow({ post, onOpen }: { post: PostDto; onOpen: () => void }) {
  return (
    <Card className="py-0 transition-colors hover:border-primary/30">
      <button onClick={onOpen} className="w-full p-4 text-right sm:p-5">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary/25 to-primary/5 font-bold text-primary">
            {post.authorName.slice(0, 1)}
          </div>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
              {post.authorName}
              {post.authorVerified && (
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">موثّق</Badge>
              )}
            </p>
            <p className="truncate text-xs text-muted-foreground" dir="ltr">
              @{post.authorHandle}
            </p>
          </div>
          <div className="mr-auto flex items-center gap-2">
            <SourceBadge source={post.source} />
            <span className="hidden text-xs text-muted-foreground sm:inline">{timeAgo(post.postedAt)}</span>
          </div>
        </div>

        <p className="mt-3 line-clamp-2 whitespace-pre-wrap text-sm leading-relaxed">{post.text}</p>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1"><Heart className="size-3.5" aria-hidden /> {formatNumber(post.likeCount)}</span>
          <span className="flex items-center gap-1"><Repeat2 className="size-3.5" aria-hidden /> {formatNumber(post.retweetCount)}</span>
          <span className="flex items-center gap-1"><MessageCircle className="size-3.5" aria-hidden /> {formatNumber(post.replyCount)}</span>
          {post.viewCount !== null && (
            <span className="flex items-center gap-1"><Eye className="size-3.5" aria-hidden /> {formatNumber(post.viewCount)}</span>
          )}
          {post.isReply && <Badge variant="outline" className="px-1.5 py-0 text-[10px]">رد</Badge>}
          {post.isRetweet && <Badge variant="outline" className="px-1.5 py-0 text-[10px]">إعادة نشر</Badge>}
          {post.isQuote && <Badge variant="outline" className="px-1.5 py-0 text-[10px]">اقتباس</Badge>}
        </div>
      </button>
    </Card>
  )
}

function PostDetailDialog({ postId, onClose }: { postId: string | null; onClose: () => void }) {
  const detail = usePost(postId)
  const post = detail.data?.post

  return (
    <Dialog open={Boolean(postId)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto scroll-slim sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>تفاصيل المنشور</DialogTitle>
          <DialogDescription>البيانات الكاملة كما استخرجها المحرك</DialogDescription>
        </DialogHeader>

        {!post ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-20 rounded-lg" />
            ))}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="flex size-12 items-center justify-center rounded-full bg-gradient-to-br from-primary/30 to-primary/5 text-lg font-bold text-primary">
                {post.authorName.slice(0, 1)}
              </div>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 font-bold">
                  {post.authorName}
                  {post.authorVerified && <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">موثّق</Badge>}
                </p>
                <p className="text-sm text-muted-foreground" dir="ltr">@{post.authorHandle} · {formatNumber(post.authorFollowers)} متابع</p>
              </div>
              <div className="mr-auto">
                <SourceBadge source={post.source} />
              </div>
            </div>

            <p className="whitespace-pre-wrap rounded-xl bg-muted/50 p-4 text-[15px] leading-loose">{post.text}</p>

            {post.isReply && post.replyToHandle && (
              <p className="text-sm text-muted-foreground">
                رد على <span dir="ltr" className="font-medium text-foreground">@{post.replyToHandle}</span>
              </p>
            )}

            {post.quotedText && (
              <blockquote className="rounded-xl border-r-4 border-primary/50 bg-muted/40 p-3 text-sm leading-relaxed">
                <p className="mb-1 text-xs font-bold text-muted-foreground" dir="ltr">
                  @{post.quotedAuthor} — اقتباس
                </p>
                {post.quotedText}
              </blockquote>
            )}

            {post.mediaUrls.length > 0 && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {post.mediaUrls.slice(0, 6).map((url) => (
                  <img
                    key={url}
                    src={url}
                    alt={`وسائط المنشور ${post.id}`}
                    className="aspect-video w-full rounded-lg border object-cover"
                    loading="lazy"
                  />
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Metric icon={<Heart />} label="إعجاب" value={post.likeCount} />
              <Metric icon={<Repeat2 />} label="إعادة نشر" value={post.retweetCount} />
              <Metric icon={<MessageCircle />} label="رد" value={post.replyCount} />
              <Metric icon={<Eye />} label="مشاهدة" value={post.viewCount ?? 0} />
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border p-4 text-sm">
              <div>
                <dt className="text-muted-foreground">المعرّف</dt>
                <dd className="font-mono text-xs" dir="ltr">{post.id}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">تاريخ النشر</dt>
                <dd>{formatDateTime(post.postedAt)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">اللغة</dt>
                <dd>{post.lang ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">عدد الوسائط</dt>
                <dd>{formatNumber(post.mediaUrls.length)}</dd>
              </div>
            </dl>

            <div className="flex flex-wrap gap-2">
              <Button className="gap-2" asChild>
                <a href={post.url} target="_blank" rel="noreferrer noopener">
                  <ExternalLink className="size-4" /> فتح المنشور على X
                </a>
              </Button>
              <Button
                variant="outline"
                className="gap-2"
                onClick={() => {
                  const data = JSON.stringify(post, null, 2)
                  const blob = new Blob([data], { type: 'application/json' })
                  const link = document.createElement('a')
                  link.href = URL.createObjectURL(blob)
                  link.download = `post-${post.id}.json`
                  link.click()
                  URL.revokeObjectURL(link.href)
                }}
              >
                <Download className="size-4" /> تنزيل JSON
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="rounded-lg bg-muted/60 p-3 text-center">
      <div className="mx-auto mb-1 flex w-fit text-primary [&>svg]:size-4">{icon}</div>
      <p className="font-bold tabular-nums">{formatNumber(value)}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  )
}
