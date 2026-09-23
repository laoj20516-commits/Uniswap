import type { PartialMessage } from '@bufbuild/protobuf'
import {
  Amount,
  ExploreStatsResponse,
  ExplorerStats,
  PoolStats,
  PriceHistory,
  TokenStats,
} from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'
import type { ComponentProps } from 'react'
import { ExploreContext } from 'state/explore'

/** ConnectRPC Explore `Amount` (protobuf Message), not a plain `{ value }` object. */
export function createExploreAmount(value: number): Amount {
  return new Amount({ value })
}

export function createExplorePriceHistory(
  values: number[],
  opts?: { start?: number; step?: number },
): PriceHistory {
  return new PriceHistory({
    start: opts?.start ?? 1000,
    step: opts?.step ?? 60,
    values,
  })
}

/** Minimal `TokenStats` row with all volume pipeline fields populated. */
export function createSampleTokenStats(overrides: PartialMessage<TokenStats> = {}): TokenStats {
  return new TokenStats({
    chain: 'ETHEREUM',
    address: '0x0000000000000000000000000000000000000001',
    volume1Hour: createExploreAmount(1),
    volume1Day: createExploreAmount(2),
    volume1Week: createExploreAmount(3),
    volume1Month: createExploreAmount(4),
    volume1Year: createExploreAmount(5),
    priceHistoryDay: createExplorePriceHistory([1, 2, 3]),
    pricePercentChange1Day: createExploreAmount(0.5),
    ...overrides,
  })
}

export function createExploreStatsResponse(opts?: {
  tokenStats?: TokenStats[]
  poolStats?: PoolStats[]
  poolStatsV2?: PoolStats[]
  poolStatsV3?: PoolStats[]
  poolStatsV4?: PoolStats[]
}): ExploreStatsResponse {
  return new ExploreStatsResponse({
    stats: new ExplorerStats({
      tokenStats: opts?.tokenStats ?? [],
      poolStats: opts?.poolStats ?? [],
      poolStatsV2: opts?.poolStatsV2 ?? [],
      poolStatsV3: opts?.poolStatsV3 ?? [],
      poolStatsV4: opts?.poolStatsV4 ?? [],
    }),
  })
}

function createPoolTokenStats(symbol: string, address: string): TokenStats {
  return new TokenStats({
    chain: 'ETHEREUM',
    address,
    symbol,
    name: symbol,
  })
}

/** Minimal `PoolStats` row for Explore pools table / `useTopPools`. */
export function createSamplePoolStats(overrides: PartialMessage<PoolStats> = {}): PoolStats {
  return new PoolStats({
    id: '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd',
    chain: 'ETHEREUM',
    protocolVersion: 'V3',
    feeTier: 3000,
    token0: createPoolTokenStats('USDC', '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'),
    token1: createPoolTokenStats('WETH', '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'),
    totalLiquidity: createExploreAmount(1_000_000),
    volume1Day: createExploreAmount(50_000),
    volume30Day: createExploreAmount(1_500_000),
    ...overrides,
  })
}

export function createExploreContextValue(
  opts?: {
    tokenStats?: TokenStats[]
    poolStats?: PoolStats[]
    poolStatsV2?: PoolStats[]
    poolStatsV3?: PoolStats[]
  },
): ComponentProps<typeof ExploreContext.Provider>['value'] {
  return {
    exploreStats: {
      data: createExploreStatsResponse({
        tokenStats: opts?.tokenStats ?? [createSampleTokenStats()],
        poolStats: opts?.poolStats,
        poolStatsV2: opts?.poolStatsV2,
        poolStatsV3: opts?.poolStatsV3,
      }),
      isLoading: false,
      error: false,
    },
    protocolStats: { data: undefined, isLoading: false, error: false },
  }
}
