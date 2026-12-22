import { act, waitFor } from '@testing-library/react-native'
import type { Token as SdkCoreToken } from '@uniswap/sdk-core'
import { usePoolSearchResultsToPoolOptions } from 'uniswap/src/components/lists/items/pools/usePoolSearchResultsToPoolOptions'
import { OnchainItemListOptionType } from 'uniswap/src/components/lists/items/types'
import type { Resolvers } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  PoolSearchResultHydrated,
  SearchResultType,
} from 'uniswap/src/features/search/SearchResult'
import { token } from 'uniswap/src/test/fixtures/gql/assets/tokens'
import { USDC, WETH } from 'uniswap/src/test/fixtures/lib/sdk'
import { renderHookWithProviders } from 'uniswap/src/test/render'
import { currencyId } from 'uniswap/src/utils/currencyId'

async function flushAsyncUpdates(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const USDC_ID = currencyId(USDC)
const WETH_ID = currencyId(WETH)

function sdkTokenForContract(address?: string | null): SdkCoreToken {
  const addr = (address ?? '').toLowerCase()
  if (addr === USDC.address.toLowerCase()) {
    return USDC
  }
  if (addr === WETH.address.toLowerCase()) {
    return WETH
  }
  return USDC
}

/** Deterministic `tokens(contracts:)` so {@link useCurrencyInfos} maps align with search currency ids (real hooks, no module mocks). */
const poolSearchTokensResolvers: Partial<Resolvers> = {
  Query: {
    tokens: (_parent, { contracts }) =>
      contracts.map((contract) => token({ sdkToken: sdkTokenForContract(contract.address) })),
  },
}

function poolSearchResult(overrides: Partial<PoolSearchResultHydrated>): PoolSearchResultHydrated {
  return {
    type: SearchResultType.Pool,
    chainId: UniverseChainId.Mainnet,
    poolId: '0xb4e16d0168e52d35cacd2c6185b44281ec28c9dc',
    protocolVersion: ProtocolVersion.V3,
    feeTier: 3000,
    token0CurrencyId: USDC_ID,
    token1CurrencyId: WETH_ID,
    ...overrides,
  }
}

describe('usePoolSearchResultsToPoolOptions', () => {
  it('returns PoolOption rows when Apollo resolves tokens for currency ids', async () => {
    const hydrated = poolSearchResult({
      token0Symbol: 'U',
      token1Symbol: 'W',
      tvlUSD: 1_000_000,
      volume24hUSD: 50_000,
      liquidityChange24hPercent: 1.5,
      apr24hPercent: 12,
    })

    const hook = renderHookWithProviders(() => usePoolSearchResultsToPoolOptions([hydrated]), {
      resolvers: poolSearchTokensResolvers,
    })

    await flushAsyncUpdates()

    await waitFor(() => {
      expect(hook.result.current).toHaveLength(1)
    })

    const option = hook.result.current[0]
    expect(option?.type).toBe(OnchainItemListOptionType.Pool)
    expect(option?.poolId).toBe(hydrated.poolId)
    expect(option?.token0CurrencyInfo.currency.symbol).toBe('USDC')
    expect(option?.token1CurrencyInfo.currency.symbol).toBe('WETH')
    expect(option?.token0Symbol).toBe('U')
    expect(option?.tvlUSD).toBe(1_000_000)
    expect(option?.volume24hUSD).toBe(50_000)
    expect(option?.liquidityChange24hPercent).toBe(1.5)
    expect(option?.apr24hPercent).toBe(12)
  })

  it('drops pools when feeTier is missing or zero', async () => {
    const hook = renderHookWithProviders(
      () =>
        usePoolSearchResultsToPoolOptions([
          poolSearchResult({
            feeTier: 0,
          }),
        ]),
      {
        resolvers: poolSearchTokensResolvers,
      },
    )

    await flushAsyncUpdates()

    await waitFor(() => {
      expect(hook.result.current).toEqual([])
    })
  })

  it('dedupes currency ids across multiple pools while preserving pool rows', async () => {
    const pools = [
      poolSearchResult({ poolId: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }),
      poolSearchResult({ poolId: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' }),
    ]

    const hook = renderHookWithProviders(() => usePoolSearchResultsToPoolOptions(pools), {
      resolvers: poolSearchTokensResolvers,
    })

    await flushAsyncUpdates()

    await waitFor(() => {
      expect(hook.result.current).toHaveLength(2)
    })

    expect(hook.result.current.map((o) => o.poolId).sort()).toEqual(
      [
        '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      ].sort(),
    )
  })

  it('returns no pool rows when search results are empty without firing tokens query usefully', async () => {
    const hook = renderHookWithProviders(() => usePoolSearchResultsToPoolOptions([]), {
      resolvers: poolSearchTokensResolvers,
    })

    await flushAsyncUpdates()
    expect(hook.result.current).toEqual([])
  })
})
