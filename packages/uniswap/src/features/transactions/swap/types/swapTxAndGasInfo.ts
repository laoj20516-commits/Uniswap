import { Routing, CreateSwapRequest } from "uniswap/src/data/tradingApi/__generated__/index"
import { GasFeeResult, ValidatedGasFeeResult, validateGasFeeResult } from "uniswap/src/features/gas/types"
import { BridgeTrade, ClassicTrade, UniswapXTrade } from "uniswap/src/features/transactions/swap/types/trade"
import type { WrapTrade } from "uniswap/src/features/transactions/swap/types/wrapTrade"
import { isBridge, isClassic, isUniswapX } from "uniswap/src/features/transactions/swap/utils/routing"
import { ValidatedPermit, ValidatedTransactionRequest } from "uniswap/src/features/transactions/swap/utils/trade"
import { GasFeeEstimates } from "uniswap/src/features/transactions/types/transactionDetails"
import { isInterface } from "utilities/src/platform"

export type ValidatedSwapTxContext =
  | ValidatedClassicSwapTxAndGasInfo
  | ValidatedUniswapXSwapTxAndGasInfo
  | ValidatedBridgeSwapTxAndGasInfo
  | ValidatedWrapSwapTxAndGasInfo

export function isValidSwapTxContext(swapTxContext: SwapTxAndGasInfo | unknown): swapTxContext is ValidatedSwapTxContext {
  // Validation fn prevents/future-proofs typeguard against illicit casts
  return validateSwapTxContext(swapTxContext) !== undefined
}

export type SwapGasFeeEstimation = {
  swapEstimates?: GasFeeEstimates
  approvalEstimates?: GasFeeEstimates
  wrapEstimates?: GasFeeEstimates
}

export type UniswapXGasBreakdown = {
  classicGasUseEstimateUSD?: string
  approvalCost?: string
  wrapCost?: string
  inputTokenSymbol?: string
}

export interface BaseSwapTxAndGasInfo {
  routing: Routing
  trade?: ClassicTrade | UniswapXTrade | BridgeTrade | WrapTrade
  approveTxRequest: ValidatedTransactionRequest | undefined
  revocationTxRequest: ValidatedTransactionRequest | undefined
  gasFee: GasFeeResult
  gasFeeEstimation: SwapGasFeeEstimation
}

export enum PermitMethod {
  Transaction = 'Transaction',
  TypedData = 'TypedData',
}

export type PermitTransaction = {
  method: PermitMethod.Transaction
  txRequest: ValidatedTransactionRequest
}

export type PermitTypedData = {
  method: PermitMethod.TypedData
  typedData: ValidatedPermit
}

export type PopulatedTransactionRequestArray = [ValidatedTransactionRequest, ...ValidatedTransactionRequest[]]
export interface ClassicSwapTxAndGasInfo extends BaseSwapTxAndGasInfo {
  routing: Routing.CLASSIC
  trade?: ClassicTrade
  permit: PermitTransaction | PermitTypedData | undefined
  swapRequestArgs: CreateSwapRequest | undefined
  /**
   * `unsigned` is true if `txRequest` is undefined due to a permit signature needing to be signed first.
   * This occurs on interface where the user must be prompted to sign a permit before txRequest can be fetched.
  */
  unsigned: boolean
  txRequests: PopulatedTransactionRequestArray | undefined
  /**
   * When true, instructions came from `/v1/swap_5792` — always use `wallet_sendCalls`
   * even if `txRequests.length === 1` (Permit2 already approved).
   * Always set by classic builders (`getClassicSwapTxAndGasInfo` / fallback) via `Boolean(...)`.
   */
  atomicBatch: boolean
}

export interface UniswapXSwapTxAndGasInfo extends BaseSwapTxAndGasInfo {
  routing: Routing.DUTCH_V2 | Routing.DUTCH_V3 | Routing.PRIORITY
  trade: UniswapXTrade
  permit: PermitTypedData | undefined
  wrapTxRequest: ValidatedTransactionRequest | undefined
  gasFeeBreakdown: UniswapXGasBreakdown
}

export interface BridgeSwapTxAndGasInfo extends BaseSwapTxAndGasInfo {
  routing: Routing.BRIDGE
  trade: BridgeTrade
  txRequests: PopulatedTransactionRequestArray | undefined
}

