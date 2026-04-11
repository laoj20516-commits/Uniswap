import { TokenOption } from 'uniswap/src/components/lists/items/types'
import { PortfolioBalance } from 'uniswap/src/features/dataApi/types'

/** Reconstruct `PortfolioBalance` for cache/visibility updates when `TokenOption` was spread from portfolio data. */
export function tokenOptionToPortfolioBalance(option: TokenOption): PortfolioBalance | undefined {
  if (!option.cacheId || !option.id) {
    return undefined
  }

  return {
    id: option.id,
    cacheId: option.cacheId,
    quantity: option.quantity ?? 0,
    balanceUSD: option.balanceUSD,
    currencyInfo: option.currencyInfo,
    relativeChange24: option.relativeChange24,
    isHidden: option.isHidden,
  }
}
