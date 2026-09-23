import { createFetchGasFee } from 'uniswap/src/data/apiClients/uniswapApi/UniswapApiClient'
import { GasStrategy } from 'uniswap/src/data/tradingApi/types'
import { GasFeeData, GasFeeResult } from 'uniswap/src/features/gas/types'
import { getWrapTransactionRequest } from 'uniswap/src/features/transactions/swap/contexts/hooks/useWrapTransactionRequest'
import { getWrapFallbackFeeWeiEstimate } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/constants'
import { SwapTxAndGasInfoService } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/swapTxAndGasInfoService'
import {
  getWrapTxAndGasInfo,
  processWrapResponse,
} from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/utils'
import type { WrapTrade } from 'uniswap/src/features/transactions/swap/types/wrapTrade'
import { isWrapTrade } from 'uniswap/src/features/transactions/swap/types/wrapTrade'
import { tryCatch } from 'utilities/src/errors'

interface WrapTxAndGasInfoServiceContext {
  activeGasStrategy: GasStrategy
  shadowGasStrategies: GasStrategy[]
}

/**
 * Wrap / unwrap gas + tx — uses `WrapTrade` for routing/discriminant; amounts come from `derivedSwapInfo`.
 */
export function createWrapTxAndGasInfoService(
  ctx: WrapTxAndGasInfoServiceContext,
): SwapTxAndGasInfoService<WrapTrade> {
  const { activeGasStrategy, shadowGasStrategies } = ctx
  const fetchGasFee = createFetchGasFee({ activeGasStrategy, shadowGasStrategies })

  const service: SwapTxAndGasInfoService<WrapTrade> = {
    async getSwapTxAndGasInfo({ account, derivedSwapInfo, trade }) {
      if (!isWrapTrade(trade)) {
        throw new Error('Wrap trade expected')
      }

      const currencyAmountIn = derivedSwapInfo.currencyAmounts.input
      const from = account?.address

      if (!currencyAmountIn) {
        throw new Error('Currency amount in is required')
      }

      const wrapTxRequest = await getWrapTransactionRequest({ currencyAmountIn, from })

      const fallbackGasLimit = getWrapFallbackFeeWeiEstimate(derivedSwapInfo.chainId)
      const { data: gasFeeData, error } = await tryCatch<GasFeeData>(
        fetchGasFee({ tx: wrapTxRequest, fallbackGasLimit }),
      )
      const gasFeeResult: GasFeeResult = { ...gasFeeData, error, isLoading: false }

      const swapTxInfo = processWrapResponse({ gasFeeResult, wrapTxRequest })

      return getWrapTxAndGasInfo({ swapTxInfo, trade })
    },
  }

  return service
}
