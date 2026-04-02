/**
 * Swap Service
 *
 * Service for creating swap transactions from quotes.
 * Handles transaction building, gas estimation, and simulation.
 */

import { logger } from '../../../utils/logger.js'
import { getRpcProviderByChainId } from '../../../utils/rpc.js'
import { BigNumber } from '@ethersproject/bignumber'
import { formatUnits, parseUnits } from '@ethersproject/units'
import { Contract } from '@ethersproject/contracts'
import { defaultAbiCoder, Interface } from '@ethersproject/abi'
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

// Gas-related types and helpers: shared with approvalService and sendService (frontend sends gasStrategies, expects gasEstimates)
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

export type GasEstimate = GasEstimateLegacy | GasEstimateEip1559

// WETH ABI (仅包含 deposit 和 withdraw 函数)
const WETH_ABI = [
  'function deposit() public payable',
  'function withdraw(uint256 amount) public',
]

/** Universal Router execute(bytes,bytes[],uint256) 用于用 quote.universalRouter 构建交易 */
const UNIVERSAL_ROUTER_EXECUTE_ABI = [
  'function execute(bytes calldata commands, bytes[] calldata inputs, uint256 deadline) external payable',
]

// Best-effort revert decoding: universal-router custom errors (and standard Error/Panic)
// Only used for logging; does not affect business logic.
const UNIVERSAL_ROUTER_ERROR_FRAGMENTS = [
  // IUniversalRouter.sol
  'error ExecutionFailed(uint256 commandIndex, bytes message)',
  'error ETHNotAccepted()',
  'error TransactionDeadlinePassed()',
  'error LengthMismatch()',
  'error InvalidEthSender()',

  // Dispatcher/Modules (subset; enough for selector->name mapping)
  'error InvalidCommandType(uint256 commandType)',
  'error BalanceTooLow()',
  'error ContractLocked()',

  // Payments
  'error InsufficientToken()',
  'error InsufficientETH()',
  'error FromAddressIsNotOwner()',

  // V2 Swap Router / libraries
  'error V2TooLittleReceived()',
  'error V2TooMuchRequested()',
  'error V2InvalidPath()',
  'error InvalidReserves()',
  'error InvalidPath()',

  // V3 Swap Router / modules
  'error V3InvalidSwap()',
  'error V3TooLittleReceived()',
  'error V3TooMuchRequested()',
  'error V3InvalidAmountOut()',
  'error V3InvalidCaller()',

  // V3 BytesLib
  'error SliceOutOfBounds()',

  // Misc modules
  'error NotAllowedReenter()',
  'error InvalidSignature()',
  'error UnsafeCast()',
  'error UnsupportedProtocolError()',
  // ignore test-only errors; harmless if interface doesn't know selector
  'error CauseRevert()',
]

const universalRouterErrorInterface = new Interface(UNIVERSAL_ROUTER_ERROR_FRAGMENTS)

function extractRevertData(error: unknown): string | undefined {
  const anyErr = error as any
  const data: unknown =
    anyErr?.error?.data ??
    anyErr?.data ??
    anyErr?.error?.body?.data
  if (typeof data === 'string' && data.startsWith('0x')) return data
  return undefined
}

