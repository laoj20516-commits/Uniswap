import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import type { ExecutionArgs, ExecutionResult } from 'graphql'

/**
 * Same call shape as production {@link warmupPlaywrightSearchGraphQLOnStartup}:
 * `execute({ schema, document, … })` → awaited `ExecutionResult`.
 * Typed with `jest.fn<…>` (repo convention) so mockRejectedValueOnce / mockResolvedValueOnce
 * stay on `Promise<ExecutionResult>` — not `MockedFunction<typeof execute>` / PromiseOrValue.
 */
const mockExecute = jest.fn<(args: ExecutionArgs) => Promise<ExecutionResult>>(async () => ({
  data: { searchTokens: [{ symbol: 'UNI' }] },
}))

jest.mock('../graphql/services/localDataService.js', () => ({
  warmupLocalTokensCacheOnStartup: jest.fn(() => ({ tokenCount: 1, durationMs: 0 })),
}))

jest.mock('../graphql/utils/cacheWarmup.js', () => ({
  warmupCriticalQuotePriceCaches: jest.fn(async () => undefined),
  warmupConvertCache: jest.fn(async () => undefined),
  warmupTokenMarketCache: jest.fn(async () => undefined),
  warmupEmptyTokenProjectsQueryCache: jest.fn(async () => undefined),
  warmupTokenProjectsQueryCache: jest.fn(async () => undefined),
  warmupTokensQueryCache: jest.fn(async () => undefined),
}))

jest.mock('./tokenInfoFromRpcLoader.js', () => ({
  warmupTokenInfoFromRpcFile: jest.fn(() => ({ tokenCount: 2 })),
}))

jest.mock('../graphql/server.js', () => ({
  getGraphQLSchema: jest.fn(),
  buildInternalGraphQLContext: jest.fn(async () => ({})),
}))

jest.mock('../graphql/queries/playwrightSearchWarmupQueries.js', () => ({
  PLAYWRIGHT_SEARCH_TOKENS_WEB_DOCUMENT: {},
  PLAYWRIGHT_TOKEN_PROJECTS_DOCUMENT: {},
  PLAYWRIGHT_TOKEN_DOCUMENT: {},
}))

jest.mock('graphql', () => {
  const actual = jest.requireActual<typeof import('graphql')>('graphql')
  return {
    ...actual,
    execute: mockExecute,
  }
})

describe('playwrightSearchWarmupOnStartup', () => {
  beforeEach(() => {
    jest.resetModules()
    delete process.env.PLAYWRIGHT_E2E
    delete process.env.IS_E2E_TEST
    mockExecute.mockReset()
    mockExecute.mockImplementation(async (args) => {
      if (args.operationName === 'TokenProjects') {
        return { data: { tokenProjects: [{ id: 'eth' }] } }
      }
      if (args.operationName === 'Token') {
        return { data: { token: { symbol: 'ETH' } } }
      }
      return { data: { searchTokens: [{ symbol: 'UNI' }] } }
    })
  })

  it('should no-op outside Playwright E2E', async () => {
    const { warmupPlaywrightSearchGraphQLOnStartup } = await import('./playwrightSearchWarmupOnStartup.js')
    const { warmupLocalTokensCacheOnStartup } = await import('../graphql/services/localDataService.js')
    await warmupPlaywrightSearchGraphQLOnStartup()
    expect(warmupLocalTokensCacheOnStartup).not.toHaveBeenCalled()
    expect(mockExecute).not.toHaveBeenCalled()
  })

  it('should warm TokenProjects, Token, convert, market caches, and SearchTokensWeb when PLAYWRIGHT_E2E=1', async () => {
    process.env.PLAYWRIGHT_E2E = '1'
    const { warmupPlaywrightSearchGraphQLOnStartup } = await import('./playwrightSearchWarmupOnStartup.js')
    const { warmupLocalTokensCacheOnStartup } = await import('../graphql/services/localDataService.js')
    const {
      warmupCriticalQuotePriceCaches,
      warmupConvertCache,
      warmupTokenMarketCache,
      warmupEmptyTokenProjectsQueryCache,
      warmupTokenProjectsQueryCache,
    } = await import('../graphql/utils/cacheWarmup.js')
    const { warmupTokenInfoFromRpcFile } = await import('./tokenInfoFromRpcLoader.js')

    await warmupPlaywrightSearchGraphQLOnStartup()

    expect(warmupTokenInfoFromRpcFile).toHaveBeenCalledTimes(1)
    expect(warmupLocalTokensCacheOnStartup).toHaveBeenCalledTimes(1)
    expect(warmupCriticalQuotePriceCaches).toHaveBeenCalledTimes(1)
    expect(warmupConvertCache).toHaveBeenCalledTimes(1)
    expect(warmupTokenMarketCache).toHaveBeenCalledTimes(1)
    expect(warmupEmptyTokenProjectsQueryCache).toHaveBeenCalledTimes(1)
    expect(warmupTokenProjectsQueryCache).toHaveBeenCalledTimes(1)

    const operationNames = mockExecute.mock.calls.map((call) => call[0]?.operationName)
    expect(operationNames).toEqual(
      expect.arrayContaining(['TokenProjects', 'Token', 'SearchTokensWeb']),
    )
    expect(operationNames.filter((n) => n === 'SearchTokensWeb')).toHaveLength(2)
    expect(operationNames.filter((n) => n === 'Token').length).toBeGreaterThanOrEqual(1)
    expect(operationNames.filter((n) => n === 'TokenProjects')).toHaveLength(1)
  })

  it('should soft-fail a failed query and still run remaining SearchTokensWeb queries', async () => {
    process.env.PLAYWRIGHT_E2E = '1'
    mockExecute.mockImplementation(async (args) => {
      if (args.operationName === 'TokenProjects') {
        return { data: { tokenProjects: [] } }
      }
      if (args.operationName === 'Token') {
        return { data: { token: null } }
      }
      if (args.operationName === 'SearchTokensWeb' && (args.variableValues as { searchQuery?: string })?.searchQuery === 'uni') {
        throw new Error('SearchTokensWeb(query=uni) warmup timed out after 25000ms')
      }
      return { data: { searchTokens: [{ symbol: 'ETH' }] } }
    })

    const { warmupPlaywrightSearchGraphQLOnStartup } = await import('./playwrightSearchWarmupOnStartup.js')

    await expect(warmupPlaywrightSearchGraphQLOnStartup()).resolves.toBeUndefined()
    const searchCalls = mockExecute.mock.calls.filter((c) => c[0]?.operationName === 'SearchTokensWeb')
    expect(searchCalls).toHaveLength(2)
  })
})
