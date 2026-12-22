/**
 * Build Trading API `GasEstimate[]` from Infura suggestedGasFees when RPC fee probes fail.
 *
 * Aligns with smart-order-router fee inflation + strategy clamps (`generateGasEstimateForStrategy`)
 * and routing-api static gas price fallback pattern — fee source is Infura Gas REST API instead of
 * `provider.getFeeData()` / `getGasPrice()`.
 *
 * @see packages/smart-order-router/src/providers/eip-1559-gas-price-provider.ts
 * @see backend/src/services/infuraGasService.ts
 */

import { BigNumber } from '@ethersproject/bignumber'
import { parseUnits } from '@ethersproject/units'
import {
  FeeType,
  type GasEstimate,
  type GasStrategy,
} from '../routes/tradingApi/services/gasEstimates.js'
import {
  getSuggestedGasFeesFromInfuraGasApi,
  parseGasApiNumberToWei,
  type InfuraSuggestedFeeTier,
  type InfuraSuggestedGasFees,
} from './infuraGasService.js'

function inflateByFactor(wei: BigNumber, factor: number): BigNumber {
  return wei.mul(Math.floor(factor * 100)).div(100)
}

function applyStrategyPriorityFeeClamps(
  priorityFee: BigNumber,
  inflatedBaseFee: BigNumber,
  gasStrategy: GasStrategy,
): BigNumber {
  let priority = priorityFee

  if (gasStrategy.minPriorityFeeGwei != null) {
    const minPriorityFeeWei = parseUnits(gasStrategy.minPriorityFeeGwei.toString(), 'gwei')
    if (priority.lt(minPriorityFeeWei)) {
      priority = minPriorityFeeWei
    }
  }

  if (gasStrategy.maxPriorityFeeGwei != null) {
    const maxPriorityFeeWei = parseUnits(gasStrategy.maxPriorityFeeGwei.toString(), 'gwei')
    if (priority.gt(maxPriorityFeeWei)) {
      priority = maxPriorityFeeWei
    }
  }

  if (gasStrategy.minPriorityFeeRatioOfBaseFee != null) {
    const minPriorityFromBaseFee = inflatedBaseFee
      .mul(Math.floor(gasStrategy.minPriorityFeeRatioOfBaseFee * 100))
      .div(100)
    if (priority.lt(minPriorityFromBaseFee)) {
      priority = minPriorityFromBaseFee
    }
  }

  return priority
}

function pickMediumTier(fees: InfuraSuggestedGasFees): InfuraSuggestedFeeTier | null {
  const tier = fees.medium ?? fees.standard ?? fees.high ?? fees.low
  return tier ?? null
}

function tierSupportsEip1559(tier: InfuraSuggestedFeeTier): boolean {
  return (
    parseGasApiNumberToWei(tier.suggestedMaxFeePerGas) !== null &&
    parseGasApiNumberToWei(tier.suggestedMaxPriorityFeePerGas) !== null
  )
}

/**
 * One strategy estimate from Infura medium (or standard) tier + inflated gas limit.
 */
export function buildGasEstimateFromInfuraTier(
  gasStrategy: GasStrategy,
  baseGasLimit: BigNumber,
  tier: InfuraSuggestedFeeTier,
  preferEip1559: boolean,
): GasEstimate | null {
  const inflatedGasLimit = baseGasLimit
    .mul(Math.floor(gasStrategy.limitInflationFactor * 100))
    .div(100)

  const maxFeeRaw = parseGasApiNumberToWei(tier.suggestedMaxFeePerGas)
  const priorityRaw = parseGasApiNumberToWei(tier.suggestedMaxPriorityFeePerGas)

  if (preferEip1559 && maxFeeRaw && priorityRaw) {
    const inflatedMax = inflateByFactor(maxFeeRaw, gasStrategy.priceInflationFactor)
    let inflatedPriority = inflateByFactor(priorityRaw, gasStrategy.priceInflationFactor)
    const baseFeePerGas = inflatedMax.sub(inflatedPriority)
    const inflatedBaseFee = baseFeePerGas.gt(0)
      ? baseFeePerGas
      : inflateByFactor(maxFeeRaw, gasStrategy.priceInflationFactor)

    inflatedPriority = applyStrategyPriorityFeeClamps(
      inflatedPriority,
      inflatedBaseFee,
      gasStrategy,
    )

    const maxFeePerGas = inflatedBaseFee.add(inflatedPriority)
    const gasFee = inflatedGasLimit.mul(maxFeePerGas)

    return {
      maxFeePerGas: maxFeePerGas.toHexString(),
      maxPriorityFeePerGas: inflatedPriority.toHexString(),
      gasLimit: inflatedGasLimit.toHexString(),
      type: FeeType.EIP1559,
      strategy: gasStrategy,
      gasFee: gasFee.toHexString(),
    }
  }

  const legacyPrice = maxFeeRaw ?? priorityRaw
  if (!legacyPrice) {
    return null
  }

  const inflatedGasPrice = inflateByFactor(legacyPrice, gasStrategy.priceInflationFactor)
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
 * Full multi-strategy gas estimates for POST /v1/gas-fee and RPC-offline fallback.
 */
export async function buildGasEstimatesFromInfuraFees({
  chainId,
  gasStrategies,
  baseGasLimit,
  preferEip1559,
}: {
  chainId: number
  gasStrategies: GasStrategy[]
  baseGasLimit: BigNumber
  preferEip1559?: boolean
}): Promise<GasEstimate[]> {
  if (!gasStrategies.length) {
    return []
  }

  const fees = await getSuggestedGasFeesFromInfuraGasApi(chainId)
  if (!fees) {
    return []
  }

  const tier = pickMediumTier(fees)
  if (!tier) {
    return []
  }

  const useEip1559 = preferEip1559 ?? tierSupportsEip1559(tier)

  return gasStrategies
    .map((strategy) => buildGasEstimateFromInfuraTier(strategy, baseGasLimit, tier, useEip1559))
    .filter((estimate): estimate is GasEstimate => estimate !== null)
}

/**
 * Single-strategy Infura fallback for `generateGasEstimateForStrategy` when RPC is unavailable.
 */
export async function buildInfuraEstimateForStrategy(
  chainId: number,
  gasStrategy: GasStrategy,
  baseGasLimit: BigNumber,
  preferEip1559?: boolean,
): Promise<GasEstimate | null> {
  const estimates = await buildGasEstimatesFromInfuraFees({
    chainId,
    gasStrategies: [gasStrategy],
    baseGasLimit,
    preferEip1559,
  })
  return estimates[0] ?? null
}
