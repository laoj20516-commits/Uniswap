/**
 * Send Service
 *
 * Service for creating send transactions.
 * Handles transaction building, gas estimation, and gas fee USD calculation.
 * Supports optional gasStrategies (same as Approval/Swap) and returns gasEstimates when provided.
 */

import { getLogger } from '../../../utils/logger.js'
import { getRpcProviderByChainId } from '../../../utils/rpc.js'
import { BigNumber } from '@ethersproject/bignumber'
import { formatUnits, parseUnits } from '@ethersproject/units'
import { Contract } from '@ethersproject/contracts'
import type {
  CreateSendRequest,
  CreateSendResponse,
  TransactionRequest,
  gasFee,
  gasFeeUSD,
} from '../../../types/tradingApi.js'
import {
  generateGasEstimates,
  DEFAULT_GAS_STRATEGY,
  type GasStrategy,
  type GasEstimate,
} from './swapService.js'
// ✅ 从 TransactionRequest 类型中提取 ChainId 类型（确保类型匹配）
// Extract ChainId type from TransactionRequest type (ensures type matching)
type FrontendChainId = TransactionRequest['chainId']
import { loadSendServiceConfig } from '../config/sendServiceConfig.js'
import { generateRequestId } from '../../../services/hash-helpers.js'
import { convertCurrency } from '../../../graphql/services/currencyService.js'
import { Currency } from '../../../types/graphql.js'
import { ERC20_TRANSFER_ABI } from '../../../constants/abis.js'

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
 * Get token decimals from on-chain contract
 *
 * @param tokenAddress - Token contract address
 * @param chainId - Chain ID
 * @returns Token decimals, or null if fetch failed
 */
