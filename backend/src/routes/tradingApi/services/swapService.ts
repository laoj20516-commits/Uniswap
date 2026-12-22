/**
 * Swap Service
 *
 * Service for creating swap transactions from quotes.
 * Handles transaction building, gas estimation, and simulation.
 */

import { getLogger } from '../../../utils/logger.js'
import { getRpcProviderByChainId } from '../../../utils/rpc.js'
import { BigNumber } from '@ethersproject/bignumber'
import { formatUnits } from '@ethersproject/units'
import { Contract } from '@ethersproject/contracts'
import { Interface } from '@ethersproject/abi'
import { AddressValidator } from '../../../graphql/utils/validation.js'
import type {
  CreateSwapRequest,
  CreateSwapResponse,
  TransactionRequest,
  Quote,
  ClassicQuote,
  BridgeQuote,
  WrapUnwrapQuote,
  gasFee,
} from '../../../types/tradingApi.js'
// ✅ 从 TransactionRequest 类型中提取 ChainId 类型（确保类型匹配）
// Extract ChainId type from TransactionRequest type (ensures type matching)
type FrontendChainId = TransactionRequest['chainId']
import { loadSwapServiceConfig } from '../config/swapServiceConfig.js'
import { getGasPrice } from '../../../services/quoteService.blockchain.js'
import { ChainId } from '../../../types/tradingApi.js'
import { NATIVE_ADDRESS_FOR_TRADING_API, UNCONNECTED_ADDRESS } from '../../../constants/chainAddresses.js'
import { getChainAddresses, getActualChainIdForWormholeToken } from '../../../services/quoteService.addresses.js'
import { generateRequestId } from '../../../services/hash-helpers.js'
import {
  DEFAULT_GAS_STRATEGY,
  FeeType,
  generateGasEstimates,
  generateGasEstimatesWithBaseGasLimit,
  type GasEstimate,
  type GasStrategy,
} from './gasEstimates.js'

export type { GasStrategy, GasEstimate }
export { DEFAULT_GAS_STRATEGY, generateGasEstimates, generateGasEstimatesWithBaseGasLimit }

// WETH ABI (仅包含 deposit 和 withdraw 函数)
const WETH_ABI = [
  'function deposit() public payable',
  'function withdraw(uint256 amount) public',
]

/** Universal Router execute(bytes,bytes[],uint256) 用于用 quote.universalRouter 构建交易 */
const UNIVERSAL_ROUTER_EXECUTE_ABI = [
  'function execute(bytes calldata commands, bytes[] calldata inputs, uint256 deadline) external payable',
]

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
 * Resolve execution chainId for building the transaction.
 * For chainId 143 (Wormhole virtual chain), resolves to the actual chain from quote token's bridgeInfo.
 */
async function resolveExecutionChainId(
  quote: ClassicQuote | BridgeQuote | WrapUnwrapQuote
): Promise<number> {
  const chainId = quote.chainId as unknown as number
  if (chainId !== ChainId._143) {
    return chainId
  }
  const tokenAddress = quote.input?.token || quote.output?.token
  const actualChainId = await getActualChainIdForWormholeToken(tokenAddress)
  if (actualChainId == null) {
    throw new Error(
      'chainId 143 (Wormhole bridged tokens) requires input or output token address to determine the execution chain. ' +
        'Ensure quote contains token addresses with bridgeInfo.'
    )
  }
  getLogger().debug('swapService', 'resolveExecutionChainId', 'Resolved chainId 143 to actual chain', {
    virtualChainId: 143,
    actualChainId,
    tokenAddress: tokenAddress || 'none',
  })
  return actualChainId
}

/**
 * Build transaction request from ClassicQuote
 */
