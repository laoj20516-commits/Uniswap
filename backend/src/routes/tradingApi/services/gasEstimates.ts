/**
 * Multi-strategy gas fee estimates for Trading API (swap / approval / send).
 *
 * Single place for `estimateGas` + EIP-1559 / legacy fee math so swap and approval stay aligned.
 * Quote routing (e.g. `services/quoteAlphaRouter/generateQuoteAlphaRouter.ts`) does not own this;
 * callers build a `TransactionRequest` and pass it here when attaching `gasEstimates` to responses.
 */

import { getLogger } from '../../../utils/logger.js'
import {
  destroyCachedProviderForUrl,
  getOrCreateCachedJsonRpcProvider,
  getRpcProviderByChainId,
} from '../../../utils/rpc.js'
import { getOrderedRpcUrls, getOrderedRpcUrlsForQuote } from '../../../utils/rpcConfig.js'
import { shouldPreferLiveRpcForQuotes } from '../../../services/config/quoteDataSourceConfig.js'
import { isQuoteProbeSwapperAddress } from '../../../constants/chainAddresses.js'
import { BigNumber } from '@ethersproject/bignumber'
import type { FeeData } from '@ethersproject/abstract-provider'
import { parseUnits } from '@ethersproject/units'
import { JsonRpcProvider } from '@ethersproject/providers'
import type { TransactionRequest } from '../../../types/tradingApi.js'
import { UNCONNECTED_ADDRESS } from '../../../constants/chainAddresses.js'
import { decodeSwapCalldataRevert } from '../contracts/swapContractEncoding.js'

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

const MAINNET_CHAIN_ID = 1
const LOCAL_GAS_ESTIMATE_RPC_URL = 'http://127.0.0.1:8545'
const RPC_FEE_DATA_TIMEOUT_MS = (() => {
  const fromEnv = Number(process.env.GAS_ESTIMATE_RPC_TIMEOUT_MS)
  return Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : 5000
})()

async function withRpcTimeout<T>(promise: Promise<T>): Promise<T | null> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<null>((resolve) => {
        timeoutId = setTimeout(() => resolve(null), RPC_FEE_DATA_TIMEOUT_MS)
      }),
    ])
  } catch {
    return null
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId)
    }
  }
}

/** @see packages/smart-order-router/src/util/addresses.ts BEACON_CHAIN_DEPOSIT_ADDRESS */
export const BEACON_CHAIN_DEPOSIT_ADDRESS = '0x00000000219ab540356cBB839Cbe05303d7705Fa'

/**
 * SOR `EthEstimateGasSimulator`: mainnet native-input UR swaps use beacon deposit as `from`
 * so gas limit does not depend on the user's ETH balance.
 */
export function resolveEstimateGasFromAddress(
  fromAddress: string,
  transaction: TransactionRequest,
  chainId: number,
): string {
  if (chainId !== MAINNET_CHAIN_ID) {
    return fromAddress
  }
  try {
    const value = BigNumber.from(transaction.value ?? '0')
    if (value.lte(0)) {
      return fromAddress
    }
    return BEACON_CHAIN_DEPOSIT_ADDRESS
  } catch {
    return fromAddress
  }
}
const gasEstimateProviderCacheKeys = new Set<string>()

type GasEstimateProviderPick = {
  provider: any | null
  source: 'gas-estimate-fixed' | 'default-rpc'
}

function resolveMainnetGasEstimateRpcUrl(): string {
  const fromEnv =
    process.env.GAS_ESTIMATE_RPC_URL_1 ??
    process.env.GAS_ESTIMATE_RPC_URL_MAINNET ??
    process.env.GAS_ESTIMATE_RPC_URL
  const trimmed = typeof fromEnv === 'string' ? fromEnv.trim() : ''
  if (trimmed) {
    return trimmed
  }
  const fromOrdered = shouldPreferLiveRpcForQuotes()
    ? getOrderedRpcUrlsForQuote(MAINNET_CHAIN_ID)[0]
    : getOrderedRpcUrls(MAINNET_CHAIN_ID)[0]
  if (fromOrdered) {
    return fromOrdered
  }
  return LOCAL_GAS_ESTIMATE_RPC_URL
}

function getOrCreateFixedGasEstimateProvider(chainId: number): JsonRpcProvider {
  const rpcUrl = resolveMainnetGasEstimateRpcUrl()
  // Share quote/approval provider Map so destroyAllRpcProviders / failover clears gas sockets too.
  gasEstimateProviderCacheKeys.add(`${chainId}:${rpcUrl}`)
  return getOrCreateCachedJsonRpcProvider(chainId, rpcUrl)
}

function pickGasEstimateProvider(chainId: number): GasEstimateProviderPick {
  if (process.env.NODE_ENV === 'test') {
    return {
      provider: getRpcProviderByChainId(chainId),
      source: 'default-rpc',
    }
  }
  if (chainId === MAINNET_CHAIN_ID) {
    return {
      provider: getOrCreateFixedGasEstimateProvider(chainId),
      source: 'gas-estimate-fixed',
    }
  }
  return {
    provider: getRpcProviderByChainId(chainId),
    source: 'default-rpc',
  }
}