async function getTokenDecimals(
  tokenAddress: string,
  chainId: number
): Promise<number | null> {
  try {
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      getLogger().debug(
        `getTokenDecimals: RPC provider not available for chainId ${chainId}`
      )
      return null
    }

    const tokenContract = new Contract(tokenAddress, ERC20_TRANSFER_ABI, provider)
    const decimals = await tokenContract.decimals()
    return decimals
  } catch (error) {
    getLogger().error(`Error fetching decimals for ${tokenAddress}:`, {
      tokenAddress,
      chainId,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Calculate gas fee from transaction
 * Returns gas fee as string (wei units) matching gasFee type
 */
function calculateGasFee(transaction: TransactionRequest): gasFee | undefined {
  if (!transaction.gasLimit || !transaction.gasPrice) {
    return undefined
  }

  const gasLimitBN = BigNumber.from(transaction.gasLimit)
  const gasPriceBN = BigNumber.from(transaction.gasPrice)
  const gasFeeBN = gasLimitBN.mul(gasPriceBN)
  const gasFeeWei = gasFeeBN.toString()

  getLogger().debug('sendService', 'calculateGasFee', 'Gas fee calculated', {
    gasLimit: transaction.gasLimit,
    gasPrice: transaction.gasPrice,
    gasFeeWei,
  })

  return gasFeeWei
}

/**
 * Calculate gas fee in USD
 *
 * @param gasFeeWei - Gas fee in wei
 * @param chainId - Chain ID
 * @param config - Service configuration
 * @returns Gas fee in USD as string, or undefined if calculation failed
 */
async function calculateGasFeeUSD(
  gasFeeWei: string | undefined,
  chainId: number,
  config: ReturnType<typeof loadSendServiceConfig>
): Promise<gasFeeUSD | undefined> {
  if (!gasFeeWei || !config.enableGasFeeUSD) {
    return undefined
  }

  try {
    // Get ETH price in USD using currency service
    // Note: This assumes the native token is ETH or ETH-equivalent
    // For other chains, we'd need to map chainId to the appropriate native token
    // Convert 1 ETH to USD to get the exchange rate
    const ethToUsdResult = await convertCurrency(
      { currency: Currency.Eth, value: 1 },
      Currency.Usd
    )

    if (!ethToUsdResult) {
      getLogger().warn('sendService', 'calculateGasFeeUSD', 'Failed to fetch ETH/USD price', {
        chainId,
      })
      return undefined
    }

    // Convert gas fee from wei to ETH, then to USD
    const gasFeeETH = formatUnits(BigNumber.from(gasFeeWei), 18)
    const gasFeeUSDValue = parseFloat(gasFeeETH) * ethToUsdResult.value

    // Format to string with appropriate precision
    const gasFeeUSDString = gasFeeUSDValue.toFixed(6)

    getLogger().debug('sendService', 'calculateGasFeeUSD', 'Gas fee USD calculated', {
      chainId,
      gasFeeWei,
      gasFeeETH,
      ethPriceUSD: ethToUsdResult.value,
      gasFeeUSD: gasFeeUSDString,
    })

    return gasFeeUSDString
  } catch (error) {
    getLogger().warn('sendService', 'calculateGasFeeUSD', 'Failed to calculate gas fee USD', {
      chainId,
      gasFeeWei,
      error: error instanceof Error ? error.message : String(error),
    })
    return undefined
  }
}

/**
 * Create send transaction
 *
 * @param request - CreateSendRequest containing sender, recipient, token, amount; optional gasStrategies (frontend patch)
 * @param config - Optional configuration override
 * @returns CreateSendResponse with transaction request, gas fees, and optional gasEstimates when gasStrategies provided
 */
export async function createSendService(
  request: CreateSendRequest & { gasStrategies?: GasStrategy[] },
  config?: Partial<ReturnType<typeof loadSendServiceConfig>>
): Promise<CreateSendResponse & { gasEstimates?: GasEstimate[] }> {
  const finalConfig = { ...loadSendServiceConfig(), ...config }
  const requestId = generateRequestId('req')

  try {
    // Validate required fields (chainId 必填，与前端 CreateSendRequest 一致，无后端默认值)
    if (!request.token || !request.amount || !request.sender || !request.recipient) {
      throw new Error('Missing required fields: token, amount, sender, recipient')
    }
    if (request.chainId === undefined || request.chainId === null) {
      throw new Error('chainId is required (same as frontend CreateSendRequest)')
    }
    const chainId = Number(request.chainId)

    // Get token decimals
    const decimals = await getTokenDecimals(request.token, chainId)
    if (decimals === null) {
      throw new Error('Failed to fetch token decimals')
    }

    // Parse amount
    const amountBN = parseUnits(request.amount, decimals)

    // Encode ERC20 transfer call
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      throw new Error(`RPC provider not configured for chainId ${chainId}`)
    }

    const tokenContract = new Contract(request.token, ERC20_TRANSFER_ABI, provider)

    // ERC20 transfer(address to, uint256 amount)
    const transferData = tokenContract.interface.encodeFunctionData('transfer', [
      request.recipient,
      amountBN,
    ])

    // Build transaction request
    const sendTransaction: TransactionRequest = {
      to: request.token,
      from: request.sender,
      data: transferData,
      value: '0',
      chainId: toFrontendChainId(chainId),
    }

    // Estimate gas (always include gas info as per API spec)
    try {
      const estimatedGas = await provider.estimateGas({
        to: sendTransaction.to,
        data: sendTransaction.data,
        from: request.sender,
      })

      const gasPrice = await provider.getGasPrice()

      // Apply gas price multiplier for safety
      const adjustedGasPrice = gasPrice.mul(Math.floor(finalConfig.gasPriceMultiplier * 100)).div(100)

      sendTransaction.gasLimit = estimatedGas.toHexString()
      sendTransaction.gasPrice = adjustedGasPrice.toString() as TransactionRequest['gasPrice']
    } catch (gasError) {
      getLogger().warn('sendService', 'createSendService', 'Failed to estimate gas', {
        requestId,
        chainId,
        error: gasError instanceof Error ? gasError.message : String(gasError),
      })
      // Continue without gas info - API spec says "always includes" but we'll handle gracefully
    }

    // Calculate gas fee
    const gasFee = calculateGasFee(sendTransaction)

    // Calculate gas fee USD
    const gasFeeUSD = await calculateGasFeeUSD(gasFee, chainId, finalConfig)

    // Gas estimates for multiple strategies (same shape as Approval/Swap; frontend sends gasStrategies, expects gasEstimates)
    let gasEstimates: GasEstimate[] = []
    const effectiveGasStrategies: GasStrategy[] =
      request.gasStrategies && request.gasStrategies.length > 0
        ? request.gasStrategies
        : [DEFAULT_GAS_STRATEGY]
    try {
      gasEstimates = await generateGasEstimates(
        sendTransaction,
        request.sender,
        chainId,
        effectiveGasStrategies
      )
    } catch (gasEstError) {
      getLogger().warn('sendService', 'createSendService', 'Failed to generate gas estimates', {
        requestId,
        chainId,
        error: gasEstError instanceof Error ? gasEstError.message : String(gasEstError),
      })
    }

    const response: CreateSendResponse & { gasEstimates?: GasEstimate[] } = {
      requestId,
      send: sendTransaction,
      ...(gasFee && { gasFee }),
      ...(gasFeeUSD && { gasFeeUSD }),
      ...(gasEstimates.length > 0 && { gasEstimates }),
    }

    // Format gas fee for logging
    const gasFeeFormatted = gasFee ? formatUnits(BigNumber.from(gasFee), 18) : 'N/A'

    getLogger().info('sendService', 'createSendService', 'Send transaction created', {
      requestId,
      chainId,
      token: request.token,
      sender: request.sender,
      recipient: request.recipient,
      amount: request.amount,
      gasLimit: sendTransaction.gasLimit,
      gasPrice: sendTransaction.gasPrice,
      gasFee: gasFee || 'N/A',
      gasFeeFormatted: gasFee ? `${gasFeeFormatted} ETH` : 'N/A',
      gasFeeUSD: gasFeeUSD || 'N/A',
    })

    return response
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    getLogger().error('sendService', 'createSendService', 'Failed to create send transaction', {
      requestId,
      error: errorMessage,
    })
    throw error
  }
}

