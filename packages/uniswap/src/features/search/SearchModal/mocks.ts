/**
 * Minimal SearchModal pool fixtures for **identifier / Redux persistence** tests
 * (`poolOptionToStoredSearchResult`, `useAddToSearchHistory`).
 *
 * For hook/integration tests that render pool rows, prefer real sdk-core tokens +
 * `usePoolSearchResultsToPoolOptions.test.tsx` / `useTrendingPoolOptions.test.tsx` resolvers,
 * or `getMockTrendingPoolsSection` + `mocks.test.tsx` for multi-row section smoke tests.
 */
import {
  OnchainItemSectionName,
  type OnchainItemSection,
} from 'uniswap/src/components/lists/OnchainItemList/types'
import { OnchainItemListOptionType, PoolOption } from 'uniswap/src/components/lists/items/types'
import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { buildCurrencyInfo } from 'uniswap/src/features/dataApi/utils'
import { USDC, WETH } from 'uniswap/src/test/fixtures/lib/sdk'
import { currencyId } from 'uniswap/src/utils/currencyId'

/** Mainnet USDC/WETH V3 pool id (same family as pool search hook tests). */
const MOCK_POOL_ID = '0xb4e16d0168e52d35cacd2c6185b44281ec28c9dc'

/** Distinct from {@link MOCK_POOL_ID}; only used to exercise optional `hookAddress` persistence. */
const MOCK_HOOK_ADDRESS = '0x0000000000000000000000000000000000000001'

/** Stable per-row pool ids for list keys (`SearchModalList` pool key includes `poolId`). */
function trendingPoolIdForIndex(index: number): string {
  if (index < 0 || index > 0xff) {
    throw new RangeError('getMockTrendingPoolsSection: index must be 0..255')
  }
  return `${MOCK_POOL_ID.slice(0, -2)}${index.toString(16).padStart(2, '0')}`
}

export const MOCK_POOL_OPTION_ITEM: PoolOption = {
  type: OnchainItemListOptionType.Pool,
  poolId: MOCK_POOL_ID,
  chainId: UniverseChainId.Mainnet,
  token0CurrencyInfo: buildCurrencyInfo({
    currency: USDC,
    currencyId: currencyId(USDC),
    logoUrl: null,
  }),
  token1CurrencyInfo: buildCurrencyInfo({
    currency: WETH,
    currencyId: currencyId(WETH),
    logoUrl: null,
  }),
  protocolVersion: ProtocolVersion.V3,
  feeTier: 3000,
  token0Symbol: 'USDC',
  token1Symbol: 'WETH',
  hookAddress: MOCK_HOOK_ADDRESS,
}

export function getMockTrendingPoolsSection(
  numberOfResults = 15,
): OnchainItemSection<PoolOption>[] {
  return [
    {
      sectionKey: OnchainItemSectionName.TrendingPools,
      data: Array.from({ length: numberOfResults }, (_, index) => ({
        ...MOCK_POOL_OPTION_ITEM,
        poolId: trendingPoolIdForIndex(index),
      })),
    },
  ]
}