export function __resetGasEstimateProviderCacheForTests(): void {
  for (const key of gasEstimateProviderCacheKeys) {
    const sep = key.indexOf(':')
    const chainId = Number.parseInt(key.slice(0, sep), 10)
    const rpcUrl = key.slice(sep + 1)
    if (Number.isFinite(chainId) && rpcUrl) {
      destroyCachedProviderForUrl(chainId, rpcUrl)
    }
  }
  gasEstimateProviderCacheKeys.clear()
}

export function __resolveMainnetGasEstimateRpcUrlForTests(): string {
  return resolveMainnetGasEstimateRpcUrl()
}

function extractRevertData(error: unknown): string | undefined {
  const anyErr = error as any
  const data: unknown =
    anyErr?.error?.data ?? anyErr?.data ?? anyErr?.error?.body?.data
  if (typeof data === 'string' && data.startsWith('0x')) {return data}
  return undefined
}

function decodeRevertData(
  revertData: string | undefined
): { selector?: string; errorName?: string; decodedArgs?: string[]; kind: string } | null {
  const decoded = decodeSwapCalldataRevert(revertData)
  if (!decoded) {return null}
  return {
    kind: decoded.kind,
    selector: decoded.selector,
    errorName: decoded.errorName,
    decodedArgs: decoded.decodedArgs,
  }
}

export async function chainSupportsEip1559(chainId: number): Promise<boolean> {
  try {
    const provider = pickGasEstimateProvider(chainId).provider
    if (!provider) {
      return false
    }
    const feeData = await withRpcTimeout<FeeData>(provider.getFeeData())
    if (!feeData) {
      return false
    }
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
  const gasPrice = await withRpcTimeout<BigNumber>(provider.getGasPrice())
  if (!gasPrice) {
    throw new Error('getGasPrice timed out or failed')
  }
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
    const provider = pickGasEstimateProvider(chainId).provider
    if (!provider) {
      return null
    }

    const inflatedGasLimit = baseGasLimit
      .mul(Math.floor(gasStrategy.limitInflationFactor * 100))
      .div(100)

    if (supportsEip1559) {
      const feeData = await withRpcTimeout<FeeData>(provider.getFeeData())
      if (!feeData?.maxFeePerGas || !feeData.maxPriorityFeePerGas) {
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
  const provider = pickGasEstimateProvider(chainId).provider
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

  // 占位 sender（未连接钱包 / quote-only 请求）在任何真实 RPC 上都不可能通过 `eth_estimateGas`：
  // 本地 anvil 会报 `Insufficient funds for gas * price + value`，公共 RPC 会报 `UNPREDICTABLE_GAS_LIMIT`。
  // 事前短路，返回 []，让上层（`getGasEstimatesForClassicQuote` / `createSwapService`）直接走
  // `generateGasEstimatesWithBaseGasLimit(quote.gasUseEstimate)` 兜底。真实钱包 swap 不在此短路。
  if (isQuoteProbeSwapperAddress(fromAddress)) {
    getLogger().debug(
      logService,
      'generateGasEstimates',
      'Skip estimateGas for quote probe sender (use quote.gasUseEstimate fallback)',
      { chainId, fromAddress },
    )
    return []
  }

  try {
    const { provider, source } = pickGasEstimateProvider(chainId)
    if (!provider) {
      getLogger().warn(logService, 'generateGasEstimates', 'No provider available for gas estimation', { chainId })
      return []
    }
    if (source === 'gas-estimate-fixed') {
      getLogger().debug(logService, 'generateGasEstimates', 'Using fixed mainnet gas estimate provider', {
        chainId,
        rpcUrl: resolveMainnetGasEstimateRpcUrl(),
      })
    }

    const estimateGasFrom = resolveEstimateGasFromAddress(fromAddress, transaction, chainId)
    if (estimateGasFrom.toLowerCase() !== fromAddress.toLowerCase()) {
      getLogger().debug(logService, 'generateGasEstimates', 'Using BEACON_CHAIN_DEPOSIT for mainnet native estimateGas', {
        chainId,
        fromAddress,
        estimateGasFrom,
      })
    }

    const estimateGasTx =
      estimateGasStyle === 'swap'
        ? {
            to: transaction.to,
            data: transaction.data,
            from: estimateGasFrom,
            value: transaction.value ?? '0',
          }
        : {
            to: transaction.to,
            data: transaction.data,
            from: estimateGasFrom,
          }

    const baseGasEstimate = await withRpcTimeout(provider.estimateGas(estimateGasTx))
    if (!baseGasEstimate) {
      getLogger().warn(logService, 'generateGasEstimates', 'estimateGas timed out or failed', {
        chainId,
        fromAddress,
      })
      return []
    }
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
