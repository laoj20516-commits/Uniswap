/**
 * tokenProjectTokensService — production-aligned TokenProject.tokens resolution.
 */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { loadRepoEnvDefaultsOnce } from '../../config/loadRepoEnvDefaults.js'

loadRepoEnvDefaultsOnce()

import { Chain, GraphQLTypename } from '../../types/graphql.js'
import {
  buildNestedTokensFromProjectIndex,
  resetTokenProjectTokensInflightForTests,
  resolveProjectTokenContracts,
  resolveTokenProjectTokens,
} from './tokenProjectTokensService.js'

describe('tokenProjectTokensService', () => {
  beforeEach(() => {
    resetTokenProjectTokensInflightForTests()
  })

  describe('resolveProjectTokenContracts', () => {
    it('should return single chain for non-native CHAIN:ADDRESS when index is empty', () => {
      const projectId = 'ETHEREUM:0xc20059e0317de91738d13af027dfc4a50781b066'
      const contracts = resolveProjectTokenContracts(
        projectId,
        Chain.Ethereum,
        '0xc20059e0317de91738d13af027dfc4a50781b066',
        false,
      )
      expect(contracts).toEqual([
        {
          chain: Chain.Ethereum,
          address: '0xc20059e0317de91738d13af027dfc4a50781b066',
        },
      ])
      expect(contracts.some((c) => c.chain === Chain.Polygon)).toBe(false)
    })

    it('should query multiple high-frequency chains for native gas assets when index is empty', () => {
      const contracts = resolveProjectTokenContracts(
        'ETHEREUM:0x0000000000000000000000000000000000000000',
        Chain.Ethereum,
        '',
        true,
      )
      expect(contracts.length).toBeGreaterThan(1)
      expect(contracts.every((c) => c.address === '')).toBe(true)
    })
  })

  it('should build nested tokens from project index for usdc without batch fetch', () => {
    const tokens = buildNestedTokensFromProjectIndex('usdc')
    expect(tokens.length).toBeGreaterThan(0)
    expect(tokens.every((t) => t?.chain && t?.address)).toBe(true)
  })

  it('should resolve usdc TokenProject.tokens from project index fast path without parent tokens', async () => {
    const tokens = await resolveTokenProjectTokens({
      projectId: 'usdc',
      parentProject: {
        id: 'usdc',
        tokens: [],
      } as unknown as import('../../types/graphql.resolvers.js').ResolversParentTypes['TokenProject'],
    })
    expect(tokens.length).toBeGreaterThan(0)
  })

  it('should keep official native tokens with null address and NATIVE standard in parent', async () => {
    const tokens = await resolveTokenProjectTokens({
      projectId: 'ETHEREUM:native',
      parentProject: {
        id: 'ETHEREUM:native',
        tokens: [
          {
            id: 'ETHEREUM:native',
            chain: Chain.Ethereum,
            address: null,
            standard: 'NATIVE',
            symbol: 'ETH',
            name: 'Ethereum',
            decimals: 18,
            __typename: GraphQLTypename.Token,
          },
        ],
      } as unknown as import('../../types/graphql.resolvers.js').ResolversParentTypes['TokenProject'],
    })

    expect(tokens).toHaveLength(1)
    expect((tokens[0] as { standard?: string }).standard).toBe('NATIVE')
    expect(tokens[0]?.address).toBe('NATIVE')
  })

  it('should return empty list when parent tokens fail validation without batch fetch', async () => {
    await jest.isolateModulesAsync(async () => {
      const queryTokensMock = jest.fn(async () => [])
      await jest.unstable_mockModule('../services/tokensService.js', () => ({
        queryTokens: queryTokensMock,
      }))

      const {
        resolveTokenProjectTokens: resolveWithMock,
        resetTokenProjectTokensInflightForTests: resetInflight,
      } = await import('./tokenProjectTokensService.js')
      resetInflight()

      const tokens = await resolveWithMock({
        projectId: 'ETHEREUM:0xdeadbeef00000000000000000000000000000001',
        parentProject: {
          id: 'ETHEREUM:0xdeadbeef00000000000000000000000000000001',
          tokens: [
            {
              id: 'bad',
              chain: Chain.Ethereum,
              address: '',
              __typename: GraphQLTypename.Token,
            },
          ],
        } as unknown as import('../../types/graphql.resolvers.js').ResolversParentTypes['TokenProject'],
      })

      expect(tokens).toEqual([])
      expect(queryTokensMock).not.toHaveBeenCalled()
    })
  })

  it('should return partial local tokens when batch query times out', async () => {
    await jest.isolateModulesAsync(async () => {
      const queryTokensMock = jest.fn(
        () =>
          new Promise<
            Array<import('../../types/graphql.resolvers.js').ResolversParentTypes['Token'] | null>
          >((resolve) => {
            setTimeout(() => resolve([]), 5_000)
          }),
      )
      await jest.unstable_mockModule('../services/tokensService.js', () => ({
        queryTokens: queryTokensMock,
      }))

      const previousUpstream = process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
      const previousTimeout = process.env.TOKEN_PROJECT_TOKENS_BATCH_TIMEOUT_MS
      process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = 'false'
      process.env.TOKEN_PROJECT_TOKENS_BATCH_TIMEOUT_MS = '50'

      try {
        const {
          resolveTokenProjectTokens: resolveWithMock,
          resetTokenProjectTokensInflightForTests: resetInflight,
        } = await import('./tokenProjectTokensService.js')
        resetInflight()

        const tokens = await resolveWithMock({
          projectId: 'usdc',
        })

        expect(tokens.length).toBeGreaterThan(0)
        expect(tokens.some((t) => t?.symbol === 'USDC' || t?.symbol === 'USDC.e')).toBe(true)
      } finally {
        if (previousUpstream === undefined) {
          delete process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
        } else {
          process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = previousUpstream
        }
        if (previousTimeout === undefined) {
          delete process.env.TOKEN_PROJECT_TOKENS_BATCH_TIMEOUT_MS
        } else {
          process.env.TOKEN_PROJECT_TOKENS_BATCH_TIMEOUT_MS = previousTimeout
        }
      }
    })
  })

  it('should return empty list when batch query fails instead of throwing', async () => {
    await jest.isolateModulesAsync(async () => {
      await jest.unstable_mockModule('../services/tokensService.js', () => ({
        queryTokens: jest.fn(async () => []),
      }))

      const previousUpstream = process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
      process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = 'false'

      try {
        const {
          resolveTokenProjectTokens: resolveWithMock,
          resetTokenProjectTokensInflightForTests: resetInflight,
        } = await import('./tokenProjectTokensService.js')
        resetInflight()

        const tokens = await resolveWithMock({
          projectId: 'ETHEREUM:0xdeadbeef00000000000000000000000000000001',
          parentProject: {
            id: 'ETHEREUM:0xdeadbeef00000000000000000000000000000001',
            tokens: [],
          } as unknown as import('../../types/graphql.resolvers.js').ResolversParentTypes['TokenProject'],
        })

        expect(tokens).toEqual([])
      } finally {
        if (previousUpstream === undefined) {
          delete process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
        } else {
          process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = previousUpstream
        }
      }
    })
  })

  it('should resolve USDC project tokens from local data without multi-chain L2 probe', async () => {
    const previousLocalOnly = process.env.USE_LOCAL_ONLY
    const previousUpstream = process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
    process.env.USE_LOCAL_ONLY = 'true'
    process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = 'false'

    const projectId = 'ETHEREUM:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'

    try {
      const start = Date.now()
      const results = await Promise.all([
        resolveTokenProjectTokens({ projectId }),
        resolveTokenProjectTokens({ projectId }),
        resolveTokenProjectTokens({ projectId }),
      ])
      const elapsed = Date.now() - start

      expect(results.length).toBe(3)
      expect(results.every((tokens) => Array.isArray(tokens) && tokens.length >= 1)).toBe(true)
      expect(results[0]).toEqual(results[1])
      // Local path + inflight coalesce should finish quickly (not 3× multi-chain storm).
      expect(elapsed).toBeLessThan(15_000)
    } finally {
      if (previousLocalOnly === undefined) {
        delete process.env.USE_LOCAL_ONLY
      } else {
        process.env.USE_LOCAL_ONLY = previousLocalOnly
      }
      if (previousUpstream === undefined) {
        delete process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
      } else {
        process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = previousUpstream
      }
    }
  })
})