/** Wrap / unwrap — on-chain only, no Trading API swap quote */
export interface WrapSwapTxAndGasInfo extends BaseSwapTxAndGasInfo {
  routing: Routing.WRAP | Routing.UNWRAP
  trade: WrapTrade
  approveTxRequest: undefined
  revocationTxRequest: undefined
  swapRequestArgs: undefined
  permit: undefined
  unsigned: false
  txRequests: PopulatedTransactionRequestArray | undefined
}

export type SwapTxAndGasInfo =
  | ClassicSwapTxAndGasInfo
  | UniswapXSwapTxAndGasInfo
  | BridgeSwapTxAndGasInfo
  | WrapSwapTxAndGasInfo

interface BaseRequiredSwapTxContextFields {
  gasFee: ValidatedGasFeeResult
}

export type ValidatedClassicSwapTxAndGasInfo = Required<ClassicSwapTxAndGasInfo> & BaseRequiredSwapTxContextFields & ({
  unsigned: true
  permit: PermitTypedData
  txRequests: undefined
} | {
  unsigned: false
  permit: PermitTransaction | undefined
  txRequests: PopulatedTransactionRequestArray
})

export type ValidatedBridgeSwapTxAndGasInfo = Required<BridgeSwapTxAndGasInfo> & BaseRequiredSwapTxContextFields & ({
  txRequests: PopulatedTransactionRequestArray
})

export type ValidatedUniswapXSwapTxAndGasInfo = Required<UniswapXSwapTxAndGasInfo> & BaseRequiredSwapTxContextFields & {
  // Permit should always be defined for UniswapX orders
  permit: PermitTypedData
}

export type ValidatedWrapSwapTxAndGasInfo = Required<WrapSwapTxAndGasInfo> & BaseRequiredSwapTxContextFields & {
  txRequests: PopulatedTransactionRequestArray
}

function validateClassicSwapTxSegment(
  classicCtx: ClassicSwapTxAndGasInfo,
  gasFee: ValidatedGasFeeResult,
): ValidatedClassicSwapTxAndGasInfo | undefined {
  const { trade, unsigned, permit, txRequests } = classicCtx

  if (unsigned) {
    const permitTyped = permit as PermitTypedData | undefined
    if (!isInterface || !permitTyped || permitTyped.method !== PermitMethod.TypedData) {
      return undefined
    }
    if (!trade) {
      return undefined
    }
    return { ...classicCtx, trade, gasFee, unsigned, txRequests: undefined, permit: permitTyped }
  }

  if (txRequests) {
    if (!trade) {
      return undefined
    }
    return { ...classicCtx, trade, gasFee, unsigned, txRequests, permit: undefined }
  }

  return undefined
}

function validateSwapTxContext(swapTxContext: SwapTxAndGasInfo | unknown): ValidatedSwapTxContext | undefined {
  if (!isSwapTx(swapTxContext)) {
    return undefined
  }

  const gasFee = validateGasFeeResult(swapTxContext.gasFee)
  if (!gasFee) {
    return undefined
  }

  if (swapTxContext.trade) {
    if (isClassic(swapTxContext)) {
      const classicResult = validateClassicSwapTxSegment(swapTxContext as ClassicSwapTxAndGasInfo, gasFee)
      if (classicResult) {
        return classicResult
      }
    } else if (isBridge(swapTxContext)) {
      const bridgeCtx = swapTxContext as BridgeSwapTxAndGasInfo
      const { trade, txRequests } = bridgeCtx
      if (txRequests && trade) {
        return { ...bridgeCtx, trade, gasFee, txRequests }
      }
    } else if (isUniswapX(swapTxContext)) {
      const uniswapXCtx = swapTxContext as UniswapXSwapTxAndGasInfo
      const { trade, permit } = uniswapXCtx
      if (permit && trade) {
        return { ...uniswapXCtx, trade, gasFee, permit }
      }
    } else if (
      (swapTxContext.routing === Routing.WRAP || swapTxContext.routing === Routing.UNWRAP) &&
      swapTxContext.txRequests &&
      swapTxContext.trade
    ) {
      const wrapCtx = swapTxContext as WrapSwapTxAndGasInfo
      const { trade, txRequests } = wrapCtx
      if (!txRequests || !trade) {
        return undefined
      }
      return { ...wrapCtx, trade, gasFee, txRequests }
    }
  }
  return undefined
}

function isSwapTx(swapTxContext: unknown): swapTxContext is SwapTxAndGasInfo {
  return typeof swapTxContext === 'object' && swapTxContext !== null && 'trade' in swapTxContext && 'routing' in swapTxContext;
}
