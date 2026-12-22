import { createConnectQueryKey } from '@connectrpc/connect-query'
import { act, waitFor } from '@testing-library/react-native'
import { exploreStats } from '@uniswap/client-explore/dist/uniswap/explore/v1/service-ExploreStatsService_connectquery'
import { OnchainItemListOptionType } from 'uniswap/src/components/lists/items/types'
import {
  LONG_QUERY_GC_TIME_MS_FOR_TESTS,
  SharedQueryClient,
} from 'uniswap/src/data/apiClients/SharedQueryClient'
import type { Resolvers } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useTrendingPoolOptions } from 'uniswap/src/features/search/SearchModal/hooks/useTrendingPoolOptions'
import { token } from 'uniswap/src/test/fixtures/gql/assets/tokens'
import { USDC, WETH } from 'uniswap/src/test/fixtures/lib/sdk'
import { sdkTokenForUsdcOrWethContract } from 'uniswap/src/test/helpers/gqlContractTokens'
import { renderHook } from 'uniswap/src/test/test-utils'
import { currencyId } from 'uniswap/src/utils/currencyId'

const USDC_ID = currencyId(USDC)
const WETH_ID = currencyId(WETH)

/** Same deterministic `tokens` resolver as {@link usePoolSearchResultsToPoolOptions.test.tsx} — real Apollo + sdk-core tokens. */
const poolSearchTokensResolvers: Partial<Resolvers> = {
  Query: {
    tokens: (_parent, { contracts }) =>
      contracts.map((contract) =>
        token({ sdkToken: sdkTokenForUsdcOrWethContract(contract.address) }),
      ),
  },
}

function mainnetExplorePoolRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    chain: Chain.Ethereum,
    id: '0xb4e16d0168e52d35cacd2c6185b44281ec28c9dc',
    protocolVersion: 'V3',
    feeTier: 3000,
    token0: { address: USDC.address, symbol: 'USDC', name: 'USD Coin' },
    token1: { address: WETH.address, symbol: 'WETH', name: 'Wrapped Ether' },
    totalLiquidity: 1_000_000,
    volume1Day: 10_000,
    ...overrides,
  }
}

describe('useTrendingPoolOptions', () => {
  it('returns empty pool options when ExploreStats queries are disabled', async () => {
    const hook = await renderHook(
      () =>
        useTrendingPoolOptions({
          chainFilter: UniverseChainId.Mainnet,
          limit: 10,
          enabled: false,
          searchFilter: null,
        }),
      { resolvers: poolSearchTokensResolvers },
    )

    await waitFor(() => {
      expect(hook.result.current.loading).toBe(false)
    })

    expect(hook.result.current.data).toEqual([])
    expect(hook.result.current.error).toBeUndefined()
  })

  it('maps prefetched ExploreStats pool rows into PoolOption rows via real hooks (no hook mocks)', async () => {
    const exploreInput = { chainId: String(UniverseChainId.Mainnet) }
    const queryKey = createConnectQueryKey(exploreStats, exploreInput)

    await act(async () => {
      await SharedQueryClient.prefetchQuery({
        queryKey,
        queryFn: async () => ({
          stats: {
            poolStatsV3: [mainnetExplorePoolRow()],
          },
        }),
        staleTime: Number.POSITIVE_INFINITY,
        gcTime: LONG_QUERY_GC_TIME_MS_FOR_TESTS,
      })
    })

    const hook = await renderHook(
      () =>
        useTrendingPoolOptions({
          chainFilter: UniverseChainId.Mainnet,
          limit: 5,
          enabled: true,
          searchFilter: null,
        }),
      { resolvers: poolSearchTokensResolvers },
    )

    await waitFor(() => {
      expect(hook.result.current.data?.length).toBe(1)
    })

    const row = hook.result.current.data?.[0]
    expect(row?.type).toBe(OnchainItemListOptionType.Pool)
    expect(row?.poolId).toBe('0xb4e16d0168e52d35cacd2c6185b44281ec28c9dc')
    expect(row?.token0CurrencyInfo.currencyId.toLowerCase()).toBe(USDC_ID.toLowerCase())
    expect(row?.token1CurrencyInfo.currencyId.toLowerCase()).toBe(WETH_ID.toLowerCase())
    expect(row?.tvlUSD).toBe(1_000_000)
    expect(row?.volume24hUSD).toBe(10_000)
  })

  it('respects searchFilter substring matching on Explore pool rows', async () => {
    const exploreInput = { chainId: String(UniverseChainId.Mainnet) }
    const queryKey = createConnectQueryKey(exploreStats, exploreInput)

    await act(async () => {
      await SharedQueryClient.prefetchQuery({
        queryKey,
        queryFn: async () => ({
          stats: {
            poolStatsV3: [
              mainnetExplorePoolRow({
                id: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                token0: { address: USDC.address, symbol: 'ZZZ', name: 'Zed' },
                token1: { address: WETH.address, symbol: 'WETH', name: 'Wrapped Ether' },
              }),
              mainnetExplorePoolRow({
                id: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
              }),
            ],
          },
        }),
        staleTime: Number.POSITIVE_INFINITY,
        gcTime: LONG_QUERY_GC_TIME_MS_FOR_TESTS,
      })
    })

    const hook = await renderHook(
      () =>
        useTrendingPoolOptions({
          chainFilter: UniverseChainId.Mainnet,
          limit: 10,
          enabled: true,
          searchFilter: 'zzz',
        }),
      { resolvers: poolSearchTokensResolvers },
    )

    await waitFor(() => {
      expect(hook.result.current.data?.length).toBe(1)
    })

    expect(hook.result.current.data?.[0]?.poolId).toBe('0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
  })

  it('stops after limit when multiple Explore pools match', async () => {
    const exploreInput = { chainId: String(UniverseChainId.Mainnet) }
    const queryKey = createConnectQueryKey(exploreStats, exploreInput)

    await act(async () => {
      await SharedQueryClient.prefetchQuery({
        queryKey,
        queryFn: async () => ({
          stats: {
            poolStatsV3: [
              mainnetExplorePoolRow({ id: '0x1000000000000000000000000000000000000001' }),
              mainnetExplorePoolRow({ id: '0x2000000000000000000000000000000000000002' }),
              mainnetExplorePoolRow({ id: '0x3000000000000000000000000000000000000003' }),
            ],
          },
        }),
        staleTime: Number.POSITIVE_INFINITY,
        gcTime: LONG_QUERY_GC_TIME_MS_FOR_TESTS,
      })
    })

    const hook = await renderHook(
      () =>
        useTrendingPoolOptions({
          chainFilter: UniverseChainId.Mainnet,
          limit: 2,
          enabled: true,
          searchFilter: null,
        }),
      { resolvers: poolSearchTokensResolvers },
    )

    await waitFor(() => {
      expect(hook.result.current.data?.length).toBe(2)
    })
  })
})
