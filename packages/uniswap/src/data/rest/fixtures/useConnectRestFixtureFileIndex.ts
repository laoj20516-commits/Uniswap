import { useQuery } from '@tanstack/react-query'

import {
  getConnectRestFixtureBaseUrl,
  isConnectRestExploreFixtureActive,
} from 'uniswap/src/data/rest/fixtures/connectRestFixtureEnv'
import { REACT_QUERY_GC_TIME_FOREVER_MS } from 'utilities/src/time/time'

const INDEX_NAME = '_fixture-index.json'

/**
 * Normalize TanStack cache / localStorage rehydrate payloads into basename strings.
 * Legacy: `Set` persisted as JSON becomes `{}`; some builds briefly stored non-arrays.
 */
export function coerceConnectRestFixtureFileList(raw: unknown): string[] {
  if (raw == null) {
    return []
  }
  if (Array.isArray(raw)) {
    return raw.filter((x): x is string => typeof x === 'string')
  }
  if (raw instanceof Set) {
    return [...raw].filter((x): x is string => typeof x === 'string')
  }
  if (typeof raw === 'object') {
    return Object.values(raw as Record<string, unknown>).filter(
      (x): x is string => typeof x === 'string',
    )
  }
  return []
}

/**
 * Lists JSON basenames available under the fixture base URL (generated next to snapshot files).
 * When explore fixture mode is off, returns `{ isReady: true, files: undefined }` so callers use live Connect only.
 *
 * **Why `string[]` not `Set`:** web `PersistQueryClient` rehydrates cache from JSON; `Set` serializes to `{}`
 * and breaks callers using `.has` / `.includes` unless coerced (see `coerceConnectRestFixtureFileList`).
 */
export function useConnectRestFixtureFileIndex(): {
  isReady: boolean
  files: string[] | undefined
} {
  const active = isConnectRestExploreFixtureActive()
  const base = getConnectRestFixtureBaseUrl()

  const q = useQuery({
    queryKey: ['connectRestFixtureFileIndex', base],
    queryFn: async (): Promise<string[]> => {
      const url = `${base.replace(/\/$/, '')}/${INDEX_NAME}`
      const res = await fetch(url)
      if (!res.ok) {
        return []
      }
      const j = (await res.json()) as { files?: unknown }
      const list = Array.isArray(j.files) ? j.files : []
      return list.filter((x): x is string => typeof x === 'string')
    },
    enabled: active && base.length > 0,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: REACT_QUERY_GC_TIME_FOREVER_MS,
  })

  if (!active) {
    return { isReady: true, files: undefined }
  }

  // Always coerce: persisted client may rehydrate `q.data` as non-array (e.g. legacy Set → `{}`).
  const files = q.isSuccess ? coerceConnectRestFixtureFileList(q.data) : undefined

  return {
    isReady: q.isSuccess,
    files,
  }
}
