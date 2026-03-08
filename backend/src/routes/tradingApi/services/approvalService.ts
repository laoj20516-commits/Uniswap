/**
 * Approval Service
 *
 * Service for checking token approval status and generating approval transactions.
 * Handles token allowance checking, approval transaction encoding, and gas estimation.
 */

import { logger } from '../../../utils/logger.js'
import { getRpcProviderByChainId } from '../../../utils/rpc.js'
import { Contract } from '@ethersproject/contracts'
import { BigNumber } from '@ethersproject/bignumber'
import { parseUnits, formatUnits } from '@ethersproject/units'
import { Chain } from '../../../types/index.js'
import type {
  ApprovalRequest,
  ApprovalResponse,
  CheckApprovalLPRequest,
  CheckApprovalLPResponse,
  TransactionRequest,
} from '../../../types/tradingApi.js'
// ✅ 从 TransactionRequest 类型中提取 ChainId 类型（确保类型匹配）
// Extract ChainId type from TransactionRequest type (ensures type matching)
type FrontendChainId = TransactionRequest['chainId']
import { getChainAddresses } from '../../../services/quoteService.addresses.js'
import { isValidAddress } from '../../../graphql/utils/validation.js'
import { getCurrentTimestamp } from '../../../services/time-helpers/index.js'
import {
  loadApprovalConfig,
  type ApprovalConfig,
} from '../config/approvalConfig.js'
// Import gas-related types from the frontend package
// These types are used for gas estimation with multiple strategies
type GasStrategy = {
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

// Default "Urgent" gas strategy matching frontend DEFAULT_GAS_STRATEGY
const DEFAULT_GAS_STRATEGY: GasStrategy = {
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

enum FeeType {
  LEGACY = 'legacy',
  EIP1559 = 'eip1559',
}

type GasEstimateLegacy = {
  gasPrice: string
  gasLimit: string
  type: FeeType.LEGACY
  strategy: GasStrategy
  gasFee: string
}

type GasEstimateEip1559 = {
  maxFeePerGas: string
  maxPriorityFeePerGas: string
  gasLimit: string
  type: FeeType.EIP1559
  strategy: GasStrategy
  gasFee: string
}

type GasEstimate = GasEstimateLegacy | GasEstimateEip1559

// ERC20 ABI (用于获取代币 decimals 和检查授权)
const ERC20_ABI = [
  'function decimals() external view returns (uint8)',
  'function symbol() external view returns (string)',
  'function name() external view returns (string)',
  'function allowance(address owner, address spender) external view returns (uint256)',
  'function approve(address spender, uint256 amount) external returns (bool)',
]

/**
 * Create timeout promise with cleanup
 */
function createTimeoutPromise(
  timeoutMs: number,
  message: string
): { promise: Promise<never>; cleanup: () => void } {
  let timeoutId: NodeJS.Timeout | null = null
  const promise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(message))
    }, timeoutMs)
  })
  const cleanup = () => {
    if (timeoutId) {
      clearTimeout(timeoutId)
      timeoutId = null
    }
  }
  return { promise, cleanup }
}

/**
 * Check token allowance on-chain
 *
 * @param tokenAddress - Token contract address
 * @param ownerAddress - Token owner address
 * @param spenderAddress - Spender address (e.g., Permit2)
 * @param chainId - Chain ID
 * @param config - Optional configuration override
 * @returns Current allowance as BigNumber, or null if check failed
 */
