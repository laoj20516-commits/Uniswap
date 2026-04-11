/**
 * Multi-strategy gas fee estimates for Trading API (swap / approval / send).
 *
 * Single place for `estimateGas` + EIP-1559 / legacy fee math so swap and approval stay aligned.
 * Quote routing (e.g. `services/quoteAlphaRouter/generateQuoteAlphaRouter.ts`) does not own this;
 * callers build a `TransactionRequest` and pass it here when attaching `gasEstimates` to responses.
 */

import { getLogger } from '../../../utils/logger.js'
import { getRpcProviderByChainId } from '../../../utils/rpc.js'
import { BigNumber } from '@ethersproject/bignumber'
import { parseUnits } from '@ethersproject/units'
import { defaultAbiCoder, Interface } from '@ethersproject/abi'
import type { TransactionRequest } from '../../../types/tradingApi.js'
import { UNCONNECTED_ADDRESS } from '../../../constants/chainAddresses.js'

export type GasStrategy = {
  limitInflationFactor: number
  displayLimitInflationFactor: number
  priceInflationFactor: number
  percentileThresholdFor1559Fee: number
  thresholdToInflateLastBlockBaseFee?: number | null
  baseFeeMultiplier?: number | null
  baseFeeHistoryWindow?: number | null
  minPriorityFeeRatioOfBaseFee?: number | null
  minPriorityFeeGwei?: number | null
  maxPriorityFeeGwei?: number | null
}

export const DEFAULT_GAS_STRATEGY: GasStrategy = {
  limitInflationFactor: 1.15,
  displayLimitInflationFactor: 1,
  priceInflationFactor: 1.5,
  percentileThresholdFor1559Fee: 75,
  thresholdToInflateLastBlockBaseFee: 0,
  baseFeeMultiplier: 1.05,
  baseFeeHistoryWindow: 100,
  minPriorityFeeRatioOfBaseFee: undefined,
  minPriorityFeeGwei: 2,
  maxPriorityFeeGwei: 9,
}

export enum FeeType {
  LEGACY = 'legacy',
  EIP1559 = 'eip1559',
}

export type GasEstimateLegacy = {
  gasPrice: string
  gasLimit: string
  type: FeeType.LEGACY
  strategy: GasStrategy
  gasFee: string
}

export type GasEstimateEip1559 = {
  maxFeePerGas: string
  maxPriorityFeePerGas: string
  gasLimit: string
  type: FeeType.EIP1559
  strategy: GasStrategy
  gasFee: string
}

export type GasEstimate = GasEstimateLegacy | GasEstimateEip1559

/** How `provider.estimateGas` is called (swap needs explicit `value` for Universal Router ETH paths). */
export type GasEstimateGasCallStyle = 'swap' | 'approval'

const UNIVERSAL_ROUTER_ERROR_FRAGMENTS = [
  'error ExecutionFailed(uint256 commandIndex, bytes message)',
  'error ETHNotAccepted()',
  'error TransactionDeadlinePassed()',
  'error LengthMismatch()',
  'error InvalidEthSender()',
  'error InvalidCommandType(uint256 commandType)',
  'error BalanceTooLow()',
  'error ContractLocked()',
  'error InsufficientToken()',
  'error InsufficientETH()',
  'error FromAddressIsNotOwner()',
  'error V2TooLittleReceived()',
  'error V2TooMuchRequested()',
  'error V2InvalidPath()',
  'error InvalidReserves()',
  'error InvalidPath()',
  'error V3InvalidSwap()',
  'error V3TooLittleReceived()',
  'error V3TooMuchRequested()',
  'error V3InvalidAmountOut()',
  'error V3InvalidCaller()',
  'error SliceOutOfBounds()',
  'error NotAllowedReenter()',
  'error InvalidSignature()',
  'error UnsafeCast()',
  'error UnsupportedProtocolError()',
  'error CauseRevert()',
]

const universalRouterErrorInterface = new Interface(UNIVERSAL_ROUTER_ERROR_FRAGMENTS)

function extractRevertData(error: unknown): string | undefined {
  const anyErr = error as any
  const data: unknown =
    anyErr?.error?.data ?? anyErr?.data ?? anyErr?.error?.body?.data
  if (typeof data === 'string' && data.startsWith('0x')) return data
  return undefined
}

