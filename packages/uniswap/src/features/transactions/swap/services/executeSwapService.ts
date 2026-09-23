import { PresetPercentage } from 'uniswap/src/components/CurrencyInputPanel/PresetAmountButton'
import { useAccountMeta } from 'uniswap/src/contexts/UniswapContext'
import { AccountType, SignerMnemonicAccountMeta } from 'uniswap/src/features/accounts/types'
import { useSwapTxContext } from 'uniswap/src/features/transactions/swap/contexts/SwapTxContext'
import { recordSwapE2eDiagnostic } from 'uniswap/src/features/transactions/swap/services/swapE2eDiagnostics'
import { DerivedSwapInfo } from 'uniswap/src/features/transactions/swap/types/derivedSwapInfo'
import {
  SwapCallback,
  SwapCallbackParams,
} from 'uniswap/src/features/transactions/swap/types/swapCallback'
import {
  SwapTxAndGasInfo,
  ValidatedSwapTxContext,
  isValidSwapTxContext,
} from 'uniswap/src/features/transactions/swap/types/swapTxAndGasInfo'
import {
  WrapCallback,
  WrapCallbackParams,
} from 'uniswap/src/features/transactions/swap/types/wrapCallback'
import { isUniswapX } from 'uniswap/src/features/transactions/swap/utils/routing'
import { CurrencyField } from 'uniswap/src/types/currency'

type ExecuteSwapInput = {
  currencyInAmountUSD: SwapCallbackParams['currencyInAmountUSD']
  currencyOutAmountUSD: SwapCallbackParams['currencyOutAmountUSD']
  isAutoSlippage: SwapCallbackParams['isAutoSlippage']
  txId: SwapCallbackParams['txId']
}

type ExecuteWrapInput = {
  inputCurrencyAmount?: WrapCallbackParams['inputCurrencyAmount']
  txId: WrapCallbackParams['txId']
  wrapType?: WrapCallbackParams['wrapType']
}

type ExecuteSwap = () => void

export interface ExecuteSwapService {
  executeSwap: ExecuteSwap
}

export type GetExecuteSwapService = (ctx: {
  onSuccess: () => void
  onFailure: () => void
  onPending: () => void
  setCurrentStep: SwapCallbackParams['setCurrentStep']
  setSteps: SwapCallbackParams['setSteps']
  getSwapTxContext: () => SwapTxAndGasInfo
}) => ExecuteSwapService

function getExecuteSwapValidationError(
  account: ReturnType<typeof useAccountMeta> | undefined,
  swapTxContext: SwapTxAndGasInfo | undefined,
): Error | undefined {
  if (!account) {
    return new Error('Execute swap blocked: wallet not connected')
  }
  if (!swapTxContext) {
    return new Error('Execute swap blocked: missing swap transaction context')
  }
  if (account.type !== AccountType.SignerMnemonic) {
    return new Error(`Execute swap blocked: unsupported account type ${account.type}`)
  }
  if (!isValidSwapTxContext(swapTxContext)) {
    return new Error('Execute swap blocked: invalid swap transaction context')
  }
  return undefined
}

export function createExecuteSwapService(ctx: {
  getAccount?: () => ReturnType<typeof useAccountMeta>
  getSwapTxContext?: () => ReturnType<typeof useSwapTxContext>
  getDerivedSwapInfo: () => DerivedSwapInfo
  getTxSettings: () => { customSlippageTolerance?: number }
  getIsFiatMode?: () => boolean
  getPresetInfo: () => {
    presetPercentage: PresetPercentage | undefined
    preselectAsset: boolean | undefined
  }
  onSuccess: () => void
  onFailure: (error?: Error) => void
  onPending: () => void
  setCurrentStep: SwapCallbackParams['setCurrentStep']
  setSteps: SwapCallbackParams['setSteps']
  swapCallback: SwapCallback
  wrapCallback: WrapCallback
}): { executeSwap: ExecuteSwap } {
  function executeSwap(input: ExecuteSwapInput): void {
    const swapTxContext = ctx.getSwapTxContext?.()
    const account = ctx.getAccount?.()
    const validationError = getExecuteSwapValidationError(account, swapTxContext)
    if (validationError || !account || !swapTxContext || !isValidSwapTxContext(swapTxContext)) {
      const error =
        validationError ?? new Error('Execute swap blocked: invalid swap transaction context')
      recordSwapE2eDiagnostic('executeSwapService.validationFailed', {
        message: error.message,
        hasAccount: Boolean(account),
        accountType: account?.type ?? null,
        hasSwapTxContext: Boolean(swapTxContext),
        hasApproveTxRequest: Boolean(swapTxContext?.approveTxRequest),
        routing: swapTxContext?.routing ?? null,
      })
      ctx.onFailure(error)
      return
    }
    const validatedSwapTxContext: ValidatedSwapTxContext = swapTxContext
    const validatedAccount = account as SignerMnemonicAccountMeta
    const { presetPercentage, preselectAsset } = ctx.getPresetInfo()

    ctx.swapCallback({
      // input
      txId: input.txId,
      currencyInAmountUSD: input.currencyInAmountUSD,
      currencyOutAmountUSD: input.currencyOutAmountUSD,
      isAutoSlippage: input.isAutoSlippage,
      // ctx
      isFiatInputMode: ctx.getIsFiatMode?.(),
      account: validatedAccount,
      swapTxContext: validatedSwapTxContext,
      getSwapTxContext: ctx.getSwapTxContext,
      presetPercentage,
      preselectAsset,
      onSuccess: ctx.onSuccess,
      onFailure: ctx.onFailure,
      onPending: ctx.onPending,
      setCurrentStep: ctx.setCurrentStep,
      setSteps: ctx.setSteps,
    })
  }

  function executeWrap(input: ExecuteWrapInput): void {
    const account = ctx.getAccount?.()
    const swapTxContext = ctx.getSwapTxContext?.()

    // validate that the account and swapTxContext are defined
    if (!account || !swapTxContext) {
      return
    }

    const txRequest = isUniswapX(swapTxContext) ? undefined : swapTxContext.txRequests?.[0]

    if (!txRequest || !input.inputCurrencyAmount || !input.wrapType) {
      return
    }

    ctx.wrapCallback({
      // input
      inputCurrencyAmount: input.inputCurrencyAmount,
      txRequest,
      txId: input.txId,
      wrapType: input.wrapType,
      // ctx
      account,
      gasEstimates: swapTxContext.gasFeeEstimation.wrapEstimates,
      onSuccess: ctx.onSuccess,
      onFailure: ctx.onFailure,
    })
  }

  // Our unified interface - determines which operation to execute
  return {
    executeSwap: (): void => {
      const { currencyAmounts, currencyAmountsUSDValue, txId, wrapType } = ctx.getDerivedSwapInfo()
      const { customSlippageTolerance } = ctx.getTxSettings()
      if (wrapType) {
        executeWrap({
          txId,
          wrapType,
          inputCurrencyAmount: currencyAmounts.input ?? undefined,
        })
      } else {
        executeSwap({
          txId,
          currencyInAmountUSD: currencyAmountsUSDValue[CurrencyField.INPUT] ?? undefined,
          currencyOutAmountUSD: currencyAmountsUSDValue[CurrencyField.OUTPUT] ?? undefined,
          isAutoSlippage: !customSlippageTolerance,
        })
      }
    },
  }
}
