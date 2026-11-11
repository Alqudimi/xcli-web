/**
 * Engine settings — a single zod-validated JSON document persisted in the
 * AppSetting table. The in-memory copy is refreshed on every write so all
 * subsystems read live values without a restart.
 */
import { z } from 'zod'
import { db } from '../data/db'
import { DEFAULT_QUERY_IDS } from './constants'

// ───────────────────────────── Schema ─────────────────────────────

export const safetySchema = z.object({
  /** safe | balanced | fast | custom — presets fill the numeric fields. */
  preset: z.enum(['safe', 'balanced', 'fast', 'custom']),
  /** Random delay between consecutive requests per account (ms). */
  minDelayMs: z.number().int().min(250).max(120_000),
  maxDelayMs: z.number().int().min(500).max(300_000),
  /** Every N requests an account takes a longer "human rest". */
  restEveryNRequests: z.number().int().min(3).max(500),
  restMinMs: z.number().int().min(1_000).max(600_000),
  restMaxMs: z.number().int().min(2_000).max(1_800_000),
  /** Percentage of each rate-limit window kept as an unused reserve. */
  rateLimitReservePct: z.number().int().min(0).max(90),
  dailyQuotaPerAccount: z.number().int().min(1).max(100_000),
  hourlyQuotaPerAccount: z.number().int().min(1).max(10_000),
  globalDailyQuota: z.number().int().min(1).max(1_000_000),
  /** Consecutive failures before the circuit breaker opens. */
  maxConsecutiveFailures: z.number().int().min(1).max(20),
  /** Extra buffer added on top of X's own rate-limit reset time (sec). */
  cooldownAfterLimitSec: z.number().int().min(0).max(3_600),
  requestTimeoutMs: z.number().int().min(2_000).max(120_000),
})

export const queueSchema = z.object({
  /** Jobs processed in parallel (1 is the safest default). */
  concurrency: z.number().int().min(1).max(3),
  maxRetries: z.number().int().min(0).max(10),
  retryBackoffMs: z.number().int().min(500).max(120_000),
})

export const settingsSchema = z.object({
  /** auto → real when an active real account exists, otherwise demo. */
  mode: z.enum(['auto', 'real', 'demo']),
  safety: safetySchema,
  queue: queueSchema,
  endpoints: z.record(z.string(), z.string()),
  demo: z.object({
    /** Divides simulated pacing delays so demo jobs finish faster. */
    speedFactor: z.number().int().min(1).max(20),
  }),
})

export type EngineSettings = z.infer<typeof settingsSchema>
export type SafetySettings = z.infer<typeof safetySchema>

// ─────────────────────────── Presets ─────────────────────────────

export const SAFETY_PRESETS = {
  safe: {
    label: 'حذر',
    description: 'أبطأ وتيرة وأعلى هامش أمان — مثالي للحسابات القيّمة',
    values: {
      preset: 'safe' as const,
      minDelayMs: 8_000,
      maxDelayMs: 20_000,
      restEveryNRequests: 15,
      restMinMs: 60_000,
      restMaxMs: 180_000,
      rateLimitReservePct: 40,
      dailyQuotaPerAccount: 150,
      hourlyQuotaPerAccount: 20,
      globalDailyQuota: 600,
      maxConsecutiveFailures: 2,
      cooldownAfterLimitSec: 120,
      requestTimeoutMs: 20_000,
    },
  },
  balanced: {
    label: 'متوازن',
    description: 'توازن ممتاز بين السرعة والأمان — الخيار الموصى به',
    values: {
      preset: 'balanced' as const,
      minDelayMs: 4_000,
      maxDelayMs: 9_000,
      restEveryNRequests: 25,
      restMinMs: 30_000,
      restMaxMs: 90_000,
      rateLimitReservePct: 20,
      dailyQuotaPerAccount: 400,
      hourlyQuotaPerAccount: 40,
      globalDailyQuota: 2_000,
      maxConsecutiveFailures: 3,
      cooldownAfterLimitSec: 60,
      requestTimeoutMs: 15_000,
    },
  },
  fast: {
    label: 'سريع',
    description: 'وتيرة عالية مع هامش أمان ضيق — خطر أعلى على الحسابات',
    values: {
      preset: 'fast' as const,
      minDelayMs: 1_500,
      maxDelayMs: 4_000,
      restEveryNRequests: 50,
      restMinMs: 15_000,
      restMaxMs: 45_000,
      rateLimitReservePct: 10,
      dailyQuotaPerAccount: 900,
      hourlyQuotaPerAccount: 90,
      globalDailyQuota: 4_500,
      maxConsecutiveFailures: 4,
      cooldownAfterLimitSec: 30,
      requestTimeoutMs: 12_000,
    },
  },
} as const

export type PresetName = keyof typeof SAFETY_PRESETS

const DEFAULT_SETTINGS: EngineSettings = {
  mode: 'auto',
  safety: { ...SAFETY_PRESETS.balanced.values },
  queue: { concurrency: 1, maxRetries: 3, retryBackoffMs: 5_000 },
  endpoints: { ...DEFAULT_QUERY_IDS },
  demo: { speedFactor: 3 },
}

// ─────────────────────────── Service ─────────────────────────────

const SETTINGS_KEY = 'engine'

class SettingsService {
  private cache: EngineSettings = DEFAULT_SETTINGS
  private loaded = false

  /** Current settings (loads once, then serves from memory). */
  async get(): Promise<EngineSettings> {
    if (!this.loaded) await this.reload()
    return this.cache
  }

  /** Validate, persist and refresh the cached settings. */
  async update(patch: unknown): Promise<EngineSettings> {
    const parsed = settingsSchema.parse(patch)
    await db.appSetting.upsert({
      where: { key: SETTINGS_KEY },
      create: { key: SETTINGS_KEY, valueJson: JSON.stringify(parsed) },
      update: { valueJson: JSON.stringify(parsed) },
    })
    this.cache = parsed
    return parsed
  }

  /** Apply one of the named safety presets. */
  async applyPreset(preset: PresetName): Promise<EngineSettings> {
    const current = await this.get()
    return this.update({
      ...current,
      safety: { ...SAFETY_PRESETS[preset].values },
    })
  }

  /** Reset everything back to factory defaults. */
  async reset(): Promise<EngineSettings> {
    this.cache = structuredClone(DEFAULT_SETTINGS)
    await db.appSetting.upsert({
      where: { key: SETTINGS_KEY },
      create: { key: SETTINGS_KEY, valueJson: JSON.stringify(this.cache) },
      update: { valueJson: JSON.stringify(this.cache) },
    })
    return this.cache
  }

  /** Re-read the persisted document (falls back to defaults when absent). */
  async reload(): Promise<void> {
    const row = await db.appSetting.findUnique({ where: { key: SETTINGS_KEY } })
    if (!row) {
      this.cache = structuredClone(DEFAULT_SETTINGS)
      this.loaded = true
      return
    }
    const parsed = settingsSchema.safeParse(JSON.parse(row.valueJson))
    // Merge with defaults so newly-introduced fields never break old stores.
    this.cache = parsed.success
      ? { ...DEFAULT_SETTINGS, ...parsed.data, endpoints: { ...DEFAULT_SETTINGS.endpoints, ...parsed.data.endpoints } }
      : structuredClone(DEFAULT_SETTINGS)
    this.loaded = true
  }
}

export const settings = new SettingsService()
