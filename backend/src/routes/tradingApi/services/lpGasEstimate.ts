/**
 * LP TransactionRequest gas — aligned with swapService always attaching `gasLimit` so
 * wallet `sendTransaction` does not re-run browser `eth_estimateGas` through `/api/rpc`.
 *
 * Official Trading API returns a broadcast-ready `TransactionRequest` (optional gas fields).
 * Local swap always sets `gasLimit` from SOR / estimate; LP previously omitted it, which
 * forced client estimateGas (trace: LIQUIDITY_SAGA_FAILED after Permit2 on mint).
 *
 * Live estimate uses `generateGasEstimates` `'swap'` style (passes `value` for native mint).
 * Local Anvil uses the same skip as approval/classic quote (`shouldAttemptLiveEstimateGas`) and
 * attaches inflated fallback `gasLimit` immediately — fork estimateGas often times out under E2E load.
 */

import { BigNumber } from '@ethersproject/bignumber'
import { getLogger } from '../../../utils/logger.js'
import type { TransactionRequest, gasFee } from '../../../types/tradingApi.js'
import {
  DEFAULT_GAS_STRATEGY,
  FeeType,
  generateGasEstimates,
  generateGasEstimatesWithBaseGasLimit,
  type GasEstimate,
  type GasStrategy,
} from './gasEstimates.js'
import {
  buildGasEstimatesFromConfiguredBaseLimit,
  shouldAttemptLiveEstimateGas,
  shouldSkipLiveFeeDataRpc,
} from './quoteGasEstimate.js'

/** Conservative floor for V3 NPM / V4 PositionManager create+mint multicall. */
export const DEFAULT_LP_FALLBACK_GAS_UNITS = 1_200_000

export type LpTxGasResult = {
  transaction: TransactionRequest
  gasFee?: gasFee
}

function applyGasEstimateToTransaction(
  transaction: TransactionRequest,
  estimate: GasEstimate,
): TransactionRequest {
  const next: TransactionRequest = {
    ...transaction,
    gasLimit: estimate.gasLimit as TransactionRequest['gasLimit'],
  }

  if (estimate.type === FeeType.EIP1559) {
    next.maxFeePerGas = estimate.maxFeePerGas as TransactionRequest['maxFeePerGas']
    next.maxPriorityFeePerGas =
      estimate.maxPriorityFeePerGas as TransactionRequest['maxPriorityFeePerGas']
  } else {
    next.gasPrice = estimate.gasPrice as TransactionRequest['gasPrice']
  }

  return next
}

async function resolveLpGasEstimates(
  transaction: TransactionRequest,
  fromAddress: string,
  chainId: number,
  gasStrategies: GasStrategy[],
): Promise<GasEstimate[]> {
  // Official local-fork policy (approval/quoteGasEstimate): skip live eth_estimateGas on Anvil.
  if (shouldAttemptLiveEstimateGas(fromAddress)) {
    const live = await generateGasEstimates(
      transaction,
      fromAddress,
      chainId,
      gasStrategies,
      'swap',
    )
    if (live.length > 0) {
      return live
    }
  } else {
    getLogger().debug(
      'lpGasEstimate',
      'resolveLpGasEstimates',
      'Skip eth_estimateGas (probe sender or local RPC); use LP fallback gas units',
      { chainId, fromAddress, baseGasLimit: DEFAULT_LP_FALLBACK_GAS_UNITS },
    )
  }

  if (shouldSkipLiveFeeDataRpc()) {
    return buildGasEstimatesFromConfiguredBaseLimit(
      BigNumber.from(DEFAULT_LP_FALLBACK_GAS_UNITS),
      chainId,
      gasStrategies,
    )
  }

  return generateGasEstimatesWithBaseGasLimit(
    transaction,
    fromAddress,
    chainId,
    gasStrategies,
    BigNumber.from(DEFAULT_LP_FALLBACK_GAS_UNITS),
    'lpService',
  )
}

/**
 * Attach gasLimit (+ fee fields) to an LP `TransactionRequest` for broadcast without client estimateGas.
 */
export async function attachLpTransactionGas(
  transaction: TransactionRequest,
  gasStrategies: GasStrategy[] = [DEFAULT_GAS_STRATEGY],
): Promise<LpTxGasResult> {
  const chainId = Number(transaction.chainId)
  const fromAddress = transaction.from
  if (!fromAddress || !Number.isFinite(chainId)) {
    return { transaction }
  }

  try {
    const estimates = await resolveLpGasEstimates(transaction, fromAddress, chainId, gasStrategies)
    const active = estimates[0]
    if (!active) {
      return { transaction }
    }

    return {
      transaction: applyGasEstimateToTransaction(transaction, active),
      gasFee: active.gasFee as gasFee | undefined,
    }
  } catch (error) {
    getLogger().warn('lpGasEstimate', 'attachLpTransactionGas', 'Failed to attach LP gas; returning calldata without gasLimit', {
      chainId,
      fromAddress,
      error: error instanceof Error ? error.message : String(error),
    })
    return { transaction }
  }
}
