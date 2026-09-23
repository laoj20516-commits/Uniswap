import type { Token } from '@uniswap/sdk-core'
import { getNativeAddress } from 'uniswap/src/constants/addresses'
import { AssetType, type CurrencyAsset } from 'uniswap/src/entities/assets'
import type { UniverseChainId } from 'uniswap/src/features/chains/types'

/** Maps an SDK {@link Token} to a {@link CurrencyAsset} for swap / selector tests. */
export function createCurrencyTradeableAsset(token: Token): CurrencyAsset {
  return {
    address: token.address as Address,
    chainId: token.chainId as UniverseChainId,
    type: AssetType.Currency,
  }
}

/** Native currency {@link CurrencyAsset} — matches {@link getDefaultInputCurrency} in swapFormDefaults. */
export function createNativeCurrencyTradeableAsset(chainId: UniverseChainId): CurrencyAsset {
  return {
    address: getNativeAddress(chainId) as Address,
    chainId,
    type: AssetType.Currency,
  }
}
