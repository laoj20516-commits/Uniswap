/**
 * Typed doubles for `useUrlContext` (`uniswap/src/contexts/UrlContext`).
 *
 * @module test-utils/urlContextTestDoubles
 */
import type { QueryObject } from 'types/query'
import type { useUrlContext } from 'uniswap/src/contexts/UrlContext'

export type MockUrlContext = ReturnType<typeof useUrlContext>

export function createMockUrlContext(options: {
  parsedQueryString?: QueryObject
  pathname?: string
} = {}): MockUrlContext {
  const { parsedQueryString = {}, pathname = '' } = options

  return {
    useParsedQueryString: (): ReturnType<MockUrlContext['useParsedQueryString']> =>
      parsedQueryString as ReturnType<MockUrlContext['useParsedQueryString']>,
    usePathname: () => pathname,
  }
}
