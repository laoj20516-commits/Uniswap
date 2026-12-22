import { QueryClient, useQueryClient } from '@tanstack/react-query'
import { Currency } from '@uniswap/sdk-core'
import { useCallback, useMemo } from 'react'
import { getCommonBase } from 'uniswap/src/constants/routing'
import { DAI, UNI, USDC_MAINNET, USDT, WBTC, nativeOnChain } from 'uniswap/src/constants/tokens'
import { getSwappableTokensQueryData } from 'uniswap/src/data/apiClients/tradingApi/useTradingApiSwappableTokensQuery'
import { ChainId, GetSwappableTokensResponse } from 'uniswap/src/data/tradingApi/__generated__'
import { AssetType, TradeableAsset } from 'uniswap/src/entities/assets'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useTokenProjects } from 'uniswap/src/features/dataApi/tokenProjects'
import { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { useTransactionModalContext } from 'uniswap/src/features/transactions/components/TransactionModal/TransactionModalContext'
import {
  SwapFormState,
  useSwapFormContext,
} from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import { getShouldResetExactAmountToken } from 'uniswap/src/features/transactions/swap/form/body/utils'
import { maybeLogFirstSwapAction } from 'uniswap/src/features/transactions/swap/utils/maybeLogFirstSwapAction'
import {
  getTokenAddressFromChainForTradingApi,
  toTradingApiSupportedChainId,
} from 'uniswap/src/features/transactions/swap/utils/tradingApi'
import { CurrencyField } from 'uniswap/src/types/currency'
import { areAddressesEqual } from 'uniswap/src/utils/addresses'
import {
  areCurrencyIdsEqual,
  currencyAddress,
  currencyId,
  isNativeCurrencyAddress,
} from 'uniswap/src/utils/currencyId'
import { useValueAsRef } from 'utilities/src/react/useValueAsRef'
import { useTrace } from 'utilities/src/telemetry/trace/TraceContext'

export function useOnSelectCurrency({
  onSelect,
}: {
  onSelect?: () => void
}): ({
  currency,
  field,
  forceIsBridgePair,
  isPreselectedAsset,
}: {
  currency: Currency
  field: CurrencyField
  forceIsBridgePair: boolean
  isPreselectedAsset: boolean
}) => void {
  const { onCurrencyChange } = useTransactionModalContext()
  const swapContext = useSwapFormContext()

  const traceRef = useValueAsRef(useTrace())
  const swapContextRef = useValueAsRef(swapContext)

  const { updateSwapForm, output, input } = swapContext

  const inputCurrencyIds = useMemo(() => (input ? [currencyId(input)] : []), [input])
  const inputTokenProjects = useTokenProjects(inputCurrencyIds)
  const outputCurrencyIds = useMemo(() => (output ? [currencyId(output)] : []), [output])
  const outputTokenProjects = useTokenProjects(outputCurrencyIds)

  const queryClient = useQueryClient()

  return useCallback(
     
    ({
      currency,
      field,
      forceIsBridgePair,
      isPreselectedAsset,
    }: {
      currency: Currency
      field: CurrencyField
      forceIsBridgePair: boolean
      isPreselectedAsset: boolean
    }) => {
      const swapCtx = swapContextRef.current

      const tradeableAsset: TradeableAsset = {
        address: currencyAddress(currency) as Address,
        chainId: currency.chainId,
        type: AssetType.Currency,
      }

      const newState: Partial<SwapFormState> = {}

      if (field === CurrencyField.OUTPUT) {
        newState.preselectAsset = isPreselectedAsset
      }

      const otherField = field === CurrencyField.INPUT ? CurrencyField.OUTPUT : CurrencyField.INPUT
      const otherFieldTradeableAsset =
        field === CurrencyField.INPUT ? swapCtx.output : swapCtx.input

      const otherFieldTokenProjects =
        otherField === CurrencyField.INPUT ? inputTokenProjects : outputTokenProjects

      const isBridgePair =
        // `forceIsBridgePair` means the user explicitly selected a bridge pair.
        forceIsBridgePair ||
        (tradeableAsset && otherFieldTradeableAsset
          ? checkIsBridgePair({
              queryClient,
              input: field === CurrencyField.INPUT ? tradeableAsset : otherFieldTradeableAsset,
              output: field === CurrencyField.OUTPUT ? tradeableAsset : otherFieldTradeableAsset,
            })
          : false)

      // swap order if tokens are the same
      if (
        otherFieldTradeableAsset &&
        areCurrencyIdsEqual(currencyId(currency), currencyId(otherFieldTradeableAsset))
      ) {
        const previouslySelectedTradableAsset =
          field === CurrencyField.INPUT ? swapCtx.input : swapCtx.output
        // Given that we're swapping the order of tokens, we should also swap the `exactCurrencyField` and update the `focusOnCurrencyField` to make sure the correct input field is focused.
        newState.exactCurrencyField =
          swapCtx.exactCurrencyField === CurrencyField.INPUT
            ? CurrencyField.OUTPUT
            : CurrencyField.INPUT
        newState.focusOnCurrencyField = newState.exactCurrencyField
        newState[otherField] = previouslySelectedTradableAsset
      } else if (
        otherFieldTradeableAsset &&
        currency.chainId !== otherFieldTradeableAsset.chainId &&
        !isBridgePair
      ) {
        const otherCurrencyInNewChain = findPeerTokenProjectOnChain(
          otherFieldTokenProjects?.data,
          currency.chainId,
        )

        // if new token chain changes, try to find the other token's match on the new chain
        const otherTradeableAssetInNewChain: TradeableAsset | undefined =
          otherCurrencyInNewChain && {
            address: currencyAddress(otherCurrencyInNewChain.currency) as Address,
            chainId: otherCurrencyInNewChain.currency.chainId,
            type: AssetType.Currency,
          }

        newState[otherField] =
          otherTradeableAssetInNewChain &&
          otherCurrencyInNewChain &&
          !areCurrencyIdsEqual(currencyId(currency), otherCurrencyInNewChain.currencyId)
            ? otherTradeableAssetInNewChain
            : undefined
      }

      if (!isBridgePair) {
        swapCtx.filteredChainIds[CurrencyField.INPUT] = currency.chainId
        swapCtx.filteredChainIds[CurrencyField.OUTPUT] = currency.chainId

        newState.filteredChainIds = swapCtx.filteredChainIds
      }

      newState[field] = tradeableAsset

      if (getShouldResetExactAmountToken(swapCtx, newState)) {
        newState.exactAmountToken = ''
        newState.exactAmountFiat = ''
      }

      // WEB-6230: use the swap form's other-field asset (after updates), not a peer lookup on the
      // newly selected token's chain (that mis-resolves TDP bridge pairs, e.g. mainnet ETH → Unichain ETH).
      const currencyState = buildOnCurrencyChangeState({
        field,
        selectedCurrency: currency,
        newState,
        otherFieldTradeableAsset,
        inputTokenProjects: inputTokenProjects?.data,
        outputTokenProjects: outputTokenProjects?.data,
      })

      onSelect?.()
      updateSwapForm(newState)
      maybeLogFirstSwapAction(traceRef.current)
      onCurrencyChange?.(currencyState, isBridgePair)
    },
    // We want to be very careful about how often this function is re-created because it causes the entire token selector list to re-render.
    // This is why we use `swapContextRef` so that we can access the latest swap context without causing a re-render.
    // Do not add new dependencies to this function unless you are sure this won't degrade perf.
    [
      swapContextRef,
      inputTokenProjects,
      outputTokenProjects,
      queryClient,
      onSelect,
      updateSwapForm,
      traceRef,
      onCurrencyChange,
    ],
  )
}

/**
 * Checks if the newly selected input/output token is bridgeable.
 * We want this to be a synchronous check, so it assumes we've called `usePrefetchSwappableTokens` for whichever token had been selected first.
 */
function checkIsBridgePair({
  queryClient,
  input,
  output,
}: {
  queryClient: QueryClient
  input: TradeableAsset
  output: TradeableAsset
}): boolean {
  if (input.chainId === output.chainId) {
    return false
  }

  const tokenIn = getTokenAddressFromChainForTradingApi(input.address, input.chainId)
  const tokenInChainId = toTradingApiSupportedChainId(input.chainId)
  const tokenOut = getTokenAddressFromChainForTradingApi(output.address, output.chainId)
  const tokenOutChainId = toTradingApiSupportedChainId(output.chainId)

  if (!tokenIn || !tokenInChainId || !tokenOut || !tokenOutChainId) {
    return false
  }

  // We assume that if you can swap A for B, then you can also swap B for A,
  // so we check both directions and return true if we have data for either direction.
  // We can guarantee that one of the 2 directions will already be cached (whichever token was selected first).

  const inputBridgePairs = getSwappableTokensQueryData({
    params: { tokenIn: tokenIn as Address, tokenInChainId },
    queryClient,
  })

  const outputBridgePairs = getSwappableTokensQueryData({
    params: { tokenIn: tokenOut as Address, tokenInChainId: tokenOutChainId },
    queryClient,
  })

  const inputHasMatchingBridgeToken =
    !!inputBridgePairs &&
    hasMatchingBridgeToken({
      bridgePairs: inputBridgePairs,
      tokenAddress: tokenOut as Address,
      tokenChainId: tokenOutChainId,
    })

  const outputHasMatchingBridgeToken =
    !!outputBridgePairs &&
    hasMatchingBridgeToken({
      bridgePairs: outputBridgePairs,
      tokenAddress: tokenIn as Address,
      tokenChainId: tokenInChainId,
    })

  return inputHasMatchingBridgeToken || outputHasMatchingBridgeToken
}

/** Mainnet canonical ERC20 addresses must not be reused as L2 tokenProjects matches (GQL cross-chain noise). */
export const MAINNET_CANONICAL_ERC20_LOWER = new Set(
  [USDC_MAINNET, USDT, DAI, WBTC].map((t) => t.address.toLowerCase()),
)

export function isInvalidCrossChainTokenProject(currency: Currency): boolean {
  if (currency.isNative || currency.chainId === UniverseChainId.Mainnet || !currency.isToken) {
    return false
  }
  return MAINNET_CANONICAL_ERC20_LOWER.has(currency.wrapped.address.toLowerCase())
}

/** Resolve a swap-form {@link TradeableAsset} to a {@link Currency} for TDP `onCurrencyChange`. */
export function currencyFromTradeableAsset(
  tradeableAsset: TradeableAsset | undefined,
  tokenProjectsOnAssetChain?: CurrencyInfo[],
): Currency | undefined {
  if (!tradeableAsset) {
    return undefined
  }

  const { chainId, address } = tradeableAsset
  const commonBase = getCommonBase(chainId, isNativeCurrencyAddress(chainId, address), address)
  if (commonBase) {
    return commonBase.currency
  }

  if (isNativeCurrencyAddress(chainId, address)) {
    return nativeOnChain(chainId)
  }

  const knownCurrency = findKnownCurrencyFromTradeableAsset(tradeableAsset)
  if (knownCurrency) {
    return knownCurrency
  }

  return findPeerTokenProjectOnChain(tokenProjectsOnAssetChain, chainId)?.currency
}

/** First-class tokens missing from {@link getCommonBase} (e.g. UNI on mainnet TDP). */
function findKnownCurrencyFromTradeableAsset(tradeableAsset: TradeableAsset): Currency | undefined {
  if (tradeableAsset.type !== AssetType.Currency) {
    return undefined
  }

  const uniForChain = UNI[tradeableAsset.chainId as keyof typeof UNI]
  if (uniForChain && areAddressesEqual(uniForChain.address as Address, tradeableAsset.address)) {
    return uniForChain
  }

  return undefined
}

/** Build `{ inputCurrency, outputCurrency }` passed to TDP `onCurrencyChange`. */
export function buildOnCurrencyChangeState({
  field,
  selectedCurrency,
  newState,
  otherFieldTradeableAsset,
  inputTokenProjects,
  outputTokenProjects,
}: {
  field: CurrencyField
  selectedCurrency: Currency
  newState: Partial<SwapFormState>
  otherFieldTradeableAsset: TradeableAsset | undefined
  inputTokenProjects?: CurrencyInfo[]
  outputTokenProjects?: CurrencyInfo[]
}): { inputCurrency?: Currency; outputCurrency?: Currency } {
  const otherField = field === CurrencyField.INPUT ? CurrencyField.OUTPUT : CurrencyField.INPUT
  const otherTradeableAsset = newState[otherField] ?? otherFieldTradeableAsset
  const otherFieldTokenProjects =
    otherField === CurrencyField.INPUT ? inputTokenProjects : outputTokenProjects
  const otherCurrency = currencyFromTradeableAsset(otherTradeableAsset, otherFieldTokenProjects)

  return {
    inputCurrency: field === CurrencyField.INPUT ? selectedCurrency : otherCurrency,
    outputCurrency: field === CurrencyField.OUTPUT ? selectedCurrency : otherCurrency,
  }
}

/** Pick peer token on `targetChainId` from TokenProjects, rejecting mainnet-address-on-L2 entries. */
export function findPeerTokenProjectOnChain(
  projects: CurrencyInfo[] | undefined,
  targetChainId: UniverseChainId,
): CurrencyInfo | undefined {
  return projects?.find(
    (project) =>
      project?.currency.chainId === targetChainId &&
      !isInvalidCrossChainTokenProject(project.currency),
  )
}

function hasMatchingBridgeToken({
  bridgePairs,
  tokenAddress,
  tokenChainId,
}: {
  bridgePairs: GetSwappableTokensResponse
  tokenAddress: Address
  tokenChainId: ChainId
}): boolean {
  return !!bridgePairs.tokens.find(
    (token) =>
      areAddressesEqual(token.address as Address, tokenAddress) && token.chainId === tokenChainId,
  )
}
