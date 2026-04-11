import { QueryClient } from '@tanstack/react-query'

/**
 * Single QueryClient for `test-utils/render` so we can cancel timers / queries between tests
 * (default `gcTime` would keep garbage-collection timeouts open and hold Jest workers).
 */
export const webTestQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      gcTime: 0,
    },
    mutations: {
      retry: false,
    },
  },
})

export async function resetWebTestQueryClient(): Promise<void> {
  // cancelQueries：结束进行中的 fetch，避免 gc/重试定时器挂在 Jest worker 上。
  await webTestQueryClient.cancelQueries(undefined, { silent: true })
  webTestQueryClient.clear()
}