export async function checkTokenAllowance(
  tokenAddress: string,
  ownerAddress: string,
  spenderAddress: string,
  chainId: number,
  config?: Partial<ApprovalConfig>
): Promise<BigNumber | null> {
  const finalConfig = { ...loadApprovalConfig(), ...config }
  let timeoutCleanup: (() => void) | null = null

  try {
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      logger.debug(
        `checkTokenAllowance: RPC provider not available for chainId ${chainId}`
      )
      return null
    }

    const tokenContract = new Contract(tokenAddress, ERC20_ABI, provider)

    // Set timeout with cleanup mechanism
    const { promise: timeoutPromise, cleanup } = createTimeoutPromise(
      finalConfig.allowanceCheckTimeout,
      'Allowance check timeout'
    )
    timeoutCleanup = cleanup

    const allowancePromise = tokenContract.allowance(ownerAddress, spenderAddress)
    const allowance = await Promise.race([allowancePromise, timeoutPromise])

    // Cleanup timeout
    cleanup()

    return allowance
  } catch (error) {
    // Cleanup timeout
    if (timeoutCleanup) timeoutCleanup()

    if (error instanceof Error && error.message.includes('timeout')) {
      logger.warn(`Allowance check timeout for ${tokenAddress} on chain ${chainId}`)
    } else {
      logger.error(`Error checking allowance for ${tokenAddress}:`, {
        tokenAddress,
        ownerAddress,
        spenderAddress,
        chainId,
        error: error instanceof Error ? error.message : String(error),
      })
    }
    return null
  }
}

/**
 * Get token decimals from on-chain contract
 *
 * @param tokenAddress - Token contract address
 * @param chainId - Chain ID
 * @returns Token decimals, or null if fetch failed
 */
