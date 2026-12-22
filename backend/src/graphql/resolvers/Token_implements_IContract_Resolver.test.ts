/**
 * Token field resolver unit tests — aligned with PortfolioResolver.test.ts:
 * invoke TokenResolvers.Token.* directly with minimal GraphQLContext + parent shapes
 * that match production (Query.token / PoolTransaction nested tokens).
 *
 * Run: yarn workspace backend test --runTestsByPath src/graphql/resolvers/Token_implements_IContract_Resolver.test.ts
 */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Chain } from '../../types/chain.js'
import { TokenStandard } from '../../types/graphql.js'
import type { TokenProjectBatchResult } from '../services/tokenProjectBatchService.js'
import {
  createGraphQLObjectFieldResolveInfo,
  createInMemoryCacheBacking,
  createTestGraphQLContext,
  EMPTY_QUERY_TOKEN_ARGS,
  tokenParentFixture,
  tokenParentMissingIdentityFixture,
  tokenProjectParentFixture,
} from '../test-utils/graphqlResolverTestHelpers.js'
import { getResolvedFieldCacheKey } from '../utils/resolveFieldCache.js'
import { getTokenIdentity, TokenResolvers } from './Token_implements_IContract_Resolver.js'

const USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const USDC_ID = `ETHEREUM:${USDC}`

jest.mock('../services/tokenProjectBatchService.js', () => ({
  batchQueryTokenProjects: jest.fn(),
}))

import { batchQueryTokenProjects } from '../services/tokenProjectBatchService.js'

const mockBatchQueryTokenProjects = batchQueryTokenProjects as jest.MockedFunction<
  typeof batchQueryTokenProjects
>

const TOKEN_PROJECT_INFO = createGraphQLObjectFieldResolveInfo({
  parentTypeName: 'Token',
  fieldName: 'project',
})

const EMPTY_PROJECT_ARGS: Record<string, never> = {}

function emptyBatchResult(address: string): TokenProjectBatchResult {
  return {
    project: undefined,
    tokenInput: { chain: Chain.Ethereum, address },
  }
}

