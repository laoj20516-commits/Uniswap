import type { FetchResult } from '@apollo/client/link/core'
import type { MockedResponse } from '@apollo/client/testing'
import type { DocumentNode } from 'graphql'

/**
 * Result shape accepted by Apollo `MockedProvider` / `MockLink` (typically `{ data }` or `{ errors }`).
 */
export type ApolloMockResult<TData> = { data: TData } | { errors: readonly unknown[]; data?: TData }

/**
 * Builds a {@link MockedResponse} that matches how **`@apollo/client` `MockLink`** resolves mocks.
 *
 * ## Root cause (upstream `MockLink.request`)
 *
 * For each candidate mock, Apollo runs **`@wry/equality`** on
 * `(operation.variables, request.variables ?? {})` **first**, then **`variableMatcher`**.
 * If `request.variables` is omitted, the mock compares the real operation variables to **`{}`**,
 * which fails for almost all parameterized queries — even when a `variableMatcher` is present.
 * That is why tests see “No more mocked responses” with **Expected variables: {…}** vs **mocked … {}**.
 *
 * **Always** pass the exact `variables` object your hook/query sends (build it the same way as production),
 * or **`variables: {}`** only when the operation truly sends no variables (then `equal` matches empty).
 *
 * @see `node_modules/@apollo/client/testing/core/mocking/mockLink.js` (`MockLink.prototype.request`)
 */
export function apolloMockedResponse<TData = Record<string, unknown>>(options: {
  query: DocumentNode
  /** Must match `useQuery` / `useLazyQuery` variables (use `{}` only when the operation sends none). */
  variables: Record<string, unknown>
  result: ApolloMockResult<TData>
  maxUsageCount?: number
}): MockedResponse<TData> {
  const { query, variables, result, maxUsageCount = Number.MAX_SAFE_INTEGER } = options
  return {
    request: { query, variables },
    // MockLink expects `FetchResult<TData>`; our union matches what tests pass at runtime.
    result: result as FetchResult<TData>,
    maxUsageCount,
  }
}
