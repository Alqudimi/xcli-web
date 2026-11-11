/**
 * Endpoint discovery — reads x.com's public web bundles and extracts the
 * current (queryId, operationName) pairs. X rotates these ids periodically,
 * so the registry can be refreshed without shipping a new engine version.
 *
 * Strategies, in order:
 *   1. Legacy responsive-web bundles referenced by the homepage HTML.
 *   2. New x-web entry bundle → its chunk graph → each chunk.
 */
import { USED_OPERATIONS } from '../config/constants'
import { NetworkError } from './errors'

const HOMEPAGE = 'https://x.com'
const QUERY_ID_PATTERN = /queryId:"([^"]+)",operationName:"([^"]+)"/g
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

async function fetchText(url: string, timeoutMs = 20_000): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': UA, accept: '*/*' },
      signal: controller.signal,
    })
    if (!res.ok) throw new NetworkError(`HTTP ${res.status} أثناء جلب ${url.slice(0, 80)}`)
    return await res.text()
  } finally {
    clearTimeout(timer)
  }
}

function extractOps(js: string, into: Map<string, string>): number {
  let found = 0
  QUERY_ID_PATTERN.lastIndex = 0
  for (const match of js.matchAll(QUERY_ID_PATTERN)) {
    const [, queryId, operationName] = match
    if (!into.has(operationName)) found += 1
    into.set(operationName, queryId)
  }
  return found
}

/** Bundle URLs referenced by a piece of HTML or JS. */
function collectBundleUrls(text: string): string[] {
  const urls = new Set<string>()
  for (const match of text.matchAll(/https:\/\/abs\.twimg\.com\/[\w./-]+\.js/g)) {
    urls.add(match[0])
  }
  for (const match of text.matchAll(/(?:assets\/|^\.\/)([A-Za-z0-9_-]+\.js)/g)) {
    urls.add(`https://abs.twimg.com/x-web/x-web/assets/${match[1]}`)
  }
  return [...urls]
}

/**
 * Discover the current query ids. Returns every operation found; the caller
 * keeps only the ones the engine uses.
 */
export async function discoverQueryIds(): Promise<Record<string, string>> {
  const found = new Map<string, string>()

  const html = await fetchText(HOMEPAGE)

  // Strategy 1 — legacy responsive-web bundles (still referenced sometimes).
  const legacyBundles = collectBundleUrls(html).filter((u) => u.includes('responsive-web'))
  for (const url of legacyBundles.slice(0, 12)) {
    try {
      extractOps(await fetchText(url), found)
    } catch {
      // Skip unreachable bundles; discovery is best-effort per bundle.
    }
  }

  // Strategy 2 — new x-web client: entry bundle → chunk graph.
  if (found.size === 0) {
    const entryMatch = /https:\/\/abs\.twimg\.com\/x-web\/[\w./-]+\.js/.exec(html)
    const entryUrl = entryMatch?.[0]
    if (!entryUrl) throw new NetworkError('تعذر العثور على حزم جافاسكربت في صفحة x.com')
    const entry = await fetchText(entryUrl)
    extractOps(entry, found)

    const chunks = collectBundleUrls(entry).filter((u) => u.includes('/assets/')).slice(0, 25)
    for (const url of chunks) {
      try {
        extractOps(await fetchText(url), found)
      } catch {
        // Best-effort.
      }
    }
  }

  const result: Record<string, string> = {}
  for (const op of USED_OPERATIONS) {
    if (found.has(op)) result[op] = found.get(op) as string
  }
  if (Object.keys(result).length === 0) {
    throw new NetworkError('لم يُعثر على معرفات العمليات في حزم x.com — أدخلها يدويًا من الإعدادات')
  }
  return result
}
