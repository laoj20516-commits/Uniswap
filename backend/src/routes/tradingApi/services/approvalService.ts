/**
 * Approval Service
 *
 * Service for checking token approval status and generating approval transactions.
 * Handles token allowance checking, approval transaction encoding, and gas estimation.
 */

import { getLogger } from '../../../utils/logger.js'
import { withAnvilE2eLocalRpcGate } from '../../../utils/anvilE2eLocalRpcGate.js'
import { withRpcOperationTimeout, withServiceDeadline } from '../../../utils/rpcOperationTimeout.js'
import { getRpcProviderByChainId } from '../../../utils/rpc.js'
import { isLocalAnvilForkExclusiveQuoteMode } from '../../../services/config/quoteDataSourceConfig.js'
import { readErc20Allowance, readErc20ApprovalInputs, readErc20Decimals } from './approvalOnChainReads.js'
import { Contract } from '@ethersproject/contracts'
import { BigNumber } from '@ethersproject/bignumber'
import { parseUnits, formatUnits } from '@ethersproject/units'
import { Chain } from '../../../types/chain.js'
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
import { isValidAddress, isNativeTokenAddress } from '../../../graphql/utils/validation.js'
import { getChainFromChainId } from '../../../constants/chainAddresses.js'
import { generateRequestId } from '../../../services/hash-helpers.js'
import {
  loadApprovalConfig,
  type ApprovalConfig,
} from '../config/approvalConfig.js'
import { ERC20_APPROVAL_ABI } from '../../../constants/abis.js'
import {
  DEFAULT_GAS_STRATEGY,
  FeeType,
  generateGasEstimates,
  generateGasEstimatesWithBaseGasLimit,
  type GasEstimate,
  type GasStrategy,
} from './gasEstimates.js'
import { shouldAttemptLiveEstimateGas, shouldSkipLiveFeeDataRpc, buildApprovalGasEstimatesFromLocalFallback } from './quoteGasEstimate.js'
import { encodePermit2ApproveCalldata } from 'utilities/src/calldata/encodePermit2ApproveCalldata.js'

/** Conservative ERC-20 approve gas floor (matches frontend `DEFAULT_APPROVE_FALLBACK_GAS_UNITS`). */
const DEFAULT_APPROVE_FALLBACK_GAS_UNITS = 65_000

/**
 * Embed gasLimit (+ fee fields) on approve/cancel calldata — same contract as
 * {@link attachLpTransactionGas} / classic swap: wallet `sendTransaction` must be
 * broadcast-ready so the browser does not re-run `eth_estimateGas` via `/api/rpc`
 * (Anvil E2E: live estimate is skipped; without embedded gas, saga stalls after
 * TokenApproval initiated with zero `eth_sendTransaction`).
 */