function decodeRevertData(
  revertData: string | undefined
): { selector?: string; errorName?: string; decodedArgs?: string[]; kind: string } | null {
  if (!revertData || !revertData.startsWith('0x')) return null
  if (revertData.length < 10) return null

  const selector = revertData.slice(0, 10)

  try {
    const parsed = universalRouterErrorInterface.parseError(revertData)
    return {
      kind: 'custom-or-standard-error',
      selector,
      errorName: parsed.name,
      decodedArgs: parsed.args.map((a: any) => (typeof a === 'string' ? a : a?.toString?.() ?? String(a))),
    }
  } catch {
    // fallthrough
  }

  try {
    if (selector === '0x08c379a0') {
      const [msg] = defaultAbiCoder.decode(['string'], '0x' + revertData.slice(10))
      return { kind: 'Error(string)', selector, errorName: 'Error(string)', decodedArgs: [String(msg)] }
    }
    if (selector === '0x4e487b71') {
      const [code] = defaultAbiCoder.decode(['uint256'], '0x' + revertData.slice(10))
      return { kind: 'Panic(uint256)', selector, errorName: 'Panic(uint256)', decodedArgs: [String(code)] }
    }
  } catch {
    // ignore
  }

  return { kind: 'unknown', selector }
}

export async function chainSupportsEip1559(chainId: number): Promise<boolean> {
  try {
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      return false
    }
    const feeData = await provider.getFeeData()
    return feeData.maxFeePerGas !== null && feeData.maxFeePerGas !== undefined
  } catch (error) {
    getLogger().debug('gasEstimates', 'chainSupportsEip1559', 'Failed to check EIP-1559 support', {
      chainId,
      error: error instanceof Error ? error.message : String(error),
    })
    return false
  }
}

async function generateLegacyGasEstimate(
  provider: any,
  gasStrategy: GasStrategy,
  inflatedGasLimit: BigNumber
): Promise<GasEstimateLegacy> {
  const gasPrice = await provider.getGasPrice()
  const inflatedGasPrice = gasPrice
    .mul(Math.floor(gasStrategy.priceInflationFactor * 100))
    .div(100)
  const gasFee = inflatedGasLimit.mul(inflatedGasPrice)
  return {
    gasPrice: inflatedGasPrice.toHexString(),
    gasLimit: inflatedGasLimit.toHexString(),
    type: FeeType.LEGACY,
    strategy: gasStrategy,
    gasFee: gasFee.toHexString(),
  }
}

/**
 * Fee fields + inflated gas limit for one strategy. Caller supplies `baseGasLimit` from a single upstream `estimateGas`.
 */
export async function generateGasEstimateForStrategy(
  chainId: number,
  gasStrategy: GasStrategy,
  baseGasLimit: BigNumber,
  supportsEip1559: boolean,
  log: { service: string; extras?: Record<string, unknown> }
): Promise<GasEstimate | null> {
  try {
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      return null
    }

    const inflatedGasLimit = baseGasLimit
      .mul(Math.floor(gasStrategy.limitInflationFactor * 100))
      .div(100)

    if (supportsEip1559) {
      const feeData = await provider.getFeeData()
      if (!feeData.maxFeePerGas || !feeData.maxPriorityFeePerGas) {
        return generateLegacyGasEstimate(provider, gasStrategy, inflatedGasLimit)
      }

      const baseFeePerGas = feeData.maxFeePerGas.sub(feeData.maxPriorityFeePerGas)
      const inflatedBaseFee = baseFeePerGas
        .mul(Math.floor(gasStrategy.priceInflationFactor * 100))
        .div(100)

      let priorityFee = feeData.maxPriorityFeePerGas

      if (gasStrategy.minPriorityFeeGwei !== null && gasStrategy.minPriorityFeeGwei !== undefined) {
        const minPriorityFeeWei = parseUnits(gasStrategy.minPriorityFeeGwei.toString(), 'gwei')
        if (priorityFee.lt(minPriorityFeeWei)) {
          priorityFee = minPriorityFeeWei
        }
      }

      if (gasStrategy.maxPriorityFeeGwei !== null && gasStrategy.maxPriorityFeeGwei !== undefined) {
        const maxPriorityFeeWei = parseUnits(gasStrategy.maxPriorityFeeGwei.toString(), 'gwei')
        if (priorityFee.gt(maxPriorityFeeWei)) {
          priorityFee = maxPriorityFeeWei
        }
      }

      if (
        gasStrategy.minPriorityFeeRatioOfBaseFee !== null &&
        gasStrategy.minPriorityFeeRatioOfBaseFee !== undefined
      ) {
        const minPriorityFromBaseFee = inflatedBaseFee
          .mul(Math.floor(gasStrategy.minPriorityFeeRatioOfBaseFee * 100))
          .div(100)
        if (priorityFee.lt(minPriorityFromBaseFee)) {
          priorityFee = minPriorityFromBaseFee
        }
      }

      const maxFeePerGas = inflatedBaseFee.add(priorityFee)
      const gasFee = inflatedGasLimit.mul(maxFeePerGas)

      return {
        maxFeePerGas: maxFeePerGas.toHexString(),
        maxPriorityFeePerGas: priorityFee.toHexString(),
        gasLimit: inflatedGasLimit.toHexString(),
        type: FeeType.EIP1559,
        strategy: gasStrategy,
        gasFee: gasFee.toHexString(),
      }
    }
    return generateLegacyGasEstimate(provider, gasStrategy, inflatedGasLimit)
  } catch (error) {
    getLogger().warn(log.service, 'generateGasEstimateForStrategy', 'Failed to generate gas estimate for strategy', {
      chainId,
      strategy: gasStrategy,
      error: error instanceof Error ? error.message : String(error),
      ...log.extras,
    })
    return null
  }
}