function decodeRevertData(
  revertData: string | undefined
): { selector?: string; errorName?: string; decodedArgs?: string[]; kind: string } | null {
  if (!revertData || !revertData.startsWith('0x')) return null
  if (revertData.length < 10) return null

  const selector = revertData.slice(0, 10)

  // Try custom errors (including Error/Panic) via known ABI fragments.
  try {
    const parsed = universalRouterErrorInterface.parseError(revertData)
    return {
      kind: 'custom-or-standard-error',
      selector,
      errorName: parsed.name,
      decodedArgs: parsed.args.map((a: any) => (typeof a === 'string' ? a : a?.toString?.() ?? String(a))),
    }
  } catch {
    // ignore; fallthrough to basic decoding checks
  }

  // Fallback: attempt Error(string) / Panic(uint256) decoding.
  // Error(string): selector 0x08c379a0, Panic(uint256): selector 0x4e487b71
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
    // ignore decode errors
  }

  return { kind: 'unknown', selector }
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
  logger.debug('swapService', 'resolveExecutionChainId', 'Resolved chainId 143 to actual chain', {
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
    logger.debug('swapService', 'buildTransactionFromClassicQuote', 'Using Universal Router transaction', {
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
    logger.debug('swapService', 'buildTransactionFromBridgeQuote', 'Using Across transaction', {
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

  logger.debug('swapService', 'buildTransactionFromBridgeQuote', 'Using placeholder (Across tx not available)')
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

  logger.debug('swapService', 'buildTransactionFromWrapUnwrapQuote', 'WETH function encoded', {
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
    logger.warn('swapService', 'simulateTransaction', 'Transaction simulation failed', {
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
  logger.debug('swapService', 'calculateGasFee', 'Gas fee calculated', {
    gasLimit: transaction.gasLimit,
    gasPrice: transaction.gasPrice,
    gasFeeWei,
    gasFeeFormatted: `${gasFeeFormatted} ETH`,
  })

  return gasFeeWei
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
    logger.debug('swapService', 'chainSupportsEip1559', 'Failed to check EIP-1559 support', {
      chainId,
      error: error instanceof Error ? error.message : String(error),
    })
    // Default to legacy if check fails
    return false
  }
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

/**
 * Build gasEstimates using a known gas limit (from quote) and live RPC fee data — no estimateGas.
 */
async function generateGasEstimatesWithBaseGasLimit(
  transaction: TransactionRequest,
  fromAddress: string,
  chainId: number,
  gasStrategies: GasStrategy[],
  baseGasLimit: BigNumber
): Promise<GasEstimate[]> {
  if (!gasStrategies?.length) {
    return []
  }
  const provider = getRpcProviderByChainId(chainId)
  if (!provider) {
    return []
  }
  const supportsEip1559 = await chainSupportsEip1559(chainId)
  const estimates = await Promise.all(
    gasStrategies.map((strategy) =>
      generateGasEstimateForStrategy(transaction, fromAddress, chainId, strategy, baseGasLimit, supportsEip1559)
    )
  )
  return estimates.filter((estimate): estimate is GasEstimate => estimate !== null)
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
    logger.warn('swapService', 'generateGasEstimateForStrategy', 'Failed to generate gas estimate for strategy', {
      chainId,
      transaction: {
        to: transaction.to,
        from: transaction.from,
        data: transaction.data ? `${transaction.data.substring(0, 10)}...` : undefined,
        value: transaction.value,
      },
      fromAddress,
      strategy: gasStrategy,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Generate gas estimates for multiple gas strategies.
 * Exported for use by sendService and approvalService (same request/response shape as swap).
 *
 * @param transaction - Transaction request
 * @param fromAddress - From address
 * @param chainId - Chain ID
 * @param gasStrategies - Array of gas strategies
 * @returns Array of gas estimates, one for each strategy
 */
export async function generateGasEstimates(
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
      logger.warn('swapService', 'generateGasEstimates', 'No provider available for gas estimation', { chainId })
      return []
    }

    const baseGasEstimate = await provider.estimateGas({
      to: transaction.to,
      data: transaction.data,
      from: fromAddress,
      // If the router expects native ETH, omitting `value` will make estimateGas simulate with 0 wei
      // and can deterministically revert with Universal Router `InsufficientETH()`.
      value: transaction.value ?? '0',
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
    const errorMessage = error instanceof Error ? error.message : String(error)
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
    // 未连接钱包占位地址 + 主网 estimateGas：无 ETH / revert 为预期，不必用 warn 刷屏
    const placeholderSender =
      fromAddress.toLowerCase() === UNCONNECTED_ADDRESS.toLowerCase()
    const expectedPlaceholderFailure =
      placeholderSender &&
      (errorMessage.includes('INSUFFICIENT_FUNDS') ||
        errorMessage.includes('UNPREDICTABLE_GAS_LIMIT') ||
        errorMessage.includes('execution reverted'))
    if (expectedPlaceholderFailure) {
      logger.debug(
        'swapService',
        'generateGasEstimates',
        'Gas estimate skipped (placeholder sender / typical simulation failure)',
        payload
      )
    } else {
      // 常见原因：provider.estimateGas 模拟执行 revert（余额/授权不足、报价过期、滑点）、RPC 超时/限流、链不支持
      logger.warn('swapService', 'generateGasEstimates', `Failed to generate gas estimates: ${errorMessage}`, payload)
    }
    return []
  }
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
  if (!gasStrategies?.length) return []
  try {
    const config = loadSwapServiceConfig()
    const transaction = await buildTransactionFromClassicQuote(quote, config)
    let estimates = await generateGasEstimates(transaction, sender, chainId, gasStrategies)
    if (estimates.length === 0) {
      const baseLimit = parseClassicQuoteBaseGasLimit(quote)
      if (baseLimit) {
        estimates = await generateGasEstimatesWithBaseGasLimit(
          transaction,
          sender,
          chainId,
          gasStrategies,
          baseLimit
        )
        if (estimates.length > 0) {
          logger.debug('swapService', 'getGasEstimatesForClassicQuote', 'Filled gasEstimates from quote gasUseEstimate', {
            chainId,
            baseGasLimit: baseLimit.toString(),
          })
        }
      }
    }
    return estimates
  } catch (error) {
    logger.warn('swapService', 'getGasEstimatesForClassicQuote', 'Failed to build tx or generate gas estimates', {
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
      logger.debug('swapService', 'createSwapService', 'Building transaction from ClassicQuote', {
        requestId,
        hasRoute: 'route' in quote,
        hasRouteString: 'routeString' in quote,
      })
    } else if ('destinationChainId' in quote) {
      // BridgeQuote - has destinationChainId
      transaction = await buildTransactionFromBridgeQuote(quote as BridgeQuote, config)
      logger.debug('swapService', 'createSwapService', 'Building transaction from BridgeQuote', {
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
        logger.debug('swapService', 'createSwapService', 'Building transaction from WrapUnwrapQuote', {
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
    const effectiveGasStrategies: GasStrategy[] =
      request.gasStrategies && request.gasStrategies.length > 0
        ? request.gasStrategies
        : [DEFAULT_GAS_STRATEGY]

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
            baseLimit
          )
          if (fromQuote.length > 0) {
            gasEstimates = fromQuote
            logger.debug('swapService', 'createSwapService', 'Filled gasEstimates from quote gasUseEstimate', {
              requestId,
              baseGasLimit: baseLimit.toString(),
            })
          }
        }
      }

      // Update gasFee from the first (active) estimate if available and not already set
      if (gasEstimates.length > 0 && !gasFee) {
        const activeEstimate = gasEstimates[0]
        if (activeEstimate.gasFee) {
          // gasFee is already calculated, but we can use estimate's gasFee for consistency
          logger.debug('swapService', 'createSwapService', 'Using gasFee from first estimate', {
            requestId,
            gasFee: activeEstimate.gasFee,
          })
        }
      }
    } catch (error) {
      logger.warn('swapService', 'createSwapService', 'Failed to generate gas estimates', {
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

    logger.info('swapService', 'createSwapService', 'Swap transaction created', {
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
    logger.error('swapService', 'createSwapService', 'Failed to create swap transaction', {
      requestId,
      error: errorMessage,
    })
    throw error
  }
}

