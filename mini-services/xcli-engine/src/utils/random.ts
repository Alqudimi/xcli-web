/** Random helpers used by the pacing engine and demo generator. */

/** Uniform random integer in [min, max] (inclusive). */
export function randInt(min: number, max: number): number {
  if (max < min) [min, max] = [max, min]
  return Math.floor(Math.random() * (max - min + 1)) + min
}

/** Uniform random float in [min, max). */
export function randFloat(min: number, max: number): number {
  return Math.random() * (max - min) + min
}

/** Random element of a non-empty array. */
export function pick<T>(items: readonly T[]): T {
  if (items.length === 0) throw new Error('pick() called with an empty list')
  return items[randInt(0, items.length - 1)]
}

/** Weighted random pick — weight fn must return a non-negative number. */
export function pickWeighted<T>(items: readonly T[], weight: (item: T) => number): T {
  if (items.length === 0) throw new Error('pickWeighted() called with an empty list')
  const weights = items.map(weight)
  const total = weights.reduce((sum, w) => sum + Math.max(0, w), 0)
  if (total <= 0) return pick(items)
  let roll = Math.random() * total
  for (let i = 0; i < items.length; i++) {
    roll -= Math.max(0, weights[i])
    if (roll <= 0) return items[i]
  }
  return items[items.length - 1]
}

/** Random big-ish id that looks like a tweet id. */
export function randomTweetId(): string {
  return String(Math.floor(randFloat(1.2e18, 1.9e18)))
}

/** Random alphanumeric id. */
export function randomId(length = 12): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
  let out = ''
  for (let i = 0; i < length; i++) out += chars[randInt(0, chars.length - 1)]
  return out
}

/** Human-ish non-deterministic jitter around a base value (±25%). */
export function jitter(baseMs: number): number {
  return Math.round(baseMs * randFloat(0.75, 1.25))
}

/** True with the given probability (0..1). */
export function chance(probability: number): boolean {
  return Math.random() < probability
}