function strategyLogExtras(transaction: TransactionRequest, fromAddress: string): Record<string, unknown> {
  return {
    transaction: {
      to: transaction.to,
      from: transaction.from,
      data: transaction.data ? `${transaction.data.substring(0, 10)}...` : undefined,
      value: transaction.value,
    },
    fromAddress,
  }
}

/**
 * Build gasEstimates from a known gas limit (e.g. quote `gasUseEstimate`) and live RPC fee data — no `estimateGas`.
 */
export async function generateGasEstimatesWithBaseGasLimit(
  transaction: TransactionRequest,
  fromAddress: string,
  chainId: number,
  gasStrategies: GasStrategy[],
  baseGasLimit: BigNumber,
  logService: string
): Promise<GasEstimate[]> {
  if (!gasStrategies?.length) {
    return []
  }
  const provider = getRpcProviderByChainId(chainId)
  if (!provider) {
    return []
  }
  const supportsEip1559 = await chainSupportsEip1559(chainId)
  const extras = strategyLogExtras(transaction, fromAddress)
  const estimates = await Promise.all(
    gasStrategies.map((strategy) =>
      generateGasEstimateForStrategy(chainId, strategy, baseGasLimit, supportsEip1559, {
        service: logService,
        extras,
      })
    )
  )
  return estimates.filter((estimate): estimate is GasEstimate => estimate !== null)
}

/**
 * `estimateGas` once, then one fee estimate per strategy.
 *
 * @param estimateGasStyle - `swap`: pass `value: transaction.value ?? '0'` (Universal Router ETH simulation).
 *   `approval`: omit `value` (ERC-20 approval paths).
 */
export async function generateGasEstimates(
  transaction: TransactionRequest,
  fromAddress: string,
  chainId: number,
  gasStrategies: GasStrategy[],
  estimateGasStyle: GasEstimateGasCallStyle = 'swap'
): Promise<GasEstimate[]> {
  if (!gasStrategies || gasStrategies.length === 0) {
    return []
  }

  const logService = estimateGasStyle === 'approval' ? 'approvalService' : 'swapService'

  try {
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      getLogger().warn(logService, 'generateGasEstimates', 'No provider available for gas estimation', { chainId })
      return []
    }

    const estimateGasTx =
      estimateGasStyle === 'swap'
        ? {
            to: transaction.to,
            data: transaction.data,
            from: fromAddress,
            value: transaction.value ?? '0',
          }
        : {
            to: transaction.to,
            data: transaction.data,
            from: fromAddress,
          }

    const baseGasEstimate = await provider.estimateGas(estimateGasTx)
    const baseGasLimit = BigNumber.from(baseGasEstimate)
    const supportsEip1559 = await chainSupportsEip1559(chainId)

    const extras = estimateGasStyle === 'swap' ? strategyLogExtras(transaction, fromAddress) : undefined
    const estimates = await Promise.all(
      gasStrategies.map((strategy) =>
        generateGasEstimateForStrategy(chainId, strategy, baseGasLimit, supportsEip1559, {
          service: logService,
          extras,
        })
      )
    )

    return estimates.filter((estimate): estimate is GasEstimate => estimate !== null)
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)

    if (estimateGasStyle === 'approval') {
      getLogger().warn(logService, 'generateGasEstimates', 'Failed to generate gas estimates', {
        transaction,
        fromAddress,
        chainId,
        error: errorMessage,
      })
      return []
    }

    const revertData = extractRevertData(error)
    const decodedRevert = decodeRevertData(revertData)
    const payload = {
      transaction: {
        to: transaction.to,
        from: transaction.from,
        value: transaction.value,
        dataPrefix: transaction.data ? transaction.data.substring(0, 10) : undefined,
      },
      fromAddress,
      chainId,
      error: errorMessage,
      revertData,
      decodedRevert,
    }
    const placeholderSender = fromAddress.toLowerCase() === UNCONNECTED_ADDRESS.toLowerCase()
    const expectedPlaceholderFailure =
      placeholderSender &&
      (errorMessage.includes('INSUFFICIENT_FUNDS') ||
        errorMessage.includes('UNPREDICTABLE_GAS_LIMIT') ||
        errorMessage.includes('execution reverted'))
    if (expectedPlaceholderFailure) {
      getLogger().debug(
        'swapService',
        'generateGasEstimates',
        'Gas estimate skipped (placeholder sender / typical simulation failure)',
        payload
      )
    } else {
      getLogger().warn(
        'swapService',
        'generateGasEstimates',
        `Failed to generate gas estimates: ${errorMessage}`,
        payload
      )
    }
    return []
  }
}