describe('TokenResolvers.Token (sync IContract fields)', () => {
  const ctx = createTestGraphQLContext()

  it('id should prefer merged parent id in CHAIN:ADDRESS form', () => {
    const parent = tokenParentFixture({
      id: USDC_ID,
      chain: Chain.Ethereum,
      address: USDC,
      symbol: 'USDC',
      decimals: 6,
    })
    expect(TokenResolvers.Token.id(parent, EMPTY_QUERY_TOKEN_ARGS, ctx, undefined)).toBe(USDC_ID)
  })

  it('chain should return validated chain from parent', () => {
    const parent = tokenParentFixture({
      id: USDC_ID,
      chain: Chain.Ethereum,
      address: USDC,
      symbol: 'USDC',
    })
    expect(TokenResolvers.Token.chain(parent, EMPTY_QUERY_TOKEN_ARGS, ctx, undefined)).toBe(
      Chain.Ethereum,
    )
  })

  it('address should return checksummed EVM address', () => {
    const parent = tokenParentFixture({
      id: USDC_ID,
      chain: Chain.Ethereum,
      address: USDC.toLowerCase(),
      symbol: 'USDC',
    })
    expect(TokenResolvers.Token.address(parent, EMPTY_QUERY_TOKEN_ARGS, ctx, undefined)).toBe(
      '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    )
  })

  it('address should derive from id when parent.address is omitted (Maybe = undefined)', () => {
    // Upstream Token.address is Maybe<string> = string | undefined — omit, do not invent null.
    const parent = tokenParentFixture({
      id: 'BASE:0x4200000000000000000000000000000000000006',
      chain: Chain.Base,
      symbol: 'WETH',
    })
    expect(TokenResolvers.Token.address(parent, EMPTY_QUERY_TOKEN_ARGS, ctx, undefined)).toBe(
      '0x4200000000000000000000000000000000000006',
    )
  })

  it('address should derive from id when parent.address is explicitly undefined', () => {
    const parent = tokenParentFixture({
      id: 'base:0x4200000000000000000000000000000000000006',
      chain: Chain.Base,
      address: undefined,
      symbol: 'WETH',
    })
    expect(TokenResolvers.Token.address(parent, EMPTY_QUERY_TOKEN_ARGS, ctx, undefined)).toBe(
      '0x4200000000000000000000000000000000000006',
    )
  })
})

describe('getTokenIdentity (local/merged boundary)', () => {
  it('should derive address from id when source.address is null (local merge / JSON wire)', () => {
    // TokenIdentitySource allows null; GraphQL Token parents must not be cast to force null.
    const identity = getTokenIdentity({
      id: 'base:0x4200000000000000000000000000000000000006',
      chain: Chain.Base,
      address: null,
    })
    expect(identity?.address).toBe('0x4200000000000000000000000000000000000006')
    expect(identity?.chain).toBe(Chain.Base)
  })
})

describe('TokenResolvers.Token.standard', () => {
  const ctx = createTestGraphQLContext()

  it('should return ERC20 only when contract address is present', async () => {
    const parent = tokenParentFixture({
      id: USDC_ID,
      chain: Chain.Ethereum,
      address: USDC,
      standard: TokenStandard.Erc20,
    })
    await expect(
      TokenResolvers.Token.standard(parent, EMPTY_QUERY_TOKEN_ARGS, ctx, undefined),
    ).resolves.toBe('ERC20')
  })

  it('should not return ERC20 when parent standard is ERC20 but address is missing', async () => {
    const parent = tokenParentFixture({
      id: 'ETHEREUM:null',
      chain: Chain.Ethereum,
      address: undefined,
      standard: TokenStandard.Erc20,
    })
    await expect(
      TokenResolvers.Token.standard(parent, EMPTY_QUERY_TOKEN_ARGS, ctx, undefined),
    ).resolves.toBe('NATIVE')
  })
})

describe('TokenResolvers.Token.project', () => {
  beforeEach(() => {
    mockBatchQueryTokenProjects.mockReset()
  })

  it('should return project already on parent without calling batch', async () => {
    const ctx = createTestGraphQLContext()
    const parentProject = tokenProjectParentFixture({
      id: USDC_ID,
      name: 'USD Coin',
      logoUrl: 'https://example.com/usdc.png',
      logoId: 'logo-usdc',
    })
    const parent = tokenParentFixture({
      id: USDC_ID,
      chain: Chain.Ethereum,
      address: USDC,
      symbol: 'USDC',
      decimals: 6,
      project: parentProject,
    })

    const result = await TokenResolvers.Token.project(
      parent,
      EMPTY_PROJECT_ARGS,
      ctx,
      TOKEN_PROJECT_INFO,
    )

    expect(result).toBe(parentProject)
    expect(mockBatchQueryTokenProjects).not.toHaveBeenCalled()
  })

  it('should return cached project when field cache has a non-null entry', async () => {
    const cacheBacking = createInMemoryCacheBacking()
    const ctx = createTestGraphQLContext({ cacheBacking })
    const parent = tokenParentFixture({
      id: USDC_ID,
      chain: Chain.Ethereum,
      address: USDC,
      symbol: 'USDC',
    })
    const fieldKey = getResolvedFieldCacheKey(TOKEN_PROJECT_INFO, ctx.cacheDataSource, parent)
    expect(fieldKey).toBeTruthy()

    const cachedProject = tokenProjectParentFixture({
      id: USDC_ID,
      name: 'Cached USDC',
      logoUrl: '/web/token-logos/cached.png',
      logoId: 'logo-cached',
    })
    cacheBacking.store.set(fieldKey!, cachedProject)

    const result = await TokenResolvers.Token.project(
      parent,
      EMPTY_PROJECT_ARGS,
      ctx,
      TOKEN_PROJECT_INFO,
    )

    expect(result).toEqual(cachedProject)
    expect(mockBatchQueryTokenProjects).not.toHaveBeenCalled()
  })

  it('should resolve project on field-cache miss via local logo synthesis (regression: cached !== undefined)', async () => {
    const cacheBacking = createInMemoryCacheBacking()
    const ctx = createTestGraphQLContext({ cacheBacking })
    const parent = tokenParentFixture({
      id: USDC_ID,
      chain: Chain.Ethereum,
      address: USDC,
      symbol: 'USDC',
    })
    const fieldKey = getResolvedFieldCacheKey(TOKEN_PROJECT_INFO, ctx.cacheDataSource, parent)
    expect(fieldKey).toBeTruthy()
    expect(cacheBacking.hasCached(fieldKey!)).toBe(false)

    const result = await TokenResolvers.Token.project(
      parent,
      EMPTY_PROJECT_ARGS,
      ctx,
      TOKEN_PROJECT_INFO,
    )

    expect(mockBatchQueryTokenProjects).not.toHaveBeenCalled()
    expect(result).toBeDefined()
    expect(result?.logo?.url).toBeTruthy()
    expect(result?.id).toBe(`${Chain.Ethereum}:${USDC.toLowerCase()}`)
  })

  it('should synthesize logo when field cache is negative null without batch', async () => {
    const cacheBacking = createInMemoryCacheBacking()
    const ctx = createTestGraphQLContext({ cacheBacking })
    const parent = tokenParentFixture({
      id: USDC_ID,
      chain: Chain.Ethereum,
      address: USDC,
      symbol: 'USDC',
    })
    const fieldKey = getResolvedFieldCacheKey(TOKEN_PROJECT_INFO, ctx.cacheDataSource, parent)
    cacheBacking.store.set(fieldKey!, null)

    const result = await TokenResolvers.Token.project(
      parent,
      EMPTY_PROJECT_ARGS,
      ctx,
      TOKEN_PROJECT_INFO,
    )

    expect(mockBatchQueryTokenProjects).not.toHaveBeenCalled()
    expect(result).toBeDefined()
    expect(result?.logo?.url).toMatch(/token-logos|coingecko|trustwallet|githubusercontent/i)
  })

  it('should fall back to batch when local logo synthesis returns nothing', async () => {
    const cacheBacking = createInMemoryCacheBacking()
    const ctx = createTestGraphQLContext({ cacheBacking })
    const parent = tokenParentFixture({
      id: USDC_ID,
      chain: Chain.Ethereum,
      address: USDC,
      symbol: 'USDC',
    })

    const logoFields = await import('../utils/tokenProjectLogoFields.js')
    const synthesizeSpy = jest
      .spyOn(logoFields, 'synthesizeTokenProjectWithResolvedLogo')
      .mockReturnValue(undefined)

    mockBatchQueryTokenProjects.mockResolvedValue([emptyBatchResult(USDC)])

    try {
      const result = await TokenResolvers.Token.project(
        parent,
        EMPTY_PROJECT_ARGS,
        ctx,
        TOKEN_PROJECT_INFO,
      )

      await new Promise((resolve) => setImmediate(resolve))

      expect(mockBatchQueryTokenProjects).toHaveBeenCalled()
      expect(result).toBeUndefined()
    } finally {
      synthesizeSpy.mockRestore()
    }
  })

  it('should return undefined when identity is missing', async () => {
    const ctx = createTestGraphQLContext()
    const parent = tokenParentMissingIdentityFixture({ symbol: 'UNKNOWN' })

    const result = await TokenResolvers.Token.project(
      parent,
      EMPTY_PROJECT_ARGS,
      ctx,
      TOKEN_PROJECT_INFO,
    )

    expect(result).toBeUndefined()
    expect(mockBatchQueryTokenProjects).not.toHaveBeenCalled()
  })
})