async function buildTransactionFromClassicQuote(
  quote: ClassicQuote,
  config: ReturnType<typeof loadSwapServiceConfig>
): Promise<TransactionRequest> {
  const executionChainId = await resolveExecutionChainId(quote)
  const swapper = quote.swapper || UNCONNECTED_ADDRESS

  const quoteWithV4 = quote as ClassicQuote & { v4Router?: { calldata: string; value: string; routerAddress: string }; methodParameters?: { calldata: string; value: string } }
  if (quoteWithV4.v4Router && quoteWithV4.v4Router.routerAddress && quoteWithV4.v4Router.calldata) {
    const gasPriceWei = config.enableGasPriceRefresh
      ? await getGasPrice(executionChainId)
      : quote.gasPrice
        ? BigNumber.from(quote.gasPrice)
        : await getGasPrice(executionChainId)
    const adjustedGasPrice = gasPriceWei.mul(Math.floor(config.gasPriceMultiplier * 100)).div(100)
    const gasLimit = quote.gasUseEstimate ? BigNumber.from(quote.gasUseEstimate) : BigNumber.from(config.maxGasLimit)
    return {
      to: quoteWithV4.v4Router.routerAddress as TransactionRequest['to'],
      from: swapper as TransactionRequest['from'],
      data: quoteWithV4.v4Router.calldata,
      value: quoteWithV4.v4Router.value || '0',
      chainId: toFrontendChainId(executionChainId),
      gasLimit: gasLimit.toString() as TransactionRequest['gasLimit'],
      gasPrice: adjustedGasPrice.toString() as TransactionRequest['gasPrice'],
    }
  }

  // Universal Router 分支：当报价含 universalRouter 且 routerAddress 有效时，直接对 Universal Router 建交易
  const quoteWithUR = quote as ClassicQuote & {
    universalRouter?: { commands: string; inputs: string[]; deadline: number; routerAddress?: string | null }
  }
  if (
    quoteWithUR.universalRouter?.routerAddress &&
    quoteWithUR.universalRouter.commands &&
    Array.isArray(quoteWithUR.universalRouter.inputs)
  ) {
    const ur = quoteWithUR.universalRouter
    const iface = new Interface(UNIVERSAL_ROUTER_EXECUTE_ABI)
    const calldata = iface.encodeFunctionData('execute', [
      ur.commands,
      ur.inputs,
      BigNumber.from(ur.deadline),
    ])
    const gasPriceWei = config.enableGasPriceRefresh
      ? await getGasPrice(executionChainId)
      : quote.gasPrice
        ? BigNumber.from(quote.gasPrice)
        : await getGasPrice(executionChainId)
    const adjustedGasPrice = gasPriceWei.mul(Math.floor(config.gasPriceMultiplier * 100)).div(100)
    const gasLimit = quote.gasUseEstimate ? BigNumber.from(quote.gasUseEstimate) : BigNumber.from(config.maxGasLimit)
    const inputToken = quote.input?.token || ''
    const { currencyFromChainIdAndAddress, isNativeCurrency } = await import('../../../graphql/utils/currencyResolver.js')
    const currencyIn = currencyFromChainIdAndAddress(executionChainId, inputToken)
    const isNativeInput =
      (currencyIn !== null && isNativeCurrency(currencyIn)) ||
      AddressValidator.isNativePlaceholder(inputToken) ||
      AddressValidator.isNativeAssetSymbol(inputToken)
    const value = isNativeInput && quote.input?.amount ? quote.input.amount : '0'
    getLogger().debug('swapService', 'buildTransactionFromClassicQuote', 'Using Universal Router transaction', {
      routerAddress: ur.routerAddress,
      chainId: executionChainId,
      isNativeInput,
      value,
    })
    return {
      to: ur.routerAddress as TransactionRequest['to'],
      from: swapper as TransactionRequest['from'],
      data: calldata,
      value,
      chainId: toFrontendChainId(executionChainId),
      gasLimit: gasLimit.toString() as TransactionRequest['gasLimit'],
      gasPrice: adjustedGasPrice.toString() as TransactionRequest['gasPrice'],
    }
  }

  // Get Reactor address for the chain (Universal Router uses Reactor for swaps)
  const chainAddresses = await getChainAddresses(executionChainId)
  const reactor = chainAddresses?.reactor
  if (!reactor) {
    throw new Error(`Reactor not configured for chainId ${executionChainId}`)
  }

  const transactionData = quoteWithV4.methodParameters?.calldata ?? '0x'
  const transactionValue = quoteWithV4.methodParameters?.value ?? '0'

  // Get gas price (refresh if requested)
  let gasPriceWei: BigNumber
  if (config.enableGasPriceRefresh) {
    gasPriceWei = await getGasPrice(executionChainId)
  } else {
    // Use quote gas price if available, otherwise fetch current
    gasPriceWei = quote.gasPrice
      ? BigNumber.from(quote.gasPrice)
      : await getGasPrice(executionChainId)
  }

  // Apply gas price multiplier for safety
  const adjustedGasPrice = gasPriceWei.mul(Math.floor(config.gasPriceMultiplier * 100)).div(100)

  // Estimate gas limit (use quote estimate if available, otherwise use default)
  const gasLimit = quote.gasUseEstimate
    ? BigNumber.from(quote.gasUseEstimate)
    : BigNumber.from(config.maxGasLimit)

  // ✅ 先解析为 Currency，再按 isNativeCurrency 精准分支（与 getLogoUrlForToken、quote、convert 一致）
  const { currencyFromChainIdAndAddress, isNativeCurrency } = await import('../../../graphql/utils/currencyResolver.js')
  const inputToken = quote.input?.token || ''
  const currencyIn = currencyFromChainIdAndAddress(executionChainId, inputToken)
  const isNativeInput =
    (currencyIn !== null && isNativeCurrency(currencyIn)) ||
    AddressValidator.isNativePlaceholder(inputToken) ||
    AddressValidator.isNativeAssetSymbol(inputToken)

  const transaction: TransactionRequest = {
    to: reactor as TransactionRequest['to'],
    from: swapper as TransactionRequest['from'],
    data: transactionData,
    value: isNativeInput && quote.input ? (quote.input.amount || '0') : transactionValue,
    chainId: toFrontendChainId(executionChainId),
    gasLimit: gasLimit.toString() as TransactionRequest['gasLimit'],
    gasPrice: adjustedGasPrice.toString() as TransactionRequest['gasPrice'],
  }

  return transaction
}

