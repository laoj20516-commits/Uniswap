import { useQuery } from '@tanstack/react-query'

import { getConnectRestFixtureBaseUrl, isConnectRestExploreFixtureActive } from 'uniswap/src/data/rest/fixtures/connectRestFixtureEnv'

const INDEX_NAME = '_fixture-index.json'

/**
 * Lists JSON basenames available under the fixture base URL (generated next to snapshot files).
 * When explore fixture mode is off, returns `{ isReady: true, files: undefined }` so callers use live Connect only.
 */
export function useConnectRestFixtureFileIndex(): {
  isReady: boolean
  files: Set<string> | undefined
} {
  const active = isConnectRestExploreFixtureActive()
  const base = getConnectRestFixtureBaseUrl()

  const q = useQuery({
    queryKey: ['connectRestFixtureFileIndex', base],
    queryFn: async (): Promise<Set<string>> => {
      const url = `${base.replace(/\/$/, '')}/${INDEX_NAME}`
      const res = await fetch(url)
      if (!res.ok) {
        return new Set()
      }
      const j = (await res.json()) as { files?: unknown }
      const list = Array.isArray(j.files) ? j.files : []
      return new Set(list.filter((x): x is string => typeof x === 'string'))
    },
    enabled: active && base.length > 0,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  })

  if (!active) {
    return { isReady: true, files: undefined }
  }

  return {
    isReady: q.isSuccess,
    files: q.data,
  }
}
