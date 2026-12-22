import { UniverseChainId } from 'uniswap/src/features/chains/types'

import { FormattedUniswapXGasFeeInfo, GasFeeResult } from 'uniswap/src/features/gas/types'

/**
 * Service-based swap tx+gas — product-facing flags (no React Query types required).
 *
 * Prefer **`useSwapTxGasQueryMeta()`** or **`useDebouncedGasInfo().swapTxGasQueryMeta`** for UI.
 * For raw TanStack state (`data`, `isFetching`, `isPlaceholderData`, `fetchStatus`, …), use **`useSwapTxAndGasInfoQuery()`**.
 */
export type SwapTxGasQueryMeta = {
  /** TanStack Query: last successful `data` kept as placeholder (e.g. disabled query or key change). */
  isPlaceholderData: boolean
  /** Same-trade refetch: showing previous gas from `usePrevious` while `data` is still undefined. */
  isHookPlaceholderData: boolean
  /** No `Trade` yet and no prior success — skeleton gas row. */
  isSwapTxGasSkeleton: boolean
}

export type GasInfo = {
  gasFee: GasFeeResult
  fiatPriceFormatted?: string
  uniswapXGasFeeInfo?: FormattedUniswapXGasFeeInfo
  isHighRelativeToValue: boolean
  isLoading: boolean
  chainId: UniverseChainId
  /** From `useSwapTxGasQueryMeta()` when service-based swap tx+gas is enabled; mirrors that hook’s return shape. */
  swapTxGasQueryMeta?: SwapTxGasQueryMeta
}
