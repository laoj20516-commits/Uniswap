/**
 * Quote / swap gas estimation aligned with smart-order-router `EthEstimateGasSimulator`
 * (DEFAULT_ESTIMATE_MULTIPLIER = 1.2) and routing-api quote `gasUseEstimate` fallbacks.
 *
 * Official order:
 *   1) eth_estimateGas (real wallet; mainnet native uses BEACON deposit as `from` in generateGasEstimates)
 *   2) quote.gasUseEstimate × 1.2 + live getFeeData (probe / unconnected / estimateGas failure)
 *   3) quote.gasPrice + gasUseEstimate legacy fields
 */

import { BigNumber } from '@ethersproject/bignumber'
import { getLogger } from '../../../utils/logger.js'
import { isQuoteProbeSwapperAddress } from '../../../constants/chainAddresses.js'
import type { ClassicQuote, TransactionRequest } from '../../../types/tradingApi.js'
import { isLocalRpcPreferred } from '../../../utils/rpcConfig.js'
import {
  generateGasEstimates,
  generateGasEstimatesWithBaseGasLimit,
  FeeType,
  type GasEstimate,
  type GasStrategy,
} from './gasEstimates.js'

/** @see packages/smart-order-router/src/providers/eth-estimate-gas-provider.ts */
export const SOR_DEFAULT_ESTIMATE_GAS_MULTIPLIER = 1.2

export function inflateGasLimitFromQuoteEstimate(baseGasLimit: BigNumber): BigNumber {
  return baseGasLimit.mul(Math.floor(SOR_DEFAULT_ESTIMATE_GAS_MULTIPLIER * 100)).div(100)
}

export type ClassicGasEstimateMode = 'quotePoll' | 'swapCreate'

/**
 * Whether to call eth_estimateGas before quote-field fallbacks.
 * Skipped for probe/unconnected senders and local Anvil (Permit2 revert on fork).
 */
export function shouldAttemptLiveEstimateGas(fromAddress: string): boolean {
  if (isLocalRpcPreferred()) {
    return false
  }
  if (isQuoteProbeSwapperAddress(fromAddress)) {
    return false
  }
  return true
}

/**
 * Local Anvil: skip fork RPC `getFeeData` / `getGasPrice` in gas estimate pipeline.
 * Production still uses live fee data in step 2 (`generateGasEstimatesWithBaseGasLimit`).
 */
export function shouldSkipLiveFeeDataRpc(): boolean {
  return isLocalRpcPreferred()
}

/**
 * Build legacy gasEstimates from a known gas limit + configured gas price (no fork `getFeeData`).
 * Used by approval on local Anvil and quote step-2 when {@link shouldSkipLiveFeeDataRpc} is true.
 */
export async function buildGasEstimatesFromConfiguredBaseLimit(
  baseGasLimit: BigNumber,
  chainId: number,
  gasStrategies: GasStrategy[],
  baseGasPriceOverride?: BigNumber,
): Promise<GasEstimate[]> {
  if (!gasStrategies?.length) {
    return []
  }

  let baseGasPrice = baseGasPriceOverride
  if (!baseGasPrice || baseGasPrice.lte(0)) {
    try {
      const { getGasPrice } = await import('../../../services/quoteService.blockchain.js')
      baseGasPrice = await getGasPrice(chainId)
    } catch {
      baseGasPrice = BigNumber.from('20000000000')
    }
  }

  if (!baseGasPrice || baseGasPrice.lte(0)) {
    return []
  }

  return gasStrategies.map((strategy) => {
    const inflatedGasLimit = baseGasLimit
      .mul(Math.floor(strategy.limitInflationFactor * 100))
      .div(100)
    const inflatedGasPrice = baseGasPrice
      .mul(Math.floor(strategy.priceInflationFactor * 100))
      .div(100)
    const gasFee = inflatedGasLimit.mul(inflatedGasPrice)

    return {
      gasPrice: inflatedGasPrice.toHexString(),
      gasLimit: inflatedGasLimit.toHexString(),
      type: FeeType.LEGACY,
      strategy,
      gasFee: gasFee.toHexString(),
    }
  })
}

/** Approval calldata gas on local Anvil — same no-RPC path as classic quote step-2. */
export async function buildApprovalGasEstimatesFromLocalFallback(
  baseGasLimit: BigNumber,
  chainId: number,
  gasStrategies: GasStrategy[],
): Promise<GasEstimate[]> {
  return buildGasEstimatesFromConfiguredBaseLimit(baseGasLimit, chainId, gasStrategies)
}

/**
 * Production step-2 math without fork RPC: `gasUseEstimate × SOR 1.2` + gas price from
 * quote fields or {@link getGasPrice} (Infura Gas API → local config → fallback).
 * Aligns with routing-api / SOR when `eth_estimateGas` and live `getFeeData` are unavailable.
 */
