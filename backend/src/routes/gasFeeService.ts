/**
 * Uniswap Gas Service — POST /v1/gas-fee
 *
 * Matches frontend `UniswapApiClient` + `useGasFeeQuery` (`gasEstimates` array).
 * Reuses Trading API gas math (`gasEstimates.ts`) and optional Infura Gas API for fee-only fallback.
 *
 * @see packages/uniswap/src/data/apiClients/uniswapApi/UniswapApiClient.ts
 * @see backend/docs/GAS_AND_EIP1559.md
 */

import { BigNumber } from '@ethersproject/bignumber'
import { z } from 'zod'
import { isApprovalStyleCalldata } from 'utilities/src/calldata/encodePermit2ApproveCalldata.js'
import { UNCONNECTED_ADDRESS, isUnconnectedSwapAddress } from '../constants/chainAddresses.js'
import { buildGasEstimatesFromInfuraFees } from '../services/infuraGasEstimateBuilder.js'
import { isInfuraGasApiConfigured } from '../services/infuraGasApiConfig.js'
import type { TransactionRequest } from '../types/tradingApi.js'
import { getLogger } from '../utils/logger.js'
import {
  DEFAULT_GAS_STRATEGY,
  type GasEstimate,
  type GasStrategy,
  chainSupportsEip1559,
  generateGasEstimates,
  generateGasEstimatesWithBaseGasLimit,
} from './tradingApi/services/gasEstimates.js'

const GasStrategySchema = z.object({
  limitInflationFactor: z.number(),
  displayLimitInflationFactor: z.number(),
  priceInflationFactor: z.number(),
  percentileThresholdFor1559Fee: z.number(),
  thresholdToInflateLastBlockBaseFee: z.number().nullable().optional(),
  baseFeeMultiplier: z.number().nullable().optional(),
  baseFeeHistoryWindow: z.number().nullable().optional(),
  minPriorityFeeRatioOfBaseFee: z.number().nullable().optional(),
  minPriorityFeeGwei: z.number().nullable().optional(),
  maxPriorityFeeGwei: z.number().nullable().optional(),
})

export const GasFeeRequestSchema = z.object({
  chainId: z.union([z.number(), z.string()]),
  to: z.string().optional(),
  from: z.string().optional(),
  data: z.string().optional(),
  value: z.union([z.string(), z.number()]).optional(),
  gas: z.union([z.string(), z.number()]).optional(),
  gasLimit: z.union([z.string(), z.number()]).optional(),
  gasStrategies: z.array(GasStrategySchema).optional(),
})

export type GasFeeRequestInput = z.infer<typeof GasFeeRequestSchema>

export type GasFeeApiResponse = {
  gasEstimates: GasEstimate[]
}

export type GasFeeServiceError = {
  errorCode: 'RequestValidationError' | 'GasEstimationUnavailable'
  detail: string
}

/** Deterministic chainId parse; invalid → null (caller returns 400). */
export function parseChainIdForGasFee(value: unknown): number | null {
  if (value === undefined || value === null || value === '') {
    return null
  }
  const n = typeof value === 'string' ? Number.parseInt(value.trim(), 10) : Number(value)
  if (!Number.isFinite(n) || n <= 0) {
    return null
  }
  return n
}

