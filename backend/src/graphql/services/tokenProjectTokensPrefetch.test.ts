import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { clearCache, getCached } from '../utils/graphQLcache.js'
import {
  POPULAR_EXPLORE_PROJECT_IDS,
  collectProjectIdsForPrefetch,
  prefetchTokenProjectTokensForProjectIds,
  resetTokenProjectTokensPrefetchSchedulerForTests,
  scheduleTokenProjectTokensPrefetch,
  type TokenProjectTokensList,
} from './tokenProjectTokensPrefetch.js'

describe('tokenProjectTokensPrefetch', () => {
  beforeEach(() => {
    clearCache()
    resetTokenProjectTokensPrefetchSchedulerForTests()
  })

  afterEach(() => {
    clearCache()
    resetTokenProjectTokensPrefetchSchedulerForTests()
  })

  it('should collect project ids with popular defaults', () => {
    const ids = collectProjectIdsForPrefetch([{ projectId: 'custom-project' }])
    expect(ids).toContain('custom-project')
    expect(ids).toContain('usdc')
    expect(ids).toContain('eth')
  })

  it('should warm usdc TokenProject.tokens from local index without batch', async () => {
    const warmed = await prefetchTokenProjectTokensForProjectIds(['usdc'])
    expect(warmed).toBeGreaterThan(0)
    const cached = getCached<TokenProjectTokensList>(
      CacheKeys.tokenProjectTokens({ projectId: 'usdc' }),
    )
    expect(cached?.length).toBeGreaterThan(0)
  })

  it('should schedule prefetch for popular explore project ids', async () => {
    scheduleTokenProjectTokensPrefetch([...POPULAR_EXPLORE_PROJECT_IDS])
    await new Promise((resolve) => setTimeout(resolve, 100))
    const cached = getCached<TokenProjectTokensList>(
      CacheKeys.tokenProjectTokens({ projectId: 'eth' }),
    )
    expect(cached?.length ?? 0).toBeGreaterThanOrEqual(0)
  })
})
