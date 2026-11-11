/**
 * Low-level X GraphQL HTTP client. One place that knows how to:
 *  - authenticate with account cookies (auth_token + ct0 csrf)
 *  - pin a browser fingerprint per account
 *  - generate the x-client-transaction-id anti-bot header
 *  - classify every failure mode into the engine's error hierarchy
 */
import { ClientTransaction, fetchXDocument } from 'x-client-transaction-id'
import {
  X_BEARER_TOKEN,
  X_GQL_BASE,
} from '../config/constants'
import { settings } from '../config/settings'
import { AuthError, BlockedError, NetworkError, ParseError, RateLimitError } from './errors'
import { extractApiErrors } from './parser'
import type { AccountLease } from './types'

export interface GqlRequest {
  operation: string
  variables: Record<string, unknown>
  features?: Record<string, boolean>
  fieldToggles?: Record<string, boolean>
}

export interface RateHeaders {
  limit?: number
  remaining?: number
  resetEpochSec?: number
}

export interface GqlResponse {
  json: unknown
  rate: RateHeaders
}

// ─────────────────── Transaction-ID provider (shared) ───────────────────

class TransactionIdProvider {
  private client: ClientTransaction | null = null
  private refreshing: Promise<void> | null = null

  async get(): Promise<ClientTransaction | null> {
    if (this.client) return this.client
    if (!this.refreshing) this.refreshing = this.refresh()
    await this.refreshing
    return this.client
  }

  /** Drop the cached generator (used when X starts answering 404). */
  invalidate(): void {
    this.client = null
  }

  private async refresh(): Promise<void> {
    try {
      const doc = await fetchXDocument()
      this.client = await ClientTransaction.create(doc)
    } catch {
      // Requests still work without the header on many operations.
      this.client = null
    } finally {
      this.refreshing = null
    }
  }
}

export const transactionIds = new TransactionIdProvider()

// ───────────────────────────── HTTP plumbing ─────────────────────────────

function readRateHeaders(headers: Headers): RateHeaders {
  const limit = headers.get('x-rate-limit-limit')
  const remaining = headers.get('x-rate-limit-remaining')
  const reset = headers.get('x-rate-limit-reset')
  return {
    limit: limit ? Number(limit) : undefined,
    remaining: remaining ? Number(remaining) : undefined,
    resetEpochSec: reset ? Number(reset) : undefined,
  }
}

function buildUrl(request: GqlRequest, queryId: string): string {
  const params = new URLSearchParams()
  params.set('variables', JSON.stringify(request.variables))
  params.set('features', JSON.stringify(request.features ?? {}))
  if (request.fieldToggles) params.set('fieldToggles', JSON.stringify(request.fieldToggles))
  return `${X_GQL_BASE}/${queryId}/${request.operation}?${params.toString()}`
}

function buildHeaders(lease: AccountLease, transactionId: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    authorization: `Bearer ${X_BEARER_TOKEN}`,
    'user-agent': lease.userAgent,
    accept: '*/*',
    'accept-language': 'en-US,en;q=0.9',
    'x-twitter-auth-type': 'OAuth2Session',
    'x-twitter-active-user': 'yes',
    'x-twitter-client-language': 'en',
    'x-client-transaction-id': transactionId ?? '',
  }
  if (lease.ct0) {
    headers['x-csrf-token'] = lease.ct0
    headers.cookie = `auth_token=${lease.authToken}; ct0=${lease.ct0}`
  } else {
    headers.cookie = `auth_token=${lease.authToken}`
  }
  return headers
}

async function fetchWithTimeout(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { headers, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Execute one GraphQL request with the account's identity.
 * Retries once with a fresh transaction id when X answers 404.
 */
export async function gqlRequest(lease: AccountLease, request: GqlRequest): Promise<GqlResponse> {
  const current = await settings.get()
  const queryId = current.endpoints[request.operation]
  if (!queryId) {
    throw new ParseError(`لم يُضبط معرف الاستعلام للعملية ${request.operation} — حدّثه من الإعدادات`)
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const url = buildUrl(request, queryId)
    const generator = await transactionIds.get()
    const transactionId = generator
      ? await generator.generateTransactionId('GET', `/i/api/graphql/${queryId}/${request.operation}`)
      : null
    const headers = buildHeaders(lease, transactionId)

    let response: Response
    try {
      response = await fetchWithTimeout(url, headers, current.safety.requestTimeoutMs)
    } catch (err) {
      throw new NetworkError(`فشل الاتصال بالشبكة: ${(err as Error).message}`)
    }

    const rate = readRateHeaders(response.headers)
    const contentType = response.headers.get('content-type') ?? ''

    // X serves HTML block pages (Cloudflare) instead of JSON.
    if (contentType.includes('text/html')) {
      throw new BlockedError(`حجب على مستوى الشبكة (HTTP ${response.status}) — الحماية السحابية لـ X`)
    }

    if (response.status === 404 && attempt < 2) {
      // Known quirk: stale transaction ids manifest as 404 — refresh and retry.
      transactionIds.invalidate()
      continue
    }

    if (response.status === 429) {
      const resetMs = (rate.resetEpochSec ?? Math.floor(Date.now() / 1000) + 900) * 1000
      throw new RateLimitError(new Date(resetMs))
    }

    if (response.status === 401) {
      throw new AuthError('invalid', 'انتهت صلاحية الجلسة (401) — الكوكيز غير صالحة')
    }

    if (response.status === 403) {
      throw new AuthError('banned', 'رفض الوصول (403) — الحساب محظور أو مقيّد')
    }

    let body: unknown
    try {
      body = await response.json()
    } catch {
      throw new ParseError(`استجابة غير قابلة للتحليل (HTTP ${response.status})`)
    }

    const apiErrors = extractApiErrors(body)
    if (apiErrors.length > 0) {
      const joined = apiErrors.join('؛ ')
      if (joined.includes('Could not authenticate you')) {
        throw new AuthError('invalid', `رفض المصادقة: ${joined}`)
      }
      if (response.status >= 400) {
        throw new ParseError(`خطأ من واجهة X: ${joined}`)
      }
    }

    if (!response.ok) {
      throw new NetworkError(`خطأ HTTP ${response.status} من X`)
    }

    return { json: body, rate }
  }
  throw new NetworkError('تعذر إتمام الطلب بعد عدة محاولات (404 متكرر)')
}