export async function getTokenDecimals(
  tokenAddress: string,
  chainId: number
): Promise<number | null> {
  try {
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      logger.debug(
        `getTokenDecimals: RPC provider not available for chainId ${chainId}`
      )
      return null
    }

    const tokenContract = new Contract(tokenAddress, ERC20_ABI, provider)
    const decimals = await tokenContract.decimals()
    return decimals
  } catch (error) {
    logger.error(`Error fetching decimals for ${tokenAddress}:`, {
      tokenAddress,
      chainId,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Check if reset approval is required
 *
 * Some tokens (like USDT) require resetting approval to 0 before approving a new amount.
 * This function checks if reset is needed based on current allowance and requested amount.
 *
 * @param currentAllowance - Current allowance (can be null if check failed)
 * @param requestedAmount - Requested approval amount
 * @param config - Optional configuration override
 * @returns True if reset approval is required
 */
export function requiresResetApproval(
  currentAllowance: BigNumber | null,
  requestedAmount: BigNumber,
  config?: Partial<ApprovalConfig>
): boolean {
  const finalConfig = { ...loadApprovalConfig(), ...config }

  if (!finalConfig.enableResetApprovalDetection) {
    return false
  }

  if (!currentAllowance) {
    return false
  }

  // If current allowance is greater than 0 and less than requested amount,
  // we may need to reset (though most tokens allow direct max approval)
  // This is a conservative check - some tokens like USDT require reset
  return currentAllowance.gt(0) && currentAllowance.lt(requestedAmount)
}

/**
 * Convert number to FrontendChainId type
 *
 * @param chainId - Chain ID as number
 * @returns ChainId type value
 */
function toFrontendChainId(chainId: number): FrontendChainId {
  // ✅ 使用类型断言，因为 ChainId 枚举值就是数字
  // Use type assertion since ChainId enum values are numbers
  return chainId as FrontendChainId
}

/**
 * Create empty transaction request
 *
 * Used when no approval is needed but type requires a TransactionRequest
 *
 * @param tokenAddress - Token address
 * @param walletAddress - Wallet address
 * @param chainId - Chain ID
 * @returns Empty transaction request
 */
function createEmptyTransaction(
  tokenAddress: string,
  walletAddress: string,
  chainId: number
): TransactionRequest {
  return {
    to: tokenAddress as TransactionRequest['to'],
    from: walletAddress as TransactionRequest['from'],
    data: '0x',
    value: '0',
    chainId: toFrontendChainId(chainId),
  }
}

/**
 * Encode approval transaction
 *
 * @param tokenAddress - Token contract address
 * @param spenderAddress - Spender address (e.g., Permit2)
 * @param amount - Approval amount (as BigNumber or hex string)
 * @param chainId - Chain ID
 * @returns Encoded transaction data
 */
function encodeApprovalTransaction(
  tokenAddress: string,
  spenderAddress: string,
  amount: BigNumber | string,
  chainId: number
): string {
  const provider = getRpcProviderByChainId(chainId)
  if (!provider) {
    throw new Error(`RPC provider not configured for chainId ${chainId}`)
  }

  const tokenContract = new Contract(tokenAddress, ERC20_ABI, provider)
  const amountBN = typeof amount === 'string' ? BigNumber.from(amount) : amount
  return tokenContract.interface.encodeFunctionData('approve', [
    spenderAddress,
    amountBN,
  ])
}

/**
 * Estimate gas for a transaction
 *
 * @param transaction - Transaction request
 * @param fromAddress - From address
 * @param chainId - Chain ID
 * @returns Gas estimate and gas price, or null if estimation failed
 */
async function estimateGasForTransaction(
  transaction: TransactionRequest,
  fromAddress: string,
  chainId: number
): Promise<{ gasLimit: string; gasPrice: string; gasFee: string } | null> {
  try {
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      return null
    }

    const estimatedGas = await provider.estimateGas({
      to: transaction.to,
      data: transaction.data,
      from: fromAddress,
    })

    const gasPrice = await provider.getGasPrice()

    return {
      gasLimit: estimatedGas.toHexString(),
      gasPrice: gasPrice.toHexString(),
      gasFee: estimatedGas.mul(gasPrice).toHexString(),
    }
  } catch (error) {
    logger.warn('Failed to estimate gas for transaction:', {
      transaction,
      fromAddress,
      chainId,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Check if chain supports EIP-1559
 *
 * @param chainId - Chain ID
 * @returns True if chain supports EIP-1559, false otherwise
 */
async function chainSupportsEip1559(chainId: number): Promise<boolean> {
  try {
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      return false
    }

    // Try to get fee data - if it has maxFeePerGas, chain supports EIP-1559
    const feeData = await provider.getFeeData()
    return feeData.maxFeePerGas !== null && feeData.maxFeePerGas !== undefined
  } catch (error) {
    logger.debug('Failed to check EIP-1559 support:', {
      chainId,
      error: error instanceof Error ? error.message : String(error),
    })
    // Default to legacy if check fails
    return false
  }
}

/**
 * Generate legacy gas estimate
 *
 * @param provider - Ethers provider
 * @param gasStrategy - Gas strategy
 * @param inflatedGasLimit - Inflated gas limit
 * @returns Legacy gas estimate
 */
async function generateLegacyGasEstimate(
  provider: any,
  gasStrategy: GasStrategy,
  inflatedGasLimit: BigNumber
): Promise<GasEstimateLegacy> {
  const gasPrice = await provider.getGasPrice()

  // Apply price inflation factor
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
 * Generate gas estimate for a single gas strategy
 *
 * @param transaction - Transaction request
 * @param fromAddress - From address
 * @param chainId - Chain ID
 * @param gasStrategy - Gas strategy to apply
 * @param baseGasLimit - Base gas limit (before inflation)
 * @param supportsEip1559 - Whether chain supports EIP-1559
 * @returns Gas estimate for the strategy, or null if estimation failed
 */
async function generateGasEstimateForStrategy(
  transaction: TransactionRequest,
  fromAddress: string,
  chainId: number,
  gasStrategy: GasStrategy,
  baseGasLimit: BigNumber,
  supportsEip1559: boolean
): Promise<GasEstimate | null> {
  try {
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      return null
    }

    // Apply limit inflation factor
    const inflatedGasLimit = baseGasLimit
      .mul(Math.floor(gasStrategy.limitInflationFactor * 100))
      .div(100)

    if (supportsEip1559) {
      // Generate EIP-1559 gas estimate
      const feeData = await provider.getFeeData()

      if (!feeData.maxFeePerGas || !feeData.maxPriorityFeePerGas) {
        // Fallback to legacy if fee data is incomplete
        return generateLegacyGasEstimate(provider, gasStrategy, inflatedGasLimit)
      }

      // Apply price inflation factor to base fee
      const baseFeePerGas = feeData.maxFeePerGas.sub(feeData.maxPriorityFeePerGas)
      const inflatedBaseFee = baseFeePerGas
        .mul(Math.floor(gasStrategy.priceInflationFactor * 100))
        .div(100)

      // Calculate priority fee with constraints
      let priorityFee = feeData.maxPriorityFeePerGas

      // Apply min/max priority fee constraints if specified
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

      // Apply min priority fee ratio of base fee if specified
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

      const estimate: GasEstimateEip1559 = {
        maxFeePerGas: maxFeePerGas.toHexString(),
        maxPriorityFeePerGas: priorityFee.toHexString(),
        gasLimit: inflatedGasLimit.toHexString(),
        type: FeeType.EIP1559,
        strategy: gasStrategy,
        gasFee: gasFee.toHexString(),
      }

      return estimate
    } else {
      // Generate legacy gas estimate
      return generateLegacyGasEstimate(provider, gasStrategy, inflatedGasLimit)
    }
  } catch (error) {
    logger.warn('Failed to generate gas estimate for strategy:', {
      chainId,
      strategy: gasStrategy,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Generate gas estimates for multiple gas strategies
 *
 * @param transaction - Transaction request
 * @param fromAddress - From address
 * @param chainId - Chain ID
 * @param gasStrategies - Array of gas strategies
 * @returns Array of gas estimates, one for each strategy
 */
async function generateGasEstimates(
  transaction: TransactionRequest,
  fromAddress: string,
  chainId: number,
  gasStrategies: GasStrategy[]
): Promise<GasEstimate[]> {
  if (!gasStrategies || gasStrategies.length === 0) {
    return []
  }

  try {
    // Get base gas limit
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      logger.warn('No provider available for gas estimation', { chainId })
      return []
    }

    const baseGasEstimate = await provider.estimateGas({
      to: transaction.to,
      data: transaction.data,
      from: fromAddress,
    })

    const baseGasLimit = BigNumber.from(baseGasEstimate)

    // Check if chain supports EIP-1559
    const supportsEip1559 = await chainSupportsEip1559(chainId)

    // Generate estimates for each strategy
    const estimates = await Promise.all(
      gasStrategies.map((strategy) =>
        generateGasEstimateForStrategy(
          transaction,
          fromAddress,
          chainId,
          strategy,
          baseGasLimit,
          supportsEip1559
        )
      )
    )

    // Filter out null estimates
    return estimates.filter((estimate): estimate is GasEstimate => estimate !== null)
  } catch (error) {
    logger.warn('Failed to generate gas estimates:', {
      transaction,
      fromAddress,
      chainId,
      error: error instanceof Error ? error.message : String(error),
    })
    return []
  }
}

/**
 * Check approval service
 *
 * Main service function for checking token approval and generating approval transactions.
 * Validates request, checks current allowance, and generates approval/cancel transactions if needed.
 *
 * @param request - Approval request
 * @param config - Optional configuration override
 * @returns Approval response with approval/cancel transactions and gas estimates
 *
 * @example
 * ```typescript
 * const response = await checkApprovalService({
 *   walletAddress: '0x...',
 *   token: '0x...',
 *   amount: '1000',
 *   chainId: 1,
 *   includeGasInfo: true,
 * })
 * ```
 */
// Extend ApprovalRequest to include gasStrategies (frontend sends this but it's not in generated types)
type ApprovalRequestWithGasStrategies = ApprovalRequest & {
  gasStrategies?: GasStrategy[]
}

export async function checkApprovalService(
  request: ApprovalRequestWithGasStrategies,
  config?: Partial<ApprovalConfig>
): Promise<ApprovalResponse> {
  const finalConfig = { ...loadApprovalConfig(), ...config }

  // Validate required fields
  if (!request.token || !request.walletAddress || !request.amount) {
    throw new Error('Missing required fields: token, walletAddress, amount')
  }
  if (request.chainId === undefined || request.chainId === null) {
    throw new Error('Missing required field: chainId')
  }

  // Validate address format
  if (!isValidAddress(request.token) || !isValidAddress(request.walletAddress)) {
    throw new Error('Invalid address format')
  }

  const chainId = request.chainId as number

  // ✅ 检查是否是原生代币（原生代币不需要审批）
  // Check if it's a native token (native tokens don't require approval)
  // ✅ 使用 AddressValidator 检查是否是原生代币（支持 0x0000..., DEFAULT_NATIVE_ADDRESS, NATIVE 等格式）
  // Use AddressValidator to check if it's a native token (supports 0x0000..., DEFAULT_NATIVE_ADDRESS, NATIVE, etc.)
  const { AddressValidator } = await import('../../../graphql/utils/validation.js')
  const { getChainFromChainId } = await import('../../../types/chainInfo.types.js')
  const chain = getChainFromChainId(chainId)

  // ✅ 规范化 token 地址（将 0x0000... 转换为 DEFAULT_NATIVE_ADDRESS）
  // Normalize token address (convert 0x0000... to DEFAULT_NATIVE_ADDRESS)
  const normalizedToken = AddressValidator.normalizeToken(chain || Chain.Ethereum, request.token) ||
                          AddressValidator.normalizeNative(chain || Chain.Ethereum, request.token) ||
                          request.token

  const { currencyFromChainAndAddress, isNativeCurrency } = await import('../../../graphql/utils/currencyResolver.js')
  const currency = chain ? currencyFromChainAndAddress(chain, normalizedToken) : null
  const isNativeToken = currency !== null && isNativeCurrency(currency)

  if (isNativeToken) {
    // ✅ 原生代币不需要审批，返回空交易
    // Native tokens don't require approval, return empty transaction
    const requestId = `req_${getCurrentTimestamp()}_${Math.random().toString(36).slice(2, 11)}`
    logger.debug('Native token approval check: skipping approval (native tokens don\'t require approval)', {
      token: request.token,
      normalizedToken,
      chainId,
      chain,
    })

    // ✅ 创建空交易（原生代币不需要审批）
    // Create empty transaction (native tokens don't require approval)
    const emptyTransaction = createEmptyTransaction(
      normalizedToken,
      request.walletAddress,
      chainId
    )

    return {
      requestId,
      approval: emptyTransaction,
      cancel: emptyTransaction,
    }
  }

  // Get Permit2 address (spender)
  const chainAddresses = await getChainAddresses(chainId)
  if (!chainAddresses.permit2Address) {
    throw new Error(`Permit2 address not configured for chainId ${chainId}`)
  }

  // Get token decimals
  const decimals = await getTokenDecimals(normalizedToken, chainId)
  if (decimals === null) {
    throw new Error('Failed to fetch token decimals')
  }

  // Parse requested amount
  const requestedAmount = parseUnits(request.amount, decimals)

  // Check current allowance
  const currentAllowance = await checkTokenAllowance(
    request.token,
    request.walletAddress,
    chainAddresses.permit2Address,
    chainId,
    finalConfig
  )

  if (currentAllowance === null) {
    throw new Error('Failed to check token allowance')
  }

  // Generate request ID
  const requestId = `req_${getCurrentTimestamp()}_${Math.random().toString(36).slice(2, 11)}`

  // Check if approval is needed
  const needsApproval = currentAllowance.lt(requestedAmount)

  // ✅ Use formatUnits to format amounts for better logging and debugging
  const formattedCurrentAllowance = formatUnits(currentAllowance, decimals)
  const formattedRequestedAmount = formatUnits(requestedAmount, decimals)
  const formattedMaxApproval = formatUnits(BigNumber.from(finalConfig.maxApprovalAmount), decimals)

  logger.debug('Approval check result', {
    token: request.token,
    walletAddress: request.walletAddress,
    chainId,
    currentAllowance: formattedCurrentAllowance,
    requestedAmount: formattedRequestedAmount,
    maxApproval: formattedMaxApproval,
    needsApproval,
    decimals,
  })

  // Create empty transaction (used when no approval needed)
  const emptyTransaction = createEmptyTransaction(
    request.token,
    request.walletAddress,
    chainId
  )

  let approval: TransactionRequest = emptyTransaction
  let cancel: TransactionRequest = emptyTransaction
  let gasFee: string | undefined
  let cancelGasFee: string | undefined

  if (needsApproval) {
    // Check if reset approval is required
    const needsReset = requiresResetApproval(
      currentAllowance,
      requestedAmount,
      finalConfig
    )

    // ✅ Use formatUnits for logging reset approval decision
    if (needsReset) {
      logger.debug('Reset approval required', {
        token: request.token,
        currentAllowance: formattedCurrentAllowance,
        requestedAmount: formattedRequestedAmount,
        maxApproval: formattedMaxApproval,
      })
    }

    // Get max approval amount
    const maxApproval = BigNumber.from(finalConfig.maxApprovalAmount)

    if (needsReset) {
      // First, cancel approval (approve to 0)
      const cancelData = encodeApprovalTransaction(
        request.token,
        chainAddresses.permit2Address,
        BigNumber.from(0),
        chainId
      )
      cancel = {
        to: request.token as TransactionRequest['to'],
        from: request.walletAddress as TransactionRequest['from'],
        data: cancelData,
        value: '0',
        chainId: toFrontendChainId(chainId),
      }

      // Then, approve max amount
      const approvalData = encodeApprovalTransaction(
        request.token,
        chainAddresses.permit2Address,
        maxApproval,
        chainId
      )
      approval = {
        to: request.token as TransactionRequest['to'],
        from: request.walletAddress as TransactionRequest['from'],
        data: approvalData,
        value: '0',
        chainId: toFrontendChainId(chainId),
      }
    } else {
      // Directly approve max amount (standard practice)
      const approvalData = encodeApprovalTransaction(
        request.token,
        chainAddresses.permit2Address,
        maxApproval,
        chainId
      )
      approval = {
        to: request.token as TransactionRequest['to'],
        from: request.walletAddress as TransactionRequest['from'],
        data: approvalData,
        value: '0',
        chainId: toFrontendChainId(chainId),
      }
      // No cancel needed
      cancel = emptyTransaction
    }

      // Estimate gas if requested
      if (request.includeGasInfo && finalConfig.includeGasInfoGasEstimation) {
        try {
          if (approval && approval.data !== '0x') {
            const gasEstimate = await estimateGasForTransaction(
              approval,
              request.walletAddress,
              chainId
            )
            if (gasEstimate) {
              approval.gasLimit = gasEstimate.gasLimit as TransactionRequest['gasLimit']
              approval.gasPrice = gasEstimate.gasPrice as TransactionRequest['gasPrice']
              gasFee = gasEstimate.gasFee
            }
          }

          if (cancel && cancel.data !== '0x') {
            const gasEstimate = await estimateGasForTransaction(
              cancel,
              request.walletAddress,
              chainId
            )
            if (gasEstimate) {
              cancel.gasLimit = gasEstimate.gasLimit as TransactionRequest['gasLimit']
              cancel.gasPrice = gasEstimate.gasPrice as TransactionRequest['gasPrice']
              cancelGasFee = gasEstimate.gasFee
            }
          }
        } catch (gasError) {
          logger.warn('Failed to estimate gas for approval transactions:', {
            error: gasError instanceof Error ? gasError.message : String(gasError),
          })
          // Don't throw error, just don't include gas info
        }
      }
    }

    // Generate gas estimates for multiple strategies (use default urgent strategy when none are provided)
    let gasEstimates: GasEstimate[] = []
    const effectiveGasStrategies: GasStrategy[] =
      request.gasStrategies && request.gasStrategies.length > 0
        ? request.gasStrategies
        : [DEFAULT_GAS_STRATEGY]

    if (needsApproval) {
      try {
        // Generate estimates for approval transaction
        const approvalEstimates = await generateGasEstimates(
          approval,
          request.walletAddress,
          chainId,
          effectiveGasStrategies
        )

        // If cancel is needed, generate estimates for cancel transaction too
        // Note: We use the same estimates for both, as they're similar transactions
        // In practice, cancel transactions might have slightly different gas costs
        if (cancel && cancel.data !== '0x') {
          const cancelEstimates = await generateGasEstimates(
            cancel,
            request.walletAddress,
            chainId,
            effectiveGasStrategies
          )

          // Combine estimates (prefer cancel estimates if available, otherwise use approval estimates)
          gasEstimates = cancelEstimates.length > 0 ? cancelEstimates : approvalEstimates
        } else {
          gasEstimates = approvalEstimates
        }

        // Update gasFee from the first (active) estimate if available and not already set
        if (gasEstimates.length > 0 && !gasFee) {
          const activeEstimate = gasEstimates[0]
          if (activeEstimate.gasFee) {
            gasFee = activeEstimate.gasFee
          }
        }
      } catch (error) {
        logger.warn('Failed to generate gas estimates:', {
          error: error instanceof Error ? error.message : String(error),
          chainId,
          hasStrategies: !!request.gasStrategies && request.gasStrategies.length > 0,
        })
        // Continue without gasEstimates - they're optional
      }
    }

  // Frontend expects null when no approval is needed (see useTokenApprovalInfo.ts line 133)
  // Validation schema allows null (ApprovalResponseSchema), but generated types don't
  // We'll return null to match frontend expectations and validation schema
  // Also include gasEstimates if available (frontend expects this field)
  const response: ApprovalResponse & { gasEstimates?: GasEstimate[] } = {
    requestId,
    // Return null when no approval needed, otherwise return the approval transaction
    approval: needsApproval ? approval : (null as unknown as TransactionRequest),
    // Return null when no cancel needed, otherwise return the cancel transaction
    cancel: needsApproval && requiresResetApproval(currentAllowance, requestedAmount, finalConfig)
      ? cancel
      : (null as unknown as TransactionRequest),
    ...(gasFee && { gasFee }),
    ...(cancelGasFee && { cancelGasFee }),
    ...(gasEstimates.length > 0 && { gasEstimates }),
  }

  // ✅ Use formatUnits for final logging summary
  logger.info('Approval service completed', {
    requestId,
    token: request.token,
    walletAddress: request.walletAddress,
    chainId,
    needsApproval,
    currentAllowance: formattedCurrentAllowance,
    requestedAmount: formattedRequestedAmount,
    hasApprovalTx: needsApproval && approval.data !== '0x',
    hasCancelTx: needsApproval && cancel.data !== '0x',
    hasGasInfo: !!gasFee || gasEstimates.length > 0,
  })

  return response
}

/**
 * Check if token0 and token1 (and optionally position token) need approval for LP operations.
 * Reuses checkApprovalService for each token; position token approval is left null (future).
 */
export async function checkApprovalLPService(
  request: CheckApprovalLPRequest
): Promise<CheckApprovalLPResponse> {
  const config = loadApprovalConfig()
  const maxAmount = config.maxApprovalAmount

  if (!request.walletAddress || !request.chainId || !request.token0 || !request.token1) {
    throw new Error('Missing required fields: walletAddress, chainId, token0, token1')
  }
  if (!isValidAddress(request.token0) || !isValidAddress(request.token1) || !isValidAddress(request.walletAddress)) {
    throw new Error('Invalid address format in token0, token1, or walletAddress')
  }

  const amount0 = request.amount0 ?? maxAmount
  const amount1 = request.amount1 ?? maxAmount
  const includeGasInfo = request.simulateTransaction === true

  const [res0, res1] = await Promise.all([
    checkApprovalService({
      walletAddress: request.walletAddress,
      token: request.token0,
      amount: amount0,
      chainId: request.chainId as number,
      includeGasInfo,
    }),
    checkApprovalService({
      walletAddress: request.walletAddress,
      token: request.token1,
      amount: amount1,
      chainId: request.chainId as number,
      includeGasInfo,
    }),
  ])

  const requestId = res0.requestId

  const response: CheckApprovalLPResponse = {
    requestId,
    token0Approval: res0.approval,
    token1Approval: res1.approval,
    token0Cancel: res0.cancel,
    token1Cancel: res1.cancel,
    ...(res0.gasFee != null && { gasFeeToken0Approval: res0.gasFee }),
    ...(res1.gasFee != null && { gasFeeToken1Approval: res1.gasFee }),
    ...(res0.cancelGasFee != null && { gasFeeToken0Cancel: res0.cancelGasFee }),
    ...(res1.cancelGasFee != null && { gasFeeToken1Cancel: res1.cancelGasFee }),
  }

  return response
}

