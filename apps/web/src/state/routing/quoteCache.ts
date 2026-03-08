import { QuoteState } from 'state/routing/types'
import type { GetQuoteArgs } from 'state/routing/types'

const STORAGE_KEY_PREFIX = 'uniswap-quote-cache-'
const TTL_MS = 15_000 // 15s 短 TTL，仅用于刷新后短时占位

// Public type for cache API (getCachedQuote / setCachedQuote)
// eslint-disable-next-line import/no-unused-modules -- exported for consumers of quote cache
export interface CachedQuote {
  state: QuoteState
  timestamp: number
}

function getStorageKey(cacheKey: string): string {
  return `${STORAGE_KEY_PREFIX}${cacheKey}`
}

/** 稳定序列化 GetQuoteArgs 作为 cache key（按 key 排序） */
export function getQuoteCacheKey(args: GetQuoteArgs): string {
  const obj = args as unknown as Record<string, unknown>
  const keys = Object.keys(obj).sort()
  const canonical = keys.map((k) => `${k}:${JSON.stringify(obj[k])}`).join('|')
  return canonical
}

function isExpired(timestamp: number): boolean {
  return Date.now() - timestamp > TTL_MS
}

export function getCachedQuote(cacheKey: string): CachedQuote | null {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(getStorageKey(cacheKey)) : null
    if (!raw) {
      return null
    }
    const parsed = JSON.parse(raw) as CachedQuote
    if (!parsed?.timestamp || isExpired(parsed.timestamp)) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export function setCachedQuote(cacheKey: string, value: CachedQuote): void {
  try {
    if (typeof localStorage === 'undefined') {
      return
    }
    localStorage.setItem(getStorageKey(cacheKey), JSON.stringify(value))
  } catch {
    // ignore
  }
}