export async function buildClassicGasEstimatesFromLocalQuoteFields(
  quote: ClassicQuote,
  chainId: number,
  gasStrategies: GasStrategy[],
  parseClassicQuoteBaseGasLimit: (quote: ClassicQuote) => BigNumber | null,
): Promise<GasEstimate[]> {
  const baseLimit = parseClassicQuoteBaseGasLimit(quote)
  if (!baseLimit) {
    return []
  }

  let baseGasPrice: BigNumber | null = null
  if (quote.gasPrice) {
    try {
      const fromQuote = BigNumber.from(quote.gasPrice)
      if (fromQuote.gt(0)) {
        baseGasPrice = fromQuote
      }
    } catch {
      // fall through to getGasPrice
    }
  }

  if (!baseGasPrice) {
    try {
      const { getGasPrice } = await import('../../../services/quoteService.blockchain.js')
      baseGasPrice = await getGasPrice(chainId)
    } catch {
      return []
    }
  }

  if (!baseGasPrice || baseGasPrice.lte(0)) {
    return []
  }

  const sorInflatedBase = inflateGasLimitFromQuoteEstimate(baseLimit)
  return buildGasEstimatesFromConfiguredBaseLimit(sorInflatedBase, chainId, gasStrategies, baseGasPrice)
}

export async function resolveClassicGasEstimates(params: {
  transaction: TransactionRequest
  fromAddress: string
  chainId: number
  quote: ClassicQuote
  effectiveGasStrategies: GasStrategy[]
  mode: ClassicGasEstimateMode
  parseClassicQuoteBaseGasLimit: (quote: ClassicQuote) => BigNumber | null
  buildLegacyGasEstimatesFromQuote: (
    quote: ClassicQuote,
    gasStrategies: GasStrategy[],
  ) => GasEstimate[]
}): Promise<GasEstimate[]> {
  const {
    transaction,
    fromAddress,
    chainId,
    quote,
    effectiveGasStrategies,
    mode,
    parseClassicQuoteBaseGasLimit,
    buildLegacyGasEstimatesFromQuote,
  } = params

  let estimates: GasEstimate[] = []
  const tryLiveEstimateGas = shouldAttemptLiveEstimateGas(fromAddress)

  if (tryLiveEstimateGas) {
    estimates = await generateGasEstimates(transaction, fromAddress, chainId, effectiveGasStrategies)
    if (estimates.length > 0) {
      getLogger().debug('swapService', 'resolveClassicGasEstimates', 'gasEstimates from eth_estimateGas', {
        chainId,
        mode,
        fromAddress,
      })
      return estimates
    }
  } else {
    getLogger().debug('swapService', 'resolveClassicGasEstimates', 'Skip eth_estimateGas (probe sender or local RPC)', {
      chainId,
      mode,
      fromAddress,
      probeSender: isQuoteProbeSwapperAddress(fromAddress),
      localRpcPreferred: isLocalRpcPreferred(),
    })
  }

  const baseLimit = parseClassicQuoteBaseGasLimit(quote)
  if (baseLimit && shouldSkipLiveFeeDataRpc()) {
    estimates = await buildClassicGasEstimatesFromLocalQuoteFields(
      quote,
      chainId,
      effectiveGasStrategies,
      parseClassicQuoteBaseGasLimit,
    )
    if (estimates.length > 0) {
      getLogger().debug(
        'swapService',
        'resolveClassicGasEstimates',
        'local Anvil: gasEstimates from quote fields + local gas price (no fork getFeeData)',
        {
          chainId,
          mode,
          baseGasLimit: baseLimit.toString(),
          inflatedGasLimit: inflateGasLimitFromQuoteEstimate(baseLimit).toString(),
        },
      )
      return estimates
    }
  }
  if (baseLimit && !shouldSkipLiveFeeDataRpc()) {
    const inflatedLimit = inflateGasLimitFromQuoteEstimate(baseLimit)
    estimates = await generateGasEstimatesWithBaseGasLimit(
      transaction,
      fromAddress,
      chainId,
      effectiveGasStrategies,
      inflatedLimit,
      'swapService',
    )
    if (estimates.length > 0) {
      getLogger().debug(
        'swapService',
        'resolveClassicGasEstimates',
        'gasEstimates from quote gasUseEstimate × SOR multiplier + getFeeData',
        {
          chainId,
          mode,
          baseGasLimit: baseLimit.toString(),
          inflatedGasLimit: inflatedLimit.toString(),
        },
      )
      return estimates
    }
  }

  estimates = buildLegacyGasEstimatesFromQuote(quote, effectiveGasStrategies)
  if (estimates.length > 0) {
    getLogger().debug('swapService', 'resolveClassicGasEstimates', 'gasEstimates from quote gasPrice legacy fallback', {
      chainId,
      mode,
    })
  }
  return estimates
}
