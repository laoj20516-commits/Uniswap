import type { MockedResponse } from '@apollo/client/testing'
import { waitFor } from '@testing-library/react'
import { usePoolData } from 'graphql/data/pools/usePoolData'
import { V2_BIPS } from 'graphql/data/pools/useTopPools'
import { flushMockedApolloMacrotasks } from 'test-utils/apolloMockFlush'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import {
  Chain,
  ProtocolVersion,
  ProtectionResult,
  SafetyLevel,
  TokenStandard,
  V2PairDocument,
  V3PoolDocument,
  V4PoolDocument,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { toGraphQLChain } from 'uniswap/src/features/chains/utils'

/** Canonical 42-char pool address (USDC/ETH style) used across mocks. */
const V3_POOL_ADDRESS = '0xb4e16d0168e52d35cacd2c6185b44281ec28c9dc'
/** 66-char v4 pool id (`0x` + 64 hex). */
const V4_POOL_ID = `0x${'a1'.repeat(32)}` as const

function token0Address(): string {
  return '0xdac17f958d2ee523a2206206994597c13d831ec7'
}

function token1Address(): string {
  return '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
}

function poolToken(chain: Chain, address: string, symbol: string, projectMarketPrice: number, marketPrice: number) {
  return {
    __typename: 'Token' as const,
    id: `${chain}_${address}`,
    address,
    chain,
    decimals: 18,
    name: `${symbol} token`,
    standard: TokenStandard.Erc20,
    symbol,
    project: {
      __typename: 'TokenProject' as const,
      id: `project_${address}`,
      isSpam: false,
      name: `${symbol} project`,
      safetyLevel: SafetyLevel.Verified,
      logo: { __typename: 'Image' as const, id: `logo_${address}`, url: 'https://example.com/t.png' },
      markets: [
        {
          __typename: 'TokenProjectMarket' as const,
          id: `mkt_${address}`,
          price: { __typename: 'Amount' as const, id: `pp_${address}`, value: projectMarketPrice },
        },
      ],
    },
    feeData: { __typename: 'FeeData' as const, buyFeeBps: '0', sellFeeBps: '0' },
    protectionInfo: {
      __typename: 'ProtectionInfo' as const,
      result: ProtectionResult.Benign,
      attackTypes: [] as string[],
      blockaidFees: { __typename: 'BlockaidFees' as const, buy: 0, sell: 0, transfer: 0 },
    },
    market: {
      __typename: 'TokenMarket' as const,
      id: `tm_${address}`,
      price: { __typename: 'Amount' as const, id: `mp_${address}`, value: marketPrice },
    },
  }
}

function basePoolFields(chain: Chain, protocolVersion: ProtocolVersion, poolKey: string, shape: 'v3OrV2' | 'v4') {
  const t0 = token0Address()
  const t1 = token1Address()
  const nowSec = Date.now() / 1000
  const shared = {
    id: `${chain}_${poolKey}`,
    protocolVersion,
    token0: poolToken(chain, t0, 'TK0', 1, 10),
    token0Supply: 1_000_000,
    token1: poolToken(chain, t1, 'TK1', 2, 20),
    token1Supply: 2_000_000,
    txCount: 99,
    volume24h: { __typename: 'Amount' as const, value: 50_000 },
    historicalVolume: [
      {
        __typename: 'TimestampedAmount' as const,
        id: 'hv1',
        value: 100,
        timestamp: Math.floor(nowSec - 12 * 3600),
      },
      {
        __typename: 'TimestampedAmount' as const,
        id: 'hv2',
        value: 40,
        timestamp: Math.floor(nowSec - 36 * 3600),
      },
    ],
    totalLiquidity: { __typename: 'Amount' as const, value: 1_000_000 },
    totalLiquidityPercentChange24h: { __typename: 'Amount' as const, value: 0.5 },
  }
  if (shape === 'v4') {
    return {
      __typename: 'V4Pool' as const,
      ...shared,
      poolId: poolKey,
    }
  }
  return {
    __typename: protocolVersion === ProtocolVersion.V3 ? ('V3Pool' as const) : ('V2Pair' as const),
    ...shared,
    address: poolKey,
  }
}

function v3PoolMock(chain: Chain, address: string): MockedResponse {
  const pool = {
    ...basePoolFields(chain, ProtocolVersion.V3, address, 'v3OrV2'),
    feeTier: 3000,
  }
  return {
    request: { query: V3PoolDocument },
    variableMatcher: (v) =>
      v?.chain === chain &&
      typeof v?.address === 'string' &&
      v.address.trim().toLowerCase() === address.trim().toLowerCase(),
    result: { data: { v3Pool: pool } },
  }
}

function v2PairNullMock(chain: Chain): MockedResponse {
  return {
    request: { query: V2PairDocument },
    variableMatcher: (v) => v?.chain === chain && typeof v?.address === 'string' && v.address.trim().toLowerCase() === V3_POOL_ADDRESS.toLowerCase(),
    result: { data: { v2Pair: null } },
  }
}

function v2PairDataMock(chain: Chain, address: string): MockedResponse {
  const pool = {
    ...basePoolFields(chain, ProtocolVersion.V2, address, 'v3OrV2'),
  }
  return {
    request: { query: V2PairDocument },
    variableMatcher: (v) =>
      v?.chain === chain &&
      typeof v?.address === 'string' &&
      v.address.trim().toLowerCase() === address.trim().toLowerCase(),
    result: { data: { v2Pair: pool } },
  }
}

function v3PoolNullMock(chain: Chain, address: string): MockedResponse {
  return {
    request: { query: V3PoolDocument },
    variableMatcher: (v) =>
      v?.chain === chain &&
      typeof v?.address === 'string' &&
      v.address.trim().toLowerCase() === address.trim().toLowerCase(),
    result: { data: { v3Pool: null } },
  }
}

function v4PoolMock(chain: Chain, poolId: string): MockedResponse {
  const pool = {
    ...basePoolFields(chain, ProtocolVersion.V4, poolId, 'v4'),
    feeTier: 500,
    hook: {
      __typename: 'V4PoolHook' as const,
      id: 'hook1',
      address: '0x0000000000000000000000000000000000000b00',
    },
    rewardsCampaign: {
      __typename: 'RewardsCampaign' as const,
      id: 'rc1',
      boostedApr: 12.5,
      startTimestamp: 1,
      endTimestamp: 2,
      totalRewardAllocation: '100',
      distributedRewards: '10',
    },
  }
  return {
    request: { query: V4PoolDocument },
    variableMatcher: (v) => v?.chain === chain && v?.poolId === poolId,
    result: { data: { v4Pool: pool } },
  }
}

describe('usePoolData', () => {
  it('should leave loading false and data undefined when the pool key is not a plausible pool address or v4 id', async () => {
    const { result } = await renderHookAndFlush(() => usePoolData('not-a-pool-key'), { apolloMocks: [] })
    await flushMockedApolloMacrotasks()
    expect(result.current.loading).toBe(false)
    expect(result.current.error).toBe(false)
    expect(result.current.data).toBeUndefined()
  })

  it('should load v4 pool data when poolId is 66-char hex (v4 query runs; v3/v2 skipped)', async () => {
    const chain = toGraphQLChain(UniverseChainId.Mainnet)
    const { result } = await renderHookAndFlush(() => usePoolData(V4_POOL_ID, UniverseChainId.Mainnet), {
      apolloMocks: [v4PoolMock(chain, V4_POOL_ID)],
    })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBe(false)
    const data = result.current.data
    expect(data?.protocolVersion).toBe(ProtocolVersion.V4)
    expect(data?.idOrAddress).toBe(V4_POOL_ID)
    expect(data?.hookAddress).toBe('0x0000000000000000000000000000000000000b00')
    expect(data?.feeTier).toBe(500)
    expect(data?.rewardsCampaign?.id).toBe('rc1')
    expect(data?.token0.symbol).toBe('TK0')
    expect(data?.token1.symbol).toBe('TK1')
    expect(data?.token0Price).toBe(1)
    expect(data?.token1Price).toBe(2)
  })

  it('should load v3 pool data for a 42-char address when v3 returns a pool', async () => {
    const chain = toGraphQLChain(UniverseChainId.Mainnet)
    const { result } = await renderHookAndFlush(() => usePoolData(V3_POOL_ADDRESS, UniverseChainId.Mainnet), {
      apolloMocks: [v3PoolMock(chain, V3_POOL_ADDRESS), v2PairNullMock(chain)],
    })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBe(false)
    const data = result.current.data
    expect(data?.protocolVersion).toBe(ProtocolVersion.V3)
    expect(data?.feeTier).toBe(3000)
    expect(data?.idOrAddress).toBe(V3_POOL_ADDRESS)
    expect(data?.volumeUSD24H).toBe(50_000)
    expect(data?.volumeUSD24HChange).toBeDefined()
  })

  it('should fall back to v2 when v3 has no pool but v2 returns a pair', async () => {
    const chain = toGraphQLChain(UniverseChainId.Mainnet)
    const { result } = await renderHookAndFlush(() => usePoolData(V3_POOL_ADDRESS, UniverseChainId.Mainnet), {
      apolloMocks: [v3PoolNullMock(chain, V3_POOL_ADDRESS), v2PairDataMock(chain, V3_POOL_ADDRESS)],
    })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBe(false)
    const data = result.current.data
    expect(data?.protocolVersion).toBe(ProtocolVersion.V2)
    expect(data?.feeTier).toBe(V2_BIPS)
    expect(data?.idOrAddress).toBe(V3_POOL_ADDRESS)
  })

  it('should still run v2 when chainId is omitted (uses default gql chain like v3)', async () => {
    const chain = toGraphQLChain(UniverseChainId.Mainnet)
    const { result } = await renderHookAndFlush(() => usePoolData(V3_POOL_ADDRESS), {
      apolloMocks: [v3PoolNullMock(chain, V3_POOL_ADDRESS), v2PairDataMock(chain, V3_POOL_ADDRESS)],
    })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data?.protocolVersion).toBe(ProtocolVersion.V2)
  })

  it('should treat padded 42-char addresses as pool keys matching v3 variables', async () => {
    const chain = toGraphQLChain(UniverseChainId.Mainnet)
    const padded = `  ${V3_POOL_ADDRESS}  `
    const { result } = await renderHookAndFlush(() => usePoolData(padded, UniverseChainId.Mainnet), {
      apolloMocks: [v3PoolMock(chain, padded), v2PairNullMock(chain)],
    })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data?.protocolVersion).toBe(ProtocolVersion.V3)
  })

  it('should set error when the active pool query returns a GraphQL error', async () => {
    const chain = toGraphQLChain(UniverseChainId.Mainnet)
    const { result } = await renderHookAndFlush(() => usePoolData(V3_POOL_ADDRESS, UniverseChainId.Mainnet), {
      apolloMocks: [
        {
          request: { query: V3PoolDocument },
          variableMatcher: (v) => v?.chain === chain && typeof v?.address === 'string',
          error: new Error('No pool'),
        },
        v2PairNullMock(chain),
      ],
    })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBe(true)
  })
})