/**
 * Build transaction request from BridgeQuote
 * 闭环：优先使用 Across API 返回的可执行交易（getBridgeTransactionRequest），否则回退占位。
 */
async function buildTransactionFromBridgeQuote(
  quote: BridgeQuote,
  config: ReturnType<typeof loadSwapServiceConfig>
): Promise<TransactionRequest> {
  const executionChainId = await resolveExecutionChainId(quote)
  const swapper = quote.swapper || UNCONNECTED_ADDRESS
  const tokenIn = quote.input?.token ?? ''
  const tokenOut = quote.output?.token ?? ''
  const amount = quote.input?.amount ?? '0'
  const chainId = quote.chainId as number
  const destinationChainId = quote.destinationChainId as number

  const { getBridgeTransactionRequest } = await import('../../../services/bridgeService.js')
  const bridgeTx = await getBridgeTransactionRequest(
    tokenIn,
    chainId,
    tokenOut,
    destinationChainId,
    amount,
    swapper
  )

  if (bridgeTx) {
    const { currencyFromChainIdAndAddress, isNativeCurrency } = await import('../../../graphql/utils/currencyResolver.js')
    const currencyIn = currencyFromChainIdAndAddress(chainId, tokenIn)
    const isNativeInput =
      (currencyIn !== null && isNativeCurrency(currencyIn)) ||
      AddressValidator.isNativePlaceholder(tokenIn) ||
      AddressValidator.isNativeAssetSymbol(tokenIn)
    const value = isNativeInput ? amount : (bridgeTx.value ?? '0')
    const transaction: TransactionRequest = {
      to: bridgeTx.to as TransactionRequest['to'],
      from: bridgeTx.from as TransactionRequest['from'],
      data: bridgeTx.data,
      value,
      chainId: toFrontendChainId(bridgeTx.chainId),
      ...(bridgeTx.gasLimit && { gasLimit: bridgeTx.gasLimit as TransactionRequest['gasLimit'] }),
      ...(bridgeTx.gasPrice && { gasPrice: bridgeTx.gasPrice as TransactionRequest['gasPrice'] }),
      ...(bridgeTx.maxFeePerGas && { maxFeePerGas: bridgeTx.maxFeePerGas as TransactionRequest['maxFeePerGas'] }),
      ...(bridgeTx.maxPriorityFeePerGas && {
        maxPriorityFeePerGas: bridgeTx.maxPriorityFeePerGas as TransactionRequest['maxPriorityFeePerGas'],
      }),
    }
    getLogger().debug('swapService', 'buildTransactionFromBridgeQuote', 'Using Across transaction', {
      to: bridgeTx.to,
      chainId: bridgeTx.chainId,
    })
    return transaction
  }

  // 回退：Across 未返回交易时使用占位（与原有逻辑一致）
  const bridgeContractAddress = NATIVE_ADDRESS_FOR_TRADING_API
  const transactionData = '0x'
  const gasPriceWei = config.enableGasPriceRefresh
    ? await getGasPrice(executionChainId)
    : quote.gasPrice
      ? BigNumber.from(quote.gasPrice)
      : await getGasPrice(executionChainId)
  const adjustedGasPrice = gasPriceWei.mul(Math.floor(config.gasPriceMultiplier * 100)).div(100)
  const { currencyFromChainIdAndAddress, isNativeCurrency } = await import('../../../graphql/utils/currencyResolver.js')
  const currencyIn = currencyFromChainIdAndAddress(executionChainId, tokenIn)
  const isNativeInput =
    (currencyIn !== null && isNativeCurrency(currencyIn)) ||
    AddressValidator.isNativePlaceholder(tokenIn) ||
    AddressValidator.isNativeAssetSymbol(tokenIn)

  getLogger().debug('swapService', 'buildTransactionFromBridgeQuote', 'Using placeholder (Across tx not available)')
  return {
    to: bridgeContractAddress as TransactionRequest['to'],
    from: swapper as TransactionRequest['from'],
    data: transactionData,
    value: isNativeInput ? amount : '0',
    chainId: toFrontendChainId(executionChainId),
    gasLimit: quote.gasUseEstimate || config.maxGasLimit,
    gasPrice: adjustedGasPrice.toString() as TransactionRequest['gasPrice'],
  }
}