function applyGasEstimateToApprovalTransaction(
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

/**
 * Approval gas estimates — same official order as {@link resolveClassicGasEstimates} in quoteGasEstimate.ts:
 * 1) live eth_estimateGas when allowed (real wallet + non-local RPC)
 * 2) generateGasEstimatesWithBaseGasLimit(approve fallback units) + live fee data
 */
async function resolveApprovalGasEstimates(
  transaction: TransactionRequest,
  fromAddress: string,
  chainId: number,
  gasStrategies: GasStrategy[],
): Promise<GasEstimate[]> {
  if (shouldAttemptLiveEstimateGas(fromAddress)) {
    const live = await generateGasEstimates(
      transaction,
      fromAddress,
      chainId,
      gasStrategies,
      'approval',
    )
    if (live.length > 0) {
      return live
    }
  } else {
    getLogger().debug('approvalService', 'resolveApprovalGasEstimates', 'Skip eth_estimateGas (probe sender or local RPC)', {
      chainId,
      fromAddress,
    })
  }

  if (shouldSkipLiveFeeDataRpc()) {
    const localEstimates = await buildApprovalGasEstimatesFromLocalFallback(
      BigNumber.from(DEFAULT_APPROVE_FALLBACK_GAS_UNITS),
      chainId,
      gasStrategies,
    )
    if (localEstimates.length > 0) {
      getLogger().debug(
        'approvalService',
        'resolveApprovalGasEstimates',
        'local Anvil: approval gasEstimates from configured gas price (no fork getFeeData)',
        {
          chainId,
          fromAddress,
          baseGasLimit: DEFAULT_APPROVE_FALLBACK_GAS_UNITS,
        },
      )
      return localEstimates
    }
  }

  return generateGasEstimatesWithBaseGasLimit(
    transaction,
    fromAddress,
    chainId,
    gasStrategies,
    BigNumber.from(DEFAULT_APPROVE_FALLBACK_GAS_UNITS),
    'approvalService',
  )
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

  try {
    return await readErc20Allowance(
      tokenAddress,
      ownerAddress,
      spenderAddress,
      chainId,
      finalConfig.allowanceCheckTimeout,
    )
  } catch (error) {
    if (error instanceof Error && error.message.includes('Allowance check timeout')) {
      getLogger().warn(`Allowance check timeout for ${tokenAddress} on chain ${chainId}`)
      return null
    }
    getLogger().error(`Error checking allowance for ${tokenAddress}:`, {
      tokenAddress,
      ownerAddress,
      spenderAddress,
      chainId,
      error: error instanceof Error ? error.message : String(error),
    })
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
  chainId: number,
  config?: Partial<ApprovalConfig>,
): Promise<number | null> {
  const finalConfig = { ...loadApprovalConfig(), ...config }
  try {
    return await readErc20Decimals(tokenAddress, chainId, finalConfig.allowanceCheckTimeout)
  } catch (error) {
    if (error instanceof Error && error.message.includes('Token decimals read timeout')) {
      getLogger().warn(`Token decimals fetch timeout for ${tokenAddress} on chain ${chainId}`)
      return null
    }
    getLogger().error(`Error fetching decimals for ${tokenAddress}:`, {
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

  const tokenContract = new Contract(tokenAddress, ERC20_APPROVAL_ABI, provider)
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
  chainId: number,
  config?: Partial<ApprovalConfig>,
): Promise<{ gasLimit: string; gasPrice: string; gasFee: string } | null> {
  const finalConfig = { ...loadApprovalConfig(), ...config }
  try {
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      return null
    }

    const [estimatedGas, gasPrice] = await Promise.all([
      withAnvilE2eLocalRpcGate(() =>
        withRpcOperationTimeout(
          provider.estimateGas({
            to: transaction.to,
            data: transaction.data,
            from: fromAddress,
          }),
          finalConfig.allowanceCheckTimeout,
          'Gas estimation',
        ),
      ),
      withAnvilE2eLocalRpcGate(() =>
        withRpcOperationTimeout(
          provider.getGasPrice(),
          finalConfig.allowanceCheckTimeout,
          'Gas price fetch',
        ),
      ),
    ])

    return {
      gasLimit: estimatedGas.toHexString(),
      gasPrice: gasPrice.toHexString(),
      gasFee: estimatedGas.mul(gasPrice).toHexString(),
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('timeout')) {
      getLogger().warn('Gas estimation timed out for approval transaction:', {
        transaction,
        fromAddress,
        chainId,
      })
    } else {
      getLogger().warn('Failed to estimate gas for transaction:', {
        transaction,
        fromAddress,
        chainId,
        error: error instanceof Error ? error.message : String(error),
      })
    }
    return null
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
  // Anvil E2E: wait out the exclusive RPC queue *before* starting the handler deadline so
  // queue wait behind AlphaRouter SOR does not 504 with eth_call never running.
  // Do **not** hold the gate across the full handler (gas estimation) — that starves SOR
  // and causes warm/UI quote 504s. Per-RPC reads already start their timers after acquire.
  if (isLocalAnvilForkExclusiveQuoteMode()) {
    await withAnvilE2eLocalRpcGate(async () => undefined)
  }
  return withServiceDeadline(
    () => executeCheckApprovalService(request, finalConfig),
    finalConfig.requestDeadlineMs,
    'check_approval',
  )
}

async function executeCheckApprovalService(
  request: ApprovalRequestWithGasStrategies,
  finalConfig: ApprovalConfig,
): Promise<ApprovalResponse> {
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

  const chainForNative = chain || Chain.Ethereum
  if (
    isNativeTokenAddress(request.token, chainForNative) ||
    isNativeTokenAddress(normalizedToken, chainForNative)
  ) {
    const requestId = generateRequestId('approval')
    getLogger().debug('Native token approval check: skipping approval (native tokens don\'t require approval)', {
      token: request.token,
      normalizedToken,
      chainId,
      chain,
    })
    return {
      requestId,
      approval: null,
      cancel: null,
    }
  }

  const { currencyFromChainAndAddress, isNativeCurrency } = await import('../../../graphql/utils/currencyResolver.js')
  const currency = chain ? currencyFromChainAndAddress(chain, normalizedToken) : null
  const isNativeToken = currency !== null && isNativeCurrency(currency)

  if (isNativeToken) {
    const requestId = generateRequestId('approval')
    getLogger().debug('Native token approval check: skipping approval (native tokens don\'t require approval)', {
      token: request.token,
      normalizedToken,
      chainId,
      chain,
    })

    return {
      requestId,
      approval: null,
      cancel: null,
    }
  }

  // Get Permit2 address (spender)
  const chainAddresses = await getChainAddresses(chainId)
  if (!chainAddresses.permit2Address) {
    throw new Error(`Permit2 address not configured for chainId ${chainId}`)
  }

  // Fetch decimals + allowance in one bounded RPC round-trip (failover-aware).
  const approvalInputs = await readErc20ApprovalInputs(
    normalizedToken,
    request.walletAddress,
    chainAddresses.permit2Address,
    chainId,
    finalConfig.allowanceCheckTimeout,
  )

  if (!approvalInputs) {
    throw new Error('Failed to check token allowance')
  }

  const { decimals, allowance: currentAllowance } = approvalInputs

  if (decimals === null || decimals === undefined) {
    throw new Error('Failed to fetch token decimals')
  }

  const requestedAmount = parseUnits(request.amount, decimals)

  // Generate request ID
  const requestId = generateRequestId('approval')

  // Check if approval is needed
  const needsApproval = currentAllowance.lt(requestedAmount)

  // ✅ Use formatUnits to format amounts for better logging and debugging
  const formattedCurrentAllowance = formatUnits(currentAllowance, decimals)
  const formattedRequestedAmount = formatUnits(requestedAmount, decimals)
  const formattedMaxApproval = formatUnits(BigNumber.from(finalConfig.maxApprovalAmount), decimals)

  getLogger().debug('Approval check result', {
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
      getLogger().debug('Reset approval required', {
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

      // Legacy gasLimit/gasPrice on tx — only when live estimateGas is allowed (quoteGasEstimate parity).
      if (
        request.includeGasInfo &&
        finalConfig.includeGasInfoGasEstimation &&
        shouldAttemptLiveEstimateGas(request.walletAddress)
      ) {
        try {
          const [approvalGasEstimate, cancelGasEstimate] = await Promise.all([
            approval && approval.data !== '0x'
              ? estimateGasForTransaction(approval, request.walletAddress, chainId, finalConfig)
              : Promise.resolve(null),
            cancel && cancel.data !== '0x'
              ? estimateGasForTransaction(cancel, request.walletAddress, chainId, finalConfig)
              : Promise.resolve(null),
          ])

          if (approvalGasEstimate) {
            approval.gasLimit = approvalGasEstimate.gasLimit as TransactionRequest['gasLimit']
            approval.gasPrice = approvalGasEstimate.gasPrice as TransactionRequest['gasPrice']
            gasFee = approvalGasEstimate.gasFee
          }

          if (cancelGasEstimate) {
            cancel.gasLimit = cancelGasEstimate.gasLimit as TransactionRequest['gasLimit']
            cancel.gasPrice = cancelGasEstimate.gasPrice as TransactionRequest['gasPrice']
            cancelGasFee = cancelGasEstimate.gasFee
          }
        } catch (gasError) {
          getLogger().warn('Failed to estimate gas for approval transactions:', {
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
        const [approvalEstimates, cancelEstimates] = await Promise.all([
          resolveApprovalGasEstimates(
            approval,
            request.walletAddress,
            chainId,
            effectiveGasStrategies,
          ),
          cancel && cancel.data !== '0x'
            ? resolveApprovalGasEstimates(
                cancel,
                request.walletAddress,
                chainId,
                effectiveGasStrategies,
              )
            : Promise.resolve([] as GasEstimate[]),
        ])

        // Combine estimates (prefer cancel estimates if available, otherwise use approval estimates)
        gasEstimates = cancelEstimates.length > 0 ? cancelEstimates : approvalEstimates

        // Always embed gas on approval/cancel txs when strategy estimates exist (LP/swap parity).
        // Legacy live estimateGas above may already set gasLimit on non-Anvil; skip if present.
        if (approvalEstimates.length > 0 && approval.data !== '0x' && !approval.gasLimit) {
          approval = applyGasEstimateToApprovalTransaction(approval, approvalEstimates[0])
        }
        if (
          cancelEstimates.length > 0 &&
          cancel.data !== '0x' &&
          !cancel.gasLimit
        ) {
          cancel = applyGasEstimateToApprovalTransaction(cancel, cancelEstimates[0])
        }

        // Update gasFee from the first (active) estimate if available and not already set
        if (gasEstimates.length > 0 && !gasFee) {
          const activeEstimate = gasEstimates[0]
          if (activeEstimate.gasFee) {
            gasFee = activeEstimate.gasFee
          }
        }
      } catch (error) {
        getLogger().warn('Failed to generate gas estimates:', {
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
    approval: needsApproval ? approval : null,
    // Return null when no cancel needed, otherwise return the cancel transaction
    cancel: needsApproval && requiresResetApproval(currentAllowance, requestedAmount, finalConfig)
      ? cancel
      : null,
    ...(gasFee && { gasFee }),
    ...(cancelGasFee && { cancelGasFee }),
    ...(gasEstimates.length > 0 && { gasEstimates }),
  }

  // ✅ Use formatUnits for final logging summary
  getLogger().info('Approval service completed', {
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

function lpHooksFromApprovalRequest(request: CheckApprovalLPRequest): string | undefined {
  const rec = request as CheckApprovalLPRequest & {
    hooks?: unknown
    position?: { hooks?: unknown; pool?: { hooks?: unknown } }
  }
  if (typeof rec.hooks === 'string' && rec.hooks.length > 0) {
    return rec.hooks
  }
  if (typeof rec.position?.hooks === 'string' && rec.position.hooks.length > 0) {
    return rec.position.hooks
  }
  if (typeof rec.position?.pool?.hooks === 'string' && rec.position.pool.hooks.length > 0) {
    return rec.position.pool.hooks
  }
  return undefined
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
  const chainId = request.chainId as number
  const chain = getChainFromChainId(chainId)

  const [res0, res1] = await Promise.all([
    checkApprovalService({
      walletAddress: request.walletAddress,
      token: request.token0,
      amount: amount0,
      chainId,
      includeGasInfo,
    }),
    checkApprovalService({
      walletAddress: request.walletAddress,
      token: request.token1,
      amount: amount1,
      chainId,
      includeGasInfo,
    }),
  ])

  const requestId = res0.requestId

  // V4 PositionManager / V3 NPM pull ERC-20s via Permit2 — require Permit2→spender allowance.
  const protocol = String((request as { protocol?: string }).protocol ?? '').toUpperCase()
  const isV4 = protocol === 'V4' || protocol === 'PROTOCOL_VERSION_V4'
  const { getV4PositionManagerAddress, getNPMAddress } = await import('../config/lpServiceConfig.js')
  const lpHooks = lpHooksFromApprovalRequest(request)
  const lpSpender = isV4 ? getV4PositionManagerAddress(chainId, lpHooks) : getNPMAddress(chainId)

  // OpenAPI: generatePermitAsTransaction=false (default) → EIP-712 permitData for V4;
  // true → on-chain Permit2.approve txs (wallet / 5792). V3 stays on-chain (FE has no batchPermitData).
  const generatePermitAsTransaction = (request as { generatePermitAsTransaction?: boolean })
    .generatePermitAsTransaction === true
  const useTypedPermit = isV4 && !generatePermitAsTransaction && Boolean(lpSpender)

  let token0PermitTransaction: TransactionRequest | undefined
  let token1PermitTransaction: TransactionRequest | undefined
  let permitData: CheckApprovalLPResponse['permitData']

  if (useTypedPermit && lpSpender) {
    const { probeLpPermit2Need, buildLpPermitTypedData } = await import('./buildLpPermitTypedData.js')
    const [need0, need1] = await Promise.all([
      probeLpPermit2Need({
        walletAddress: request.walletAddress,
        token: request.token0,
        amountRaw: amount0,
        chainId,
        spender: lpSpender,
        timeoutMs: config.allowanceCheckTimeout,
        isNative: Boolean(chain && isNativeTokenAddress(request.token0, chain)),
      }),
      probeLpPermit2Need({
        walletAddress: request.walletAddress,
        token: request.token1,
        amountRaw: amount1,
        chainId,
        spender: lpSpender,
        timeoutMs: config.allowanceCheckTimeout,
        isNative: Boolean(chain && isNativeTokenAddress(request.token1, chain)),
      }),
    ])
    permitData = buildLpPermitTypedData({
      chainId,
      spender: lpSpender,
      needs: [need0, need1],
    })
  } else {
    [token0PermitTransaction, token1PermitTransaction] = await Promise.all([
      buildLpPermit2ApproveIfNeeded({
        walletAddress: request.walletAddress,
        token: request.token0,
        amountRaw: amount0,
        chainId,
        chain,
        spender: lpSpender,
        timeoutMs: config.allowanceCheckTimeout,
      }),
      buildLpPermit2ApproveIfNeeded({
        walletAddress: request.walletAddress,
        token: request.token1,
        amountRaw: amount1,
        chainId,
        chain,
        spender: lpSpender,
        timeoutMs: config.allowanceCheckTimeout,
      }),
    ])
  }

  const response: CheckApprovalLPResponse = {
    requestId,
    token0Approval: res0.approval ?? undefined,
    token1Approval: res1.approval ?? undefined,
    token0Cancel: res0.cancel ?? undefined,
    token1Cancel: res1.cancel ?? undefined,
    ...(permitData != null && { permitData }),
    ...(token0PermitTransaction != null && { token0PermitTransaction }),
    ...(token1PermitTransaction != null && { token1PermitTransaction }),
    ...(res0.gasFee != null && { gasFeeToken0Approval: res0.gasFee }),
    ...(res1.gasFee != null && { gasFeeToken1Approval: res1.gasFee }),
    ...(res0.cancelGasFee != null && { gasFeeToken0Cancel: res0.cancelGasFee }),
    ...(res1.cancelGasFee != null && { gasFeeToken1Cancel: res1.cancelGasFee }),
  }

  return response
}

const PERMIT2_APPROVE_EXPIRATION_SECONDS = 60 * 60 * 24 * 30
const PERMIT2_UINT160_MAX = BigNumber.from(2).pow(160).sub(1)

async function buildLpPermit2ApproveIfNeeded(params: {
  walletAddress: string
  token: string
  amountRaw: string
  chainId: number
  chain: ReturnType<typeof getChainFromChainId>
  spender: string | null
  timeoutMs: number
}): Promise<TransactionRequest | undefined> {
  const { walletAddress, token, amountRaw, chainId, chain, spender, timeoutMs } = params
  if (!spender || !chain || isNativeTokenAddress(token, chain)) {
    return undefined
  }

  const { readPermit2AllowanceForSpender } = await import('./approvalOnChainReads.js')
  const { getPermit2Address } = await import('../../../utils/permit2address.js')

  let requestedAmount: BigNumber
  try {
    requestedAmount = BigNumber.from(amountRaw)
  } catch {
    return undefined
  }

  let allowance
  try {
    allowance = await readPermit2AllowanceForSpender(
      walletAddress,
      token,
      spender,
      chainId,
      timeoutMs,
    )
  } catch (error) {
    getLogger().warn('LP Permit2 allowance check failed; returning approve tx', {
      token,
      spender,
      chainId,
      error: error instanceof Error ? error.message : String(error),
    })
    allowance = null
  }
  const nowTimestampS = Math.floor(Date.now() / 1000)
  const sufficient =
    allowance != null &&
    allowance.amount.gte(requestedAmount) &&
    allowance.expiration.gt(nowTimestampS)
  if (sufficient) {
    return undefined
  }

  const expiration = nowTimestampS + PERMIT2_APPROVE_EXPIRATION_SECONDS
  const data = encodePermit2ApproveCalldata(
    token,
    spender,
    BigInt(PERMIT2_UINT160_MAX.toString()),
    expiration,
  )
  return {
    to: getPermit2Address(chainId),
    from: walletAddress,
    data,
    value: '0',
    chainId: chainId as TransactionRequest['chainId'],
  }
}

