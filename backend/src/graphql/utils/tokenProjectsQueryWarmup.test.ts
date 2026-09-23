/**
 * tokenProjectsQueryWarmup — request cache + nested field cache skip (production paths, no mocks).
 */
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import { Chain } from '../../types/chain.js'
import { GraphQLTypename } from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { GraphQLContext } from '../server.js'
import { CacheKeys } from './CacheKeyBuilder.js'
import { getTTLByKeySync } from './CacheTTL.js'
import { clearCache, getCached, setCached } from './graphQLcache.js'
import {
  populateTokenProjectTokensRequestCache,
  warmupTokenProjectsNestedTokenFields,
} from './tokenProjectsQueryWarmup.js'

type TokenProjectsResult = Array<ResolversParentTypes['TokenProject'] | null>
type TokenProjectTokensList = ResolversParentTypes['TokenProject']['tokens']

function minimalContext(): GraphQLContext {
  return {
    requestId: 'test-req',
    cacheDataSource: { getCached: () => null, setCached: () => {} },
  } as unknown as GraphQLContext
}

describe('tokenProjectsQueryWarmup', () => {
  beforeEach(() => {
    clearCache()
  })

  afterEach(() => {
    clearCache()
  })

  it('should attach project index tokens to parent and request-scoped cache', () => {
    const context = minimalContext()
    const projects: TokenProjectsResult = [
      {
        id: 'usdc',
        name: 'USDC',
        tokens: [],
        __typename: GraphQLTypename.TokenProject,
      },
    ]

    populateTokenProjectTokensRequestCache(context, projects)

    const parentTokens = projects[0]?.tokens
    expect(parentTokens?.length).toBeGreaterThan(0)

    const requestScoped = context._tokenProjectTokensByProjectId?.get('usdc') as
      | TokenProjectTokensList
      | undefined
    expect(requestScoped?.length).toBeGreaterThan(0)

    const layerCached = getCached<TokenProjectTokensList>(
      CacheKeys.tokenProjectTokens({ projectId: 'usdc' }),
    )
    expect(layerCached?.length).toBeGreaterThan(0)
  })

  it('should skip cold nested warmup when feeData layer cache is already warm', async () => {
    const context = minimalContext()
    const chain = Chain.Ethereum
    const address = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
    const feeKey = CacheKeys.tokenFeeData({ chain, address })
    setCached(
      feeKey,
      { __typename: GraphQLTypename.FeeData, buyFeeBps: '0', sellFeeBps: '0' },
      getTTLByKeySync(feeKey),
    )

    const projects: TokenProjectsResult = [
      {
        id: 'usdc',
        tokens: [{ id: `${chain}:${address}`, chain, address, __typename: GraphQLTypename.Token }],
        __typename: GraphQLTypename.TokenProject,
      },
    ]

    const info = {
      fieldNodes: [
        {
          selectionSet: {
            selections: [
              {
                kind: 'Field',
                name: { value: 'tokens' },
                selectionSet: {
                  selections: [{ kind: 'Field', name: { value: 'feeData' } }],
                },
              },
            ],
          },
        },
      ],
    } as unknown as import('graphql').GraphQLResolveInfo

    await warmupTokenProjectsNestedTokenFields(projects, info, context)
    expect(projects[0]?.tokens?.[0]?.feeData).toBeDefined()
  })
})
