import type { MockedResponse } from '@apollo/client/testing'
import { ProtocolVersion as RestProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { Token } from '@uniswap/sdk-core'
import { ChartType } from 'components/Charts/utils'
import {
  usePDPPriceChartData,
  usePDPVolumeChartData,
} from 'components/Pools/PoolDetails/ChartSection/hooks'
import { DataQuality } from 'components/Tokens/TokenDetails/ChartSection/util'
import type { PoolData } from 'graphql/data/pools/usePoolData'
import { V2_BIPS } from 'graphql/data/pools/useTopPools'
import {
  GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS,
  GRAPHQL_POOL_CHART_DUMMY_POOL_ID,
} from 'graphql/poolChartQueryConstants'
import type { PDPChartQueryVars } from 'hooks/usePoolPriceChartData'
import { flushMockedApolloMacrotasks } from 'test-utils/apolloMockFlush'
import { validBEPoolToken0, validBEPoolToken1, validParams } from 'test-utils/pools/fixtures'
import { waitFor } from 'test-utils/render'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import {
  Chain,
  HistoryDuration,
  PoolPriceHistoryDocument,
  PoolVolumeHistoryDocument,
  ProtocolVersion,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

const V4_POOL_ID = `0x${'a1'.repeat(32)}` as const

function poolChartVariablesMatchV2(poolAddressLower: string) {
  return (v: Record<string, unknown>) => {
    const addr = String(v.poolAddress ?? '').toLowerCase()
    return (
      v.chain === Chain.Ethereum &&
      addr === poolAddressLower &&
      addr !== GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS &&
      v.poolId === GRAPHQL_POOL_CHART_DUMMY_POOL_ID &&
      v.duration === HistoryDuration.Day &&
      v.isV2 === true &&
      v.isV3 === false &&
      v.isV4 === false
    )
  }
}

function poolChartVariablesMatchV4(poolIdLower: string) {
  return (v: Record<string, unknown>) =>
    v.chain === Chain.Ethereum &&
    String(v.poolId ?? '').toLowerCase() === poolIdLower &&
    String(v.poolId ?? '') !== GRAPHQL_POOL_CHART_DUMMY_POOL_ID &&
    v.duration === HistoryDuration.Day &&
    v.isV2 === false &&
    v.isV3 === false &&
    v.isV4 === true
}

function recentTimestampedAmounts(count: number, endTs: number, stepSec: number) {
  return Array.from({ length: count }, (_, i) => ({
    __typename: 'TimestampedAmount' as const,
    id: `vol-${i}`,
    value: 1000 + i * 50,
    timestamp: endTs - (count - 1 - i) * stepSec,
  }))
}

function recentPoolPrices(count: number, endTs: number, stepSec: number) {
  return Array.from({ length: count }, (_, i) => ({
    __typename: 'TimestampedPoolPrice' as const,
    id: `px-${i}`,
    token0Price: 2000 + i,
    token1Price: 0.0005 + i * 0.00001,
    timestamp: endTs - (count - 1 - i) * stepSec,
  }))
}

function volumeHistoryMock(
  queryShape: 'v2Pair' | 'v4Pool',
  match: (v: Record<string, unknown>) => boolean,
  historicalVolume: unknown[],
): MockedResponse {
  const inner =
    queryShape === 'v2Pair'
      ? {
          v2Pair: {
            __typename: 'V2Pair' as const,
            id: `${Chain.Ethereum}_${validParams.poolAddress}`,
            historicalVolume,
          },
        }
      : {
          v4Pool: {
            __typename: 'V4Pool' as const,
            id: `${Chain.Ethereum}_${V4_POOL_ID}`,
            historicalVolume,
          },
        }

  return {
    request: { query: PoolVolumeHistoryDocument },
    variableMatcher: match,
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: { data: inner },
  }
}

function priceHistoryMock(
  match: (v: Record<string, unknown>) => boolean,
  priceHistory: unknown[],
): MockedResponse {
  return {
    request: { query: PoolPriceHistoryDocument },
    variableMatcher: match,
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: {
      data: {
        v2Pair: {
          __typename: 'V2Pair' as const,
          id: `${Chain.Ethereum}_${validParams.poolAddress}`,
          priceHistory,
        },
      },
    },
  }
}

function baseV2ChartVars(poolAddress: string): PDPChartQueryVars {
  return {
    poolId: GRAPHQL_POOL_CHART_DUMMY_POOL_ID,
    poolAddress: poolAddress.toLowerCase(),
    chain: Chain.Ethereum,
    duration: HistoryDuration.Day,
    isV2: true,
    isV3: false,
    isV4: false,
  }
}

function baseV4ChartVars(poolId: string): PDPChartQueryVars {
  return {
    poolId,
    poolAddress: GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS,
    chain: Chain.Ethereum,
    duration: HistoryDuration.Day,
    isV2: false,
    isV3: false,
    isV4: true,
  }
}

function buildV2PoolData(overrides: Partial<PoolData> = {}): PoolData {
  return {
    idOrAddress: validParams.poolAddress,
    feeTier: V2_BIPS,
    protocolVersion: ProtocolVersion.V2,
    token0: validBEPoolToken0,
    token1: validBEPoolToken1,
    ...overrides,
  }
}

function tokenLikeTokenA(): Token {
  const address =
    validBEPoolToken0.address ?? '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
  return new Token(
    UniverseChainId.Mainnet,
    address,
    validBEPoolToken0.decimals ?? 6,
    validBEPoolToken0.symbol ?? 'USDC',
    validBEPoolToken0.name ?? 'USD Coin',
  )
}

describe('ChartSection hooks', () => {
  describe('usePDPVolumeChartData', () => {
    it('does not run PoolVolumeHistory when poolAddress is the chart placeholder (non-v4)', async () => {
      const vars: PDPChartQueryVars = {
        ...baseV2ChartVars(validParams.poolAddress),
        poolAddress: GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS,
      }
      const { result } = await renderHookAndFlush(() => usePDPVolumeChartData(vars, false), {
        apolloMocks: [],
      })
      await flushMockedApolloMacrotasks()
      expect(result.current.chartType).toBe(ChartType.VOLUME)
      expect(result.current.entries).toEqual([])
      expect(result.current.loading).toBe(false)
      expect(result.current.dataQuality).toBe(DataQuality.INVALID)
    })

    it('does not run PoolVolumeHistory when v4 poolId is the chart placeholder', async () => {
      const vars: PDPChartQueryVars = {
        ...baseV4ChartVars(V4_POOL_ID),
        poolId: GRAPHQL_POOL_CHART_DUMMY_POOL_ID,
      }
      const { result } = await renderHookAndFlush(() => usePDPVolumeChartData(vars, false), {
        apolloMocks: [],
      })
      await flushMockedApolloMacrotasks()
      expect(result.current.entries).toEqual([])
      expect(result.current.loading).toBe(false)
    })

    it('does not run PoolVolumeHistory when skipVolumeQuery is true', async () => {
      const vars = baseV2ChartVars(validParams.poolAddress)
      const { result } = await renderHookAndFlush(() => usePDPVolumeChartData(vars, true), {
        apolloMocks: [],
      })
      await flushMockedApolloMacrotasks()
      expect(result.current.entries).toEqual([])
      expect(result.current.loading).toBe(false)
    })

    it('maps v2 PoolVolumeHistory into histogram entries via real usePoolVolumeHistoryQuery', async () => {
      const poolAddress = validParams.poolAddress.toLowerCase()
      const endTs = Math.floor(Date.now() / 1000)
      const volumes = recentTimestampedAmounts(5, endTs, 120)
      const vars = baseV2ChartVars(poolAddress)
      const match = poolChartVariablesMatchV2(poolAddress)
      const { result } = await renderHookAndFlush(() => usePDPVolumeChartData(vars, false), {
        apolloMocks: [volumeHistoryMock('v2Pair', match, volumes)],
      })
      await flushMockedApolloMacrotasks()
      await waitFor(() => expect(result.current.loading).toBe(false))
      expect(result.current.chartType).toBe(ChartType.VOLUME)
      expect(result.current.entries).toHaveLength(5)
      expect(result.current.entries[0]).toMatchObject({
        value: 1000,
        timestamp: volumes[0].timestamp,
        time: volumes[0].timestamp,
      })
      expect(result.current.dataQuality).toBe(DataQuality.VALID)
    })

    it('maps v4 PoolVolumeHistory via real usePoolVolumeHistoryQuery', async () => {
      const poolId = V4_POOL_ID.toLowerCase()
      const endTs = Math.floor(Date.now() / 1000)
      const volumes = recentTimestampedAmounts(4, endTs, 90)
      const vars = baseV4ChartVars(poolId)
      const match = poolChartVariablesMatchV4(poolId)
      const { result } = await renderHookAndFlush(() => usePDPVolumeChartData(vars, false), {
        apolloMocks: [volumeHistoryMock('v4Pool', match, volumes)],
      })
      await flushMockedApolloMacrotasks()
      await waitFor(() => expect(result.current.loading).toBe(false))
      expect(result.current.entries).toHaveLength(4)
      expect(result.current.dataQuality).toBe(DataQuality.VALID)
    })

    it('marks volume data invalid when historicalVolume is empty', async () => {
      const poolAddress = validParams.poolAddress.toLowerCase()
      const vars = baseV2ChartVars(poolAddress)
      const match = poolChartVariablesMatchV2(poolAddress)
      const { result } = await renderHookAndFlush(() => usePDPVolumeChartData(vars, false), {
        apolloMocks: [volumeHistoryMock('v2Pair', match, [])],
      })
      await flushMockedApolloMacrotasks()
      await waitFor(() => expect(result.current.loading).toBe(false))
      expect(result.current.entries).toEqual([])
      expect(result.current.dataQuality).toBe(DataQuality.INVALID)
    })
  })

  describe('usePDPPriceChartData', () => {
    it('does not fetch price history when variables use the placeholder pool address', async () => {
      const vars: PDPChartQueryVars = {
        ...baseV2ChartVars(validParams.poolAddress),
        poolAddress: GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS,
      }
      const { result } = await renderHookAndFlush(
        () =>
          usePDPPriceChartData(vars, buildV2PoolData(), tokenLikeTokenA(), RestProtocolVersion.V2, undefined),
        { apolloMocks: [] },
      )
      await flushMockedApolloMacrotasks()
      expect(result.current.chartType).toBe(ChartType.PRICE)
      expect(result.current.entries).toEqual([])
      expect(result.current.dataQuality).toBe(DataQuality.INVALID)
    })

    it('returns token0Price series when tokenA matches pool token0 (real usePoolPriceHistoryQuery)', async () => {
      const poolAddress = validParams.poolAddress.toLowerCase()
      const endTs = Math.floor(Date.now() / 1000)
      const prices = recentPoolPrices(5, endTs, 120)
      const vars = baseV2ChartVars(poolAddress)
      const match = poolChartVariablesMatchV2(poolAddress)
      const { result } = await renderHookAndFlush(
        () =>
          usePDPPriceChartData(
            vars,
            buildV2PoolData(),
            tokenLikeTokenA(),
            RestProtocolVersion.V2,
            undefined,
          ),
        { apolloMocks: [priceHistoryMock(match, prices)] },
      )
      await flushMockedApolloMacrotasks()
      await waitFor(() => expect(result.current.loading).toBe(false))
      expect(result.current.chartType).toBe(ChartType.PRICE)
      expect(result.current.entries.length).toBeGreaterThanOrEqual(3)
      expect(result.current.entries[0].value).toBe(prices[0].token0Price)
      expect(result.current.entries[0].close).toBe(prices[0].token0Price)
      expect(result.current.dataQuality).toBe(DataQuality.VALID)
    })
  })
})
