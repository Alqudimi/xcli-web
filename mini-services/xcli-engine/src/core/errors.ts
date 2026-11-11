/**
 * Engine error hierarchy. Every failure path throws one of these so the
 * job processor can decide precisely: retry, rotate account, cool down,
 * or fail the job — without sniffing error strings.
 */

/** Base class for all engine errors. */
export class EngineError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EngineError'
  }
}

/** Input failed validation or is semantically wrong — never retried. */
export class ValidationError extends EngineError {
  constructor(message: string) {
    super(message)
    this.name = 'ValidationError'
  }
}

/** No account in the pool is currently eligible for the endpoint. */
export class NoAccountAvailableError extends EngineError {
  /** Nearest moment an account might become eligible again. */
  readonly retryAt: Date | null

  constructor(message: string, retryAt: Date | null = null) {
    super(message)
    this.name = 'NoAccountAvailableError'
    this.retryAt = retryAt
  }
}

/** X answered 429 — the account must cool down until resetAt. */
export class RateLimitError extends EngineError {
  readonly resetAt: Date

  constructor(resetAt: Date) {
    super(`تم بلوغ حد الطلبات — التبريد حتى ${resetAt.toISOString()}`)
    this.name = 'RateLimitError'
    this.resetAt = resetAt
  }
}

/** Cookies rejected — account is invalid, banned or locked. */
export class AuthError extends EngineError {
  readonly kind: 'invalid' | 'banned' | 'locked'

  constructor(kind: 'invalid' | 'banned' | 'locked', message: string) {
    super(message)
    this.name = 'AuthError'
    this.kind = kind
  }
}

/** X served a block page (Cloudflare / HTML) instead of JSON. */
export class BlockedError extends EngineError {
  constructor(message: string) {
    super(message)
    this.name = 'BlockedError'
  }
}

/** The GraphQL payload did not match the expected shape. */
export class ParseError extends EngineError {
  constructor(message: string) {
    super(message)
    this.name = 'ParseError'
  }
}

/** Transport-level failure — safe to retry with backoff. */
export class NetworkError extends EngineError {
  constructor(message: string) {
    super(message)
    this.name = 'NetworkError'
  }
}