/**
 * Build transaction request from WrapUnwrapQuote
 */
async function buildTransactionFromWrapUnwrapQuote(
  quote: WrapUnwrapQuote,
  config: ReturnType<typeof loadSwapServiceConfig>
): Promise<TransactionRequest> {
  const executionChainId = await resolveExecutionChainId(quote)
  const swapper = quote.swapper || UNCONNECTED_ADDRESS

  // For wrap/unwrap, we interact with the WETH contract (use execution chain for 143 → actual chain)
  const { getWrappedNativeAddress } = await import('../../../services/quoteService.addresses.js')
  const wrappedNativeAddress = await getWrappedNativeAddress(executionChainId)
  if (!wrappedNativeAddress) {
    throw new Error(`Wrapped native address not found for chainId ${executionChainId}`)
  }

  // Wrap: deposit ETH to WETH
  // Unwrap: withdraw WETH to ETH
  // ✅ 先解析为 Currency，再按 isNativeCurrency 精准分支
  const { currencyFromChainIdAndAddress, isNativeCurrency } = await import('../../../graphql/utils/currencyResolver.js')
  const inputToken = quote.input?.token || ''
  const currencyIn = currencyFromChainIdAndAddress(executionChainId, inputToken)
  const isWrap =
    (currencyIn !== null && isNativeCurrency(currencyIn)) ||
    AddressValidator.isNativePlaceholder(inputToken) ||
    AddressValidator.isNativeAssetSymbol(inputToken)

  // Encode WETH function call using Contract interface
  const provider = getRpcProviderByChainId(executionChainId)
  if (!provider) {
    throw new Error(`RPC provider not configured for chainId ${executionChainId}`)
  }

  const wethContract = new Contract(wrappedNativeAddress as string, WETH_ABI, provider)

  // Determine function signature based on wrap/unwrap operation
  const functionSignature = isWrap ? 'deposit()' : 'withdraw(uint256)'
  let transactionData: string

  if (isWrap) {
    // deposit() - no parameters, ETH is sent via value field
    transactionData = wethContract.interface.encodeFunctionData('deposit', [])
  } else {
    // withdraw(uint256 amount) - need to encode the amount parameter
    const withdrawAmount = quote.input?.amount || quote.output?.amount || '0'
    const withdrawAmountBN = BigNumber.from(withdrawAmount)
    transactionData = wethContract.interface.encodeFunctionData('withdraw', [withdrawAmountBN])
  }

  getLogger().debug('swapService', 'buildTransactionFromWrapUnwrapQuote', 'WETH function encoded', {
    chainId: executionChainId,
    isWrap,
    functionSignature,
    transactionData,
    wrappedNativeAddress,
    withdrawAmount: isWrap ? undefined : (quote.input?.amount || quote.output?.amount || '0'),
  })

  const gasPriceWei = config.enableGasPriceRefresh
    ? await getGasPrice(executionChainId)
    : quote.gasPrice
      ? BigNumber.from(quote.gasPrice)
      : await getGasPrice(executionChainId)

  const adjustedGasPrice = gasPriceWei.mul(Math.floor(config.gasPriceMultiplier * 100)).div(100)

  const transaction: TransactionRequest = {
    to: wrappedNativeAddress as TransactionRequest['to'],
    from: swapper as TransactionRequest['from'],
    data: transactionData,
    value: isWrap ? (quote.input?.amount || '0') : '0',
    chainId: toFrontendChainId(executionChainId),
    gasLimit: quote.gasUseEstimate || '50000',
    gasPrice: adjustedGasPrice.toString() as TransactionRequest['gasPrice'],
  }

  return transaction
}

