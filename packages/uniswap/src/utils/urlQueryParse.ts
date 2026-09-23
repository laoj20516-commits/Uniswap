import { parse } from 'qs'
import type { QueryObject } from 'uniswap/src/types/urlQuery'

/**
 * Extracts the query substring from a URL hash (e.g. `#/swap?a=1` → `?a=1`).
 * Returns an empty string when the hash has no `?` segment.
 */
export function queryFromHash(hash: string): string {
  const questionIndex = hash.indexOf('?')
  return questionIndex >= 0 ? hash.slice(questionIndex) : ''
}

/** Parse URL search/hash query using the same options as {@link UrlContext}. */
export function parseUrlQueryString(query: string): QueryObject {
  if (!query || query.length <= 1) {
    return {}
  }

  return parse(query, { parseArrays: false, ignoreQueryPrefix: true }) as QueryObject
}
