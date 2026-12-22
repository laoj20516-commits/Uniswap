import { Currency, CurrencyAmount, Token } from '@uniswap/sdk-core'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { UniverseChainId, isUniverseChainId } from 'uniswap/src/features/chains/types'
import { toTradingApiSupportedChainId } from 'uniswap/src/features/transactions/swap/utils/tradingApi'
import { areCurrencyIdsEqual, currencyId } from 'uniswap/src/utils/currencyId'

const UNIVERSE_CHAIN_IDS: UniverseChainId[] = Object.values(UniverseChainId).filter(
  (v): v is UniverseChainId => typeof v === 'number',
)

/**
 * Opt-out list for chains that have `chainInfo` + Trading API `ChainId` but must not use
 * `useTrade` USD spot quotes (empty by default; add here only when product confirms no quote path).
 */
export const CHAINS_WITHOUT_USD_SPOT_VIA_TRADING_API: ReadonlySet<UniverseChainId> = new Set()

/** Spot-price quote size + stablecoin token — single source: `getChainInfo().spotPriceStablecoinAmount`. */
export function getSpotPriceStablecoinAmount(chainId: UniverseChainId): CurrencyAmount<Token> {
  return getChainInfo(chainId).spotPriceStablecoinAmount
}

/** Back-compat map for portfolio / fiat sync helpers that index by `UniverseChainId`. */
export const STABLECOIN_AMOUNT_OUT: Record<
  UniverseChainId,
  CurrencyAmount<Token>
> = Object.fromEntries(
  UNIVERSE_CHAIN_IDS.map((id) => [id, getSpotPriceStablecoinAmount(id)]),
) as Record<UniverseChainId, CurrencyAmount<Token>>

/** Matches web `useStablecoinPrice`: `currency.wrapped.equals(stablecoin)`, with `currencyId` fallback. */
export function isCurrencySpotPriceStablecoin(currency: Currency, stablecoin: Currency): boolean {
  try {
    if (currency.wrapped.equals(stablecoin)) {
      return true
    }
  } catch {
    // Non-EVM natives may not wrap like ERC20; fall back to currency id comparison.
  }
  return areCurrencyIdsEqual(currencyId(currency), currencyId(stablecoin))
}

export function canFetchUsdSpotPriceViaTradingApi(chainId: number | undefined): boolean {
  if (!isUniverseChainId(chainId)) {
    return false
  }
  if (CHAINS_WITHOUT_USD_SPOT_VIA_TRADING_API.has(chainId)) {
    return false
  }
  return toTradingApiSupportedChainId(chainId) !== undefined
}