/**
 * Simulate transaction on-chain
 */
async function simulateTransaction(
  transaction: TransactionRequest,
  chainId: number
): Promise<{ success: boolean; error?: string }> {
  try {
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      return { success: false, error: `RPC provider not configured for chainId ${chainId}` }
    }

    // Simulate transaction using call
    await provider.call({
      to: transaction.to,
      data: transaction.data,
      from: transaction.from,
      value: transaction.value,
    })

    return { success: true }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    getLogger().warn('swapService', 'simulateTransaction', 'Transaction simulation failed', {
      error: errorMessage,
      chainId,
    })
    return { success: false, error: errorMessage }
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

  // Format gas fee for logging (human-readable format)
  const gasFeeFormatted = formatUnits(gasFeeBN, 18) // Assuming 18 decimals for native token
  getLogger().debug('swapService', 'calculateGasFee', 'Gas fee calculated', {
    gasLimit: transaction.gasLimit,
    gasPrice: transaction.gasPrice,
    gasFeeWei,
    gasFeeFormatted: `${gasFeeFormatted} ETH`,
  })

  return gasFeeWei
}

const MAX_QUOTE_GAS_LIMIT_HINT = BigNumber.from(50_000_000)

/**
 * Parse AlphaRouter / classic quote gas unit estimate for use when provider.estimateGas fails
 * (e.g. placeholder sender). Prefer gasUseEstimate; fall back to gasFee when identical.
 */
function parseClassicQuoteBaseGasLimit(quote: ClassicQuote): BigNumber | null {
  const q = quote as ClassicQuote & { gasFee?: string }
  const raw =
    (typeof q.gasUseEstimate === 'string' && q.gasUseEstimate.trim()) ||
    (typeof q.gasFee === 'string' && q.gasFee.trim()) ||
    ''
  if (!raw) {
    return null
  }
  try {
    const bn = BigNumber.from(raw)
    if (bn.lte(0) || bn.gt(MAX_QUOTE_GAS_LIMIT_HINT)) {
      return null
    }
    return bn
  } catch {
    return null
  }
}