function coerceHexOrDecimalToString(value: string | number | undefined): string | undefined {
  if (value === undefined || value === null) {
    return undefined
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : undefined
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

export function resolveFallbackGasLimit(body: GasFeeRequestInput): BigNumber {
  const explicit =
    coerceHexOrDecimalToString(body.gasLimit) ?? coerceHexOrDecimalToString(body.gas)
  if (explicit) {
    try {
      const bn = BigNumber.from(explicit)
      if (bn.gt(0)) {
        return bn
      }
    } catch {
      /* fall through */
    }
  }
  const data = typeof body.data === 'string' ? body.data.trim() : ''
  const hasCalldata = data.length > 2 && data !== '0x'
  return BigNumber.from(hasCalldata ? 500_000 : 21_000)
}

export function resolveFromAddressForGasFee(from: string | undefined): string {
  const trimmed = from?.trim()
  if (trimmed && trimmed.length > 0) {
    return trimmed
  }
  return UNCONNECTED_ADDRESS
}

function toTransactionRequest(body: GasFeeRequestInput, chainId: number): TransactionRequest {
  const gasLimit = coerceHexOrDecimalToString(body.gas ?? body.gasLimit)
  return {
    chainId: chainId as TransactionRequest['chainId'],
    to: (body.to?.trim() || UNCONNECTED_ADDRESS) as TransactionRequest['to'],
    from: resolveFromAddressForGasFee(body.from) as TransactionRequest['from'],
    data: body.data?.trim() || '0x',
    value: coerceHexOrDecimalToString(body.value) ?? '0',
    ...(gasLimit ? { gasLimit: gasLimit as TransactionRequest['gasLimit'] } : {}),
  }
}

function resolveEffectiveGasStrategies(strategies: GasStrategy[] | undefined): GasStrategy[] {
  if (strategies && strategies.length > 0) {
    return strategies
  }
  return [DEFAULT_GAS_STRATEGY]
}

/** Exported for unit tests — ERC20 approve / EIP-2612 permit / Permit2 approve → approval gas style. */
export function resolveEstimateGasStyle(transaction: TransactionRequest): 'swap' | 'approval' {
  const data = transaction.data?.trim() ?? ''
  if (!data || data === '0x') {
    return 'swap'
  }
  if (isApprovalStyleCalldata(data)) {
    return 'approval'
  }
  return 'swap'
}

/**
 * Estimate gas fees for an arbitrary transaction (Gas Service contract).
 */
export async function estimateGasFeeForTransaction(
  body: GasFeeRequestInput,
): Promise<GasFeeApiResponse | GasFeeServiceError> {
  const chainId = parseChainIdForGasFee(body.chainId)
  if (chainId === null) {
    return {
      errorCode: 'RequestValidationError',
      detail: 'chainId is required and must be a positive number',
    }
  }

  const transaction = toTransactionRequest(body, chainId)
  const fromAddress = resolveFromAddressForGasFee(body.from)
  const gasStrategies = resolveEffectiveGasStrategies(body.gasStrategies)
  const estimateGasStyle = resolveEstimateGasStyle(transaction)
  const fallbackLimit = resolveFallbackGasLimit(body)

  let gasEstimates: GasEstimate[] = []

  try {
    gasEstimates = await generateGasEstimates(
      transaction,
      fromAddress,
      chainId,
      gasStrategies,
      estimateGasStyle,
    )

    if (gasEstimates.length === 0) {
      gasEstimates = await generateGasEstimatesWithBaseGasLimit(
        transaction,
        fromAddress,
        chainId,
        gasStrategies,
        fallbackLimit,
        'gasFeeService',
      )
    }
  } catch (error) {
    getLogger().warn('gasFeeService', 'estimateGasFeeForTransaction', 'RPC gas estimation failed', {
      chainId,
      error: error instanceof Error ? error.message : String(error),
    })
    gasEstimates = []
  }

  if (gasEstimates.length === 0 && isInfuraGasApiConfigured()) {
    let preferEip1559 = false
    try {
      preferEip1559 = await chainSupportsEip1559(chainId)
    } catch {
      preferEip1559 = true
    }
    gasEstimates = await buildGasEstimatesFromInfuraFees({
      chainId,
      gasStrategies,
      baseGasLimit: fallbackLimit,
      preferEip1559,
    })
  }

  if (gasEstimates.length === 0) {
    getLogger().warn('gasFeeService', 'estimateGasFeeForTransaction', 'No gas estimates available', {
      chainId,
      fromAddress,
      placeholder: isUnconnectedSwapAddress(fromAddress),
      to: transaction.to,
      hasData: Boolean(transaction.data && transaction.data !== '0x'),
    })
    return {
      errorCode: 'GasEstimationUnavailable',
      detail: `Unable to estimate gas for chainId ${chainId}`,
    }
  }

  getLogger().debug('gasFeeService', 'estimateGasFeeForTransaction', 'Gas fee estimates ready', {
    chainId,
    estimateCount: gasEstimates.length,
    fromAddress,
  })

  return { gasEstimates }
}
