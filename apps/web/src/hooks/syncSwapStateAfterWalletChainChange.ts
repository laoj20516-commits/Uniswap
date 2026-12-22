import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { TradeableAsset } from 'uniswap/src/entities/assets'
import { getDefaultInputCurrency } from 'uniswap/src/features/transactions/swap/contexts/swapFormDefaults'
import { CurrencyField } from 'uniswap/src/types/currency'

function isAssetOnChain(asset: TradeableAsset | undefined, chainId: UniverseChainId): boolean {
  return asset?.chainId === chainId
}

export type WalletChainSwapSyncAction =
  | { kind: 'sync-url-only'; nextParams: URLSearchParams }
  | {
      kind: 'reset-form-and-url'
      nextParams: URLSearchParams
      formUpdate: {
        input: TradeableAsset
        output: undefined
        exactAmountToken: string
        exactAmountFiat: undefined
        exactCurrencyField: CurrencyField.INPUT
        focusOnCurrencyField: CurrencyField.INPUT
        filteredChainIds: Record<string, never>
        isMax: false
      }
    }

/**
 * Pure policy for {@link useSyncSwapStateOnWalletChainChange}: bridge swaps preserve form;
 * same-chain swaps reset when tokens are not on the new wallet chain.
 *
 * When the URL already targets `newChainId` (`?chain=`), the wallet is catching up to the URL
 * ({@link useSyncWalletChainFromSwapUrl}) — never wipe URL currencies (output may still be hydrating).
 */
export function resolveSwapStateAfterWalletChainChange({
  newChainId,
  input,
  output,
  searchParams,
}: {
  newChainId: UniverseChainId
  input?: TradeableAsset
  output?: TradeableAsset
  searchParams: URLSearchParams
}): WalletChainSwapSyncAction {
  const newChainInterfaceName = getChainInfo(newChainId).interfaceName
  const nextParams = new URLSearchParams(searchParams)

  // URL is SoT while wallet follows `?chain=` (connect / URL-param E2E closed loop).
  if (searchParams.get('chain')?.toLowerCase() === newChainInterfaceName.toLowerCase()) {
    return { kind: 'sync-url-only', nextParams }
  }

  const isBridgePair = Boolean(input && output && input.chainId !== output.chainId)

  if (isBridgePair) {
    nextParams.set('chain', newChainInterfaceName)
    return { kind: 'sync-url-only', nextParams }
  }

  if (isAssetOnChain(input, newChainId)) {
    nextParams.set('chain', newChainInterfaceName)
    return { kind: 'sync-url-only', nextParams }
  }

  nextParams.set('chain', newChainInterfaceName)
  nextParams.delete('inputCurrency')
  nextParams.delete('outputCurrency')
  nextParams.delete('value')
  nextParams.delete('field')

  return {
    kind: 'reset-form-and-url',
    nextParams,
    formUpdate: {
      input: getDefaultInputCurrency(newChainId),
      output: undefined,
      exactAmountToken: '',
      exactAmountFiat: undefined,
      exactCurrencyField: CurrencyField.INPUT,
      focusOnCurrencyField: CurrencyField.INPUT,
      filteredChainIds: {},
      isMax: false,
    },
  }
}