function normalizeGasStrategiesForEstimate(input: unknown): GasStrategy[] {
  if (!Array.isArray(input) || input.length === 0) {
    return [DEFAULT_GAS_STRATEGY]
  }

  const normalized = input.filter((item): item is GasStrategy => {
    if (!item || typeof item !== 'object') {
      return false
    }
    const maybe = item as Partial<GasStrategy>
    return (
      typeof maybe.limitInflationFactor === 'number' &&
      Number.isFinite(maybe.limitInflationFactor) &&
      maybe.limitInflationFactor > 0 &&
      typeof maybe.priceInflationFactor === 'number' &&
      Number.isFinite(maybe.priceInflationFactor) &&
      maybe.priceInflationFactor > 0
    )
  })

  return normalized.length > 0 ? normalized : [DEFAULT_GAS_STRATEGY]
}

function buildLegacyGasEstimatesFromQuote(
  quote: ClassicQuote,
  gasStrategies: GasStrategy[]
): GasEstimate[] {
  const baseGasLimit = parseClassicQuoteBaseGasLimit(quote)
  if (!baseGasLimit || !quote.gasPrice) {
    return []
  }

  let baseGasPrice: BigNumber
  try {
    baseGasPrice = BigNumber.from(quote.gasPrice)
    if (baseGasPrice.lte(0)) {
      return []
    }
  } catch {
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

/**
 * Build a synthetic transaction from a ClassicQuote and return gas estimates for the given strategies.
 * Used by POST /v1/quote to attach gasEstimates to the quote response when request includes gasStrategies.
 *
 * @param quote - ClassicQuote (same shape as in QuoteResponse)
 * @param sender - From address (e.g. requestBody.swapper or quote.swapper)
 * @param chainId - Execution chain ID (number)
 * @param gasStrategies - Strategies to estimate (use DEFAULT_GAS_STRATEGY if not provided by client)
 * @returns Array of GasEstimate, or [] on build/estimate failure
 */
export async function getGasEstimatesForClassicQuote(
  quote: ClassicQuote,
  sender: string,
  chainId: number,
  gasStrategies: GasStrategy[]
): Promise<GasEstimate[]> {
  const effectiveGasStrategies = normalizeGasStrategiesForEstimate(gasStrategies)
  try {
    const config = loadSwapServiceConfig()
    const transaction = await buildTransactionFromClassicQuote(quote, config)
    let estimates = await generateGasEstimates(transaction, sender, chainId, effectiveGasStrategies)
    if (estimates.length === 0) {
      const baseLimit = parseClassicQuoteBaseGasLimit(quote)
      if (baseLimit) {
        estimates = await generateGasEstimatesWithBaseGasLimit(
          transaction,
          sender,
          chainId,
          effectiveGasStrategies,
          baseLimit,
          'swapService'
        )
        if (estimates.length > 0) {
          getLogger().debug('swapService', 'getGasEstimatesForClassicQuote', 'Filled gasEstimates from quote gasUseEstimate', {
            chainId,
            baseGasLimit: baseLimit.toString(),
          })
        }
      }
    }
    if (estimates.length === 0) {
      estimates = buildLegacyGasEstimatesFromQuote(quote, effectiveGasStrategies)
      if (estimates.length > 0) {
        getLogger().debug('swapService', 'getGasEstimatesForClassicQuote', 'Filled gasEstimates from quote gasPrice fallback', {
          chainId,
        })
      }
    }
    return estimates
  } catch (error) {
    const fallback = buildLegacyGasEstimatesFromQuote(quote, effectiveGasStrategies)
    if (fallback.length > 0) {
      getLogger().warn('swapService', 'getGasEstimatesForClassicQuote', 'Gas estimate pipeline failed, used quote gasPrice fallback', {
        chainId,
        error: error instanceof Error ? error.message : String(error),
      })
      return fallback
    }
    getLogger().warn('swapService', 'getGasEstimatesForClassicQuote', 'Failed to build tx or generate gas estimates', {
      chainId,
      error: error instanceof Error ? error.message : String(error),
    })
    return []
  }
}

// Extend CreateSwapRequest to include gasStrategies (frontend sends this but it's not in generated types)
type CreateSwapRequestWithGasStrategies = CreateSwapRequest & {
  gasStrategies?: GasStrategy[]
}

/**
 * Create swap transaction from quote
 *
 * @param request - CreateSwapRequest containing quote and options
 * @returns CreateSwapResponse with transaction request and gas estimates
 */
export async function createSwapService(
  request: CreateSwapRequestWithGasStrategies
): Promise<CreateSwapResponse & { gasEstimates?: GasEstimate[] }> {
  const config = loadSwapServiceConfig()
  const requestId = generateRequestId('req')

  try {
    // Extract quote from request
    const quote: Quote = request.quote

    // Build transaction based on quote type
    // Use type guards to determine quote type
    let transaction: TransactionRequest

    if ('route' in quote || 'routeString' in quote) {
      // ClassicQuote - has route or routeString
      transaction = await buildTransactionFromClassicQuote(quote as ClassicQuote, config)
      getLogger().debug('swapService', 'createSwapService', 'Building transaction from ClassicQuote', {
        requestId,
        hasRoute: 'route' in quote,
        hasRouteString: 'routeString' in quote,
      })
    } else if ('destinationChainId' in quote) {
      // BridgeQuote - has destinationChainId
      transaction = await buildTransactionFromBridgeQuote(quote as BridgeQuote, config)
      getLogger().debug('swapService', 'createSwapService', 'Building transaction from BridgeQuote', {
        requestId,
        destinationChainId: (quote as BridgeQuote).destinationChainId,
      })
    } else if (quote.input && quote.output && !('route' in quote)) {
      // WrapUnwrapQuote - has input/output but no route
      // ✅ 先解析为 Currency，再按 isNativeCurrency 精准分支
      const chainId = quote.chainId as unknown as number
      const { currencyFromChainIdAndAddress, isNativeCurrency } = await import('../../../graphql/utils/currencyResolver.js')
      const inputToken = (quote as WrapUnwrapQuote).input?.token || ''
      const outputToken = (quote as WrapUnwrapQuote).output?.token || ''
      const currencyIn = currencyFromChainIdAndAddress(chainId, inputToken)
      const currencyOut = currencyFromChainIdAndAddress(chainId, outputToken)
      const isNativeInput =
        (currencyIn !== null && isNativeCurrency(currencyIn)) ||
        AddressValidator.isNativePlaceholder(inputToken) ||
        AddressValidator.isNativeAssetSymbol(inputToken)
      const isNativeOutput =
        (currencyOut !== null && isNativeCurrency(currencyOut)) ||
        AddressValidator.isNativePlaceholder(outputToken) ||
        AddressValidator.isNativeAssetSymbol(outputToken)

      if (isNativeInput || isNativeOutput) {
        transaction = await buildTransactionFromWrapUnwrapQuote(quote as WrapUnwrapQuote, config)
        getLogger().debug('swapService', 'createSwapService', 'Building transaction from WrapUnwrapQuote', {
          requestId,
          isNativeInput,
          isNativeOutput,
        })
      } else {
        throw new Error('Unknown quote type: quote has input/output but neither is native token')
      }
    } else {
      throw new Error(`Unknown quote type: quote structure does not match any known quote type. Quote keys: ${Object.keys(quote).join(', ')}`)
    }

    // Simulate transaction if requested
    if (request.simulateTransaction && config.enableSimulation) {
      const chainId = transaction.chainId as unknown as number
      const simulationResult = await simulateTransaction(transaction, chainId)
      if (!simulationResult.success) {
        throw new Error(`Transaction simulation failed: ${simulationResult.error}`)
      }
    }

    // Calculate gas fee
    const gasFee = calculateGasFee(transaction)

    // Generate gas estimates, using frontend-compatible default strategy when none are provided
    let gasEstimates: GasEstimate[] = []
    const effectiveGasStrategies = normalizeGasStrategiesForEstimate(request.gasStrategies)

    try {
      const chainId = transaction.chainId as unknown as number
      // ✅ Use transaction.from if available, otherwise fallback to quote.swapper or zero address
      // transaction.from is set in buildTransactionFromClassicQuote/buildTransactionFromBridgeQuote/buildTransactionFromWrapUnwrapQuote
      // from quote.swapper, so it should always be present
      const fromAddress =
        transaction.from ||
        ('swapper' in quote ? quote.swapper : undefined) ||
        NATIVE_ADDRESS_FOR_TRADING_API

      // ✅ Ensure transaction has from field set for gas estimation
      if (!transaction.from && fromAddress !== NATIVE_ADDRESS_FOR_TRADING_API) {
        transaction.from = fromAddress as TransactionRequest['from']
      }

      gasEstimates = await generateGasEstimates(transaction, fromAddress, chainId, effectiveGasStrategies)

      if (
        gasEstimates.length === 0 &&
        ('route' in quote || 'routeString' in quote)
      ) {
        const baseLimit = parseClassicQuoteBaseGasLimit(quote as ClassicQuote)
        if (baseLimit) {
          const fromQuote = await generateGasEstimatesWithBaseGasLimit(
            transaction,
            fromAddress,
            chainId,
            effectiveGasStrategies,
            baseLimit,
            'swapService'
          )
          if (fromQuote.length > 0) {
            gasEstimates = fromQuote
            getLogger().debug('swapService', 'createSwapService', 'Filled gasEstimates from quote gasUseEstimate', {
              requestId,
              baseGasLimit: baseLimit.toString(),
            })
          }
        }
      }
      if (gasEstimates.length === 0 && ('route' in quote || 'routeString' in quote)) {
        const legacyFallback = buildLegacyGasEstimatesFromQuote(quote as ClassicQuote, effectiveGasStrategies)
        if (legacyFallback.length > 0) {
          gasEstimates = legacyFallback
          getLogger().debug('swapService', 'createSwapService', 'Filled gasEstimates from quote gasPrice fallback', {
            requestId,
          })
        }
      }

      // Update gasFee from the first (active) estimate if available and not already set
      if (gasEstimates.length > 0 && !gasFee) {
        const activeEstimate = gasEstimates[0]
        if (activeEstimate.gasFee) {
          // gasFee is already calculated, but we can use estimate's gasFee for consistency
          getLogger().debug('swapService', 'createSwapService', 'Using gasFee from first estimate', {
            requestId,
            gasFee: activeEstimate.gasFee,
          })
        }
      }
    } catch (error) {
      getLogger().warn('swapService', 'createSwapService', 'Failed to generate gas estimates', {
        requestId,
        error: error instanceof Error ? error.message : String(error),
      })
      // Continue without gasEstimates - they're optional
    }

    // Frontend expects gasEstimates if available (see evmSwapRepository.ts line 37)
    const response: CreateSwapResponse & { gasEstimates?: GasEstimate[] } = {
      requestId,
      swap: transaction,
      ...(gasFee && { gasFee }),
      ...(gasEstimates.length > 0 && { gasEstimates }),
    }

    // Format gas fee for logging (human-readable format)
    const gasFeeFormatted = gasFee ? formatUnits(BigNumber.from(gasFee), 18) : 'N/A'

    getLogger().info('swapService', 'createSwapService', 'Swap transaction created', {
      requestId,
      chainId: transaction.chainId,
      to: transaction.to,
      gasLimit: transaction.gasLimit,
      gasPrice: transaction.gasPrice,
      gasFee: gasFee || 'N/A',
      gasFeeFormatted: gasFee ? `${gasFeeFormatted} ETH` : 'N/A',
      simulateTransaction: request.simulateTransaction || false,
      refreshGasPrice: request.refreshGasPrice || false,
      hasGasEstimates: gasEstimates.length > 0,
      gasEstimatesCount: gasEstimates.length,
    })

    return response
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    getLogger().error('swapService', 'createSwapService', 'Failed to create swap transaction', {
      requestId,
      error: errorMessage,
    })
    throw error
  }
}

