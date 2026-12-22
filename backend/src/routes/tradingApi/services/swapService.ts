/**
 * Swap Service
 *
 * Service for creating swap transactions from quotes.
 * Handles transaction building, gas estimation, and simulation.
 */

import { getLogger } from '../../../utils/logger.js'
import { getRpcProviderByChainId } from '../../../utils/rpc.js'
import { withAnvilE2eLocalRpcGate } from '../../../utils/anvilE2eLocalRpcGate.js'
import { BigNumber } from '@ethersproject/bignumber'
import { defaultAbiCoder } from '@ethersproject/abi'
import { formatUnits } from '@ethersproject/units'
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
import {
  fromTradingApiChainId,
  requireTradingApiChainId,
  toTradingApiChainId,
  type TradingApiChainId,
} from '../utils/tradingApiChainId.js'
import { loadSwapServiceConfig } from '../config/swapServiceConfig.js'
import { getGasPrice } from '../../../services/quoteService.blockchain.js'
import {
  NATIVE_ADDRESS_FOR_TRADING_API,
  UNCONNECTED_ADDRESS,
} from '../../../constants/chainAddresses.js'
import { generateRequestId } from '../../../services/hash-helpers.js'
import {
  DEFAULT_GAS_STRATEGY,
  FeeType,
  generateGasEstimates,
  generateGasEstimatesWithBaseGasLimit,
  type GasEstimate,
  type GasStrategy,
} from './gasEstimates.js'
import { inflateGasLimitFromQuoteEstimate, resolveClassicGasEstimates } from './quoteGasEstimate.js'
import {
  encodeUniversalRouterExecute,
  encodeWeth9Deposit,
  encodeWeth9Withdraw,
  parseSwapRouter02Calldata,
  resolveSwapRouter02Address,
} from '../contracts/swapContractEncoding.js'
import type { PermitSingle } from '@laotl5342/permit2-sdk'
import type { UniversalRouterVersion } from '../../../services/quoteService.addresses.js'
import { prependPermit2PermitToUniversalRouter } from './classicSwapPermitEncoding.js'
import { findStoredSignatureMatchingPermitValues } from './reusablePermit2Signature.js'
import {
  isKnownAcrossSwapTarget,
  resolveSpokePoolAddress,
} from '../contracts/bridgeContractEncoding.js'

export type { GasStrategy, GasEstimate }
export { DEFAULT_GAS_STRATEGY, generateGasEstimates, generateGasEstimatesWithBaseGasLimit }

/**
 * Convert backend chainId to OpenAPI TransactionRequest.chainId.
 */
function toFrontendChainId(chainId: number): TradingApiChainId {
  return toTradingApiChainId(chainId)
}

/**
 * Extra gas for Universal Router PAY_PORTION (0x06) + SWEEP (0x04).
 * SOR `gasUseEstimate` typically covers WRAP+swap only; Fees E2E showed ~205k needed vs ~180k (150k×1.2).
 */
export const UNIVERSAL_ROUTER_PORTION_GAS_OVERHEAD = 50_000

/** True when UR command bytes include PAY_PORTION (0x06). */
function universalRouterCommandsIncludePayPortion(commands?: string): boolean {
  if (!commands || typeof commands !== 'string') {
    return false
  }
  const hex = commands.startsWith('0x') || commands.startsWith('0X') ? commands.slice(2) : commands
  for (let i = 0; i + 1 < hex.length; i += 2) {
    if (hex.slice(i, i + 2).toLowerCase() === '06') {
      return true
    }
  }
  return false
}

/**
 * Align swap.tx gasLimit with SOR / `calculateGasMargin` (×1.2) — same multiplier as gasEstimates pipeline.
 * Raw `quote.gasUseEstimate` alone is insufficient for Universal Router + Permit2 callback paths on fork.
 * When the encoded plan includes PAY_PORTION/SWEEP (or quote.portionBips > 0), add overhead before inflate.
 */
function resolveSwapGasLimitFromQuote(
  quoteGasUseEstimate: string | undefined,
  fallbackGasLimit: string,
  options?: { portionBips?: number; commands?: string },
): string {
  if (!quoteGasUseEstimate) {
    return fallbackGasLimit
  }
  try {
    let base = BigNumber.from(quoteGasUseEstimate)
    const portionBips = options?.portionBips ?? 0
    if (portionBips > 0 || universalRouterCommandsIncludePayPortion(options?.commands)) {
      base = base.add(UNIVERSAL_ROUTER_PORTION_GAS_OVERHEAD)
    }
    return inflateGasLimitFromQuoteEstimate(base).toString()
  } catch {
    return fallbackGasLimit
  }
}

/**
 * msg.value for Universal Router execute when input is native ETH.
 * Prefer encoder `value` (exact-out includes slippage). If the client omitted it,
 * decode WRAP_ETH (command 0x0b) amount from the first matching command input —
 * that is the amount the router will wrap and must equal msg.value.
 */
function resolveUniversalRouterNativeValue(params: {
  commands: string
  inputs: string[]
  value?: string
  isNativeInput: boolean
  quotedInputAmount?: string
}): string {
  const { commands, inputs, value, isNativeInput, quotedInputAmount } = params
  if (!isNativeInput) {
    return '0'
  }
  if (value != null && value !== '') {
    return value
  }

  const commandsHex = commands.startsWith('0x') ? commands.slice(2) : commands
  // Each UR command is one byte; WRAP_ETH = 0x0b.
  for (let i = 0; i < commandsHex.length; i += 2) {
    if (commandsHex.slice(i, i + 2).toLowerCase() !== '0b') {
      continue
    }
    const inputIndex = i / 2
    const wrapInput = inputs[inputIndex]
    if (!wrapInput || wrapInput === '0x') {
      break
    }
    try {
      const decoded = defaultAbiCoder.decode(['address', 'uint256'], wrapInput)
      return (decoded[1] as BigNumber).toString()
    } catch {
      break
    }
  }

  return quotedInputAmount && quotedInputAmount !== '' ? quotedInputAmount : '0'
}

/**
 * Resolve execution chainId for building the transaction.
 */
async function resolveExecutionChainId(
  quote: ClassicQuote | BridgeQuote | WrapUnwrapQuote
): Promise<number> {
  return requireTradingApiChainId(quote.chainId, 'resolveExecutionChainId')
}

function toPermitSingleFromRequest(
  permitData: CreateSwapRequest['permitData'],
): PermitSingle | null {
  if (!permitData?.values || typeof permitData.values !== 'object') {
    return null
  }
  return permitData.values as PermitSingle
}

type ClassicSwapBuildOptions = {
  permitSignature?: string
  permitData?: CreateSwapRequest['permitData']
  universalRouterVersion?: UniversalRouterVersion
  /** Unix seconds from CreateSwapRequest — overrides quote `universalRouter.deadline` when set. */
  deadline?: number
}

/**
 * Build transaction request from ClassicQuote
 */
async function buildTransactionFromClassicQuote(
  quote: ClassicQuote,
  config: ReturnType<typeof loadSwapServiceConfig>,
  buildOptions?: ClassicSwapBuildOptions,
): Promise<TransactionRequest> {
  const executionChainId = await resolveExecutionChainId(quote)
  const swapper = quote.swapper || UNCONNECTED_ADDRESS

  const quoteWithV4 = quote as ClassicQuote & {
    v4Router?: { calldata: string; value: string; routerAddress: string }
    methodParameters?: { calldata: string; value: string; to?: string }
  }
  if (quoteWithV4.v4Router && quoteWithV4.v4Router.routerAddress && quoteWithV4.v4Router.calldata) {
    const gasPriceWei = config.enableGasPriceRefresh
      ? await getGasPrice(executionChainId)
      : quote.gasPrice
        ? BigNumber.from(quote.gasPrice)
        : await getGasPrice(executionChainId)
    const adjustedGasPrice = gasPriceWei.mul(Math.floor(config.gasPriceMultiplier * 100)).div(100)
    const gasLimit = resolveSwapGasLimitFromQuote(quote.gasUseEstimate, config.maxGasLimit)
    return {
      to: quoteWithV4.v4Router.routerAddress as TransactionRequest['to'],
      from: swapper as TransactionRequest['from'],
      data: quoteWithV4.v4Router.calldata,
      value: quoteWithV4.v4Router.value || '0',
      chainId: toFrontendChainId(executionChainId),
      gasLimit: gasLimit as TransactionRequest['gasLimit'],
      gasPrice: adjustedGasPrice.toString() as TransactionRequest['gasPrice'],
    }
  }

  // Universal Router 分支：当报价含 universalRouter 且 routerAddress 有效时，直接对 Universal Router 建交易
  const quoteWithUR = quote as ClassicQuote & {
    universalRouter?: {
      commands: string
      inputs: string[]
      deadline: number
      routerAddress?: string | null
      value?: string
    }
  }
  if (
    quoteWithUR.universalRouter?.routerAddress &&
    quoteWithUR.universalRouter.commands &&
    Array.isArray(quoteWithUR.universalRouter.inputs)
  ) {
    const ur = quoteWithUR.universalRouter
    let commands = ur.commands
    let inputs = ur.inputs

    const permit = toPermitSingleFromRequest(buildOptions?.permitData)
    if (buildOptions?.permitSignature && permit) {
      const withPermit = prependPermit2PermitToUniversalRouter({
        commands,
        inputs,
        permit,
        signature: buildOptions.permitSignature,
        universalRouterVersion: buildOptions.universalRouterVersion,
      })
      commands = withPermit.commands
      inputs = withPermit.inputs
      getLogger().debug('swapService', 'buildTransactionFromClassicQuote', 'Prepended PERMIT2_PERMIT to UR calldata', {
        chainId: executionChainId,
        commandCount: inputs.length,
      })
    } else if (buildOptions?.permitSignature && !permit) {
      getLogger().warn('swapService', 'buildTransactionFromClassicQuote', 'Swap signature provided without permitData.values', {
        chainId: executionChainId,
      })
    }

    // Frontend sends custom deadline (unix sec) on CreateSwapRequest; honor it like LP services.
    const executeDeadline =
      buildOptions?.deadline != null && Number.isFinite(buildOptions.deadline)
        ? buildOptions.deadline
        : ur.deadline
    const calldata = encodeUniversalRouterExecute(commands, inputs, BigNumber.from(executeDeadline))
    const gasPriceWei = config.enableGasPriceRefresh
      ? await getGasPrice(executionChainId)
      : quote.gasPrice
        ? BigNumber.from(quote.gasPrice)
        : await getGasPrice(executionChainId)
    const adjustedGasPrice = gasPriceWei.mul(Math.floor(config.gasPriceMultiplier * 100)).div(100)
    const portionBipsRaw = (quote as ClassicQuote & { portionBips?: number | string }).portionBips
    const portionBips =
      typeof portionBipsRaw === 'number'
        ? portionBipsRaw
        : typeof portionBipsRaw === 'string'
          ? Number.parseInt(portionBipsRaw, 10) || 0
          : 0
    const gasLimit = resolveSwapGasLimitFromQuote(quote.gasUseEstimate, config.maxGasLimit, {
      portionBips,
      commands,
    })
    const inputToken = quote.input?.token || ''
    const { currencyFromChainIdAndAddress, isNativeCurrency } = await import('../../../graphql/utils/currencyResolver.js')
    const currencyIn = currencyFromChainIdAndAddress(executionChainId, inputToken)
    const isNativeInput =
      (currencyIn !== null && isNativeCurrency(currencyIn)) ||
      AddressValidator.isNativePlaceholder(inputToken) ||
      AddressValidator.isNativeAssetSymbol(inputToken)
    // Prefer encoder `value`; else decode WRAP_ETH amount (exact-out maxAmountIn) from calldata.
    const value = resolveUniversalRouterNativeValue({
      commands,
      inputs,
      value: ur.value,
      isNativeInput,
      quotedInputAmount: quote.input?.amount,
    })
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
      gasLimit: gasLimit as TransactionRequest['gasLimit'],
      gasPrice: adjustedGasPrice.toString() as TransactionRequest['gasPrice'],
    }
  }

  // SwapRouter02 分支：methodParameters 来自 AlphaRouter / swapRouterEncodeService（multicall 包裹的 exactInput* / swapExact*）
  if (
    quoteWithV4.methodParameters?.calldata &&
    typeof quoteWithV4.methodParameters.calldata === 'string' &&
    quoteWithV4.methodParameters.calldata !== '0x'
  ) {
    const mp = quoteWithV4.methodParameters
    const swapRouter02To =
      typeof mp.to === 'string' && mp.to.trim() !== ''
        ? mp.to.trim()
        : resolveSwapRouter02Address(executionChainId)

    const parsed = parseSwapRouter02Calldata(mp.calldata)
    if (!parsed) {
      getLogger().warn('swapService', 'buildTransactionFromClassicQuote', 'SwapRouter02 calldata did not parse against local ABI', {
        chainId: executionChainId,
        calldataPrefix: mp.calldata.slice(0, 10),
      })
    }

    const gasPriceWei = config.enableGasPriceRefresh
      ? await getGasPrice(executionChainId)
      : quote.gasPrice
        ? BigNumber.from(quote.gasPrice)
        : await getGasPrice(executionChainId)
    const adjustedGasPrice = gasPriceWei.mul(Math.floor(config.gasPriceMultiplier * 100)).div(100)
    const gasLimit = resolveSwapGasLimitFromQuote(quote.gasUseEstimate, config.maxGasLimit)

    getLogger().debug('swapService', 'buildTransactionFromClassicQuote', 'Using SwapRouter02 methodParameters', {
      to: swapRouter02To,
      chainId: executionChainId,
      outerFunction: parsed?.functionName,
      innerCalls: parsed?.innerCalls?.map((c) => c.functionName),
      value: mp.value ?? '0',
    })

    return {
      to: swapRouter02To as TransactionRequest['to'],
      from: swapper as TransactionRequest['from'],
      data: mp.calldata,
      value: mp.value ?? '0',
      chainId: toFrontendChainId(executionChainId),
      gasLimit: gasLimit as TransactionRequest['gasLimit'],
      gasPrice: adjustedGasPrice.toString() as TransactionRequest['gasPrice'],
    }
  }

  throw new Error(
    `Classic quote missing executable calldata (need v4Router, universalRouter, or methodParameters) for chainId ${executionChainId}`,
  )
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
    if (!isKnownAcrossSwapTarget(bridgeTx.chainId, bridgeTx.to)) {
      getLogger().warn('swapService', 'buildTransactionFromBridgeQuote', 'Rejecting bridge tx with unknown Across target', {
        chainId: bridgeTx.chainId,
        to: bridgeTx.to,
        expectedSpokePool: resolveSpokePoolAddress(bridgeTx.chainId),
      })
    } else {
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
        spokePool: resolveSpokePoolAddress(bridgeTx.chainId),
      })
      return transaction
    }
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
    gasLimit: resolveSwapGasLimitFromQuote(quote.gasUseEstimate, config.maxGasLimit),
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

  // For wrap/unwrap, interact with the wrapped native (WMON on Monad 143)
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

  const functionSignature = isWrap ? 'deposit()' : 'withdraw(uint256)'
  const transactionData = isWrap
    ? encodeWeth9Deposit()
    : encodeWeth9Withdraw(BigNumber.from(quote.input?.amount || quote.output?.amount || '0'))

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
    gasLimit: resolveSwapGasLimitFromQuote(quote.gasUseEstimate, '50000'),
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
  const from = transaction.from
  if (from && from.toLowerCase() === UNCONNECTED_ADDRESS.toLowerCase()) {
    getLogger().debug(
      'swapService',
      'simulateTransaction',
      'Skip simulation for placeholder sender (quote-only / wallet not connected)',
      { chainId, from }
    )
    return { success: true }
  }

  try {
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      return { success: false, error: `RPC provider not configured for chainId ${chainId}` }
    }

    // Simulate transaction using call (serialize with /api/rpc + SOR under Anvil exclusive).
    await withAnvilE2eLocalRpcGate(async () => {
      await provider.call({
        to: transaction.to,
        data: transaction.data,
        from: transaction.from,
        value: transaction.value,
      })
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

/**
 * USD spot / price-reference classic quotes have no v4Router, Universal Router, or SwapRouter02 calldata.
 * Gas estimates must come from quote.gasUseEstimate + quote.gasPrice, not eth_estimateGas.
 */
function isClassicQuoteWithoutExecutableCalldata(quote: ClassicQuote): boolean {
  const q = quote as ClassicQuote & {
    v4Router?: { calldata?: string; routerAddress?: string | null }
    universalRouter?: { commands?: string; routerAddress?: string | null; inputs?: unknown[] }
    methodParameters?: { calldata?: string }
  }
  if (q.v4Router?.calldata && q.v4Router?.routerAddress) {
    return false
  }
  if (
    q.universalRouter?.routerAddress &&
    q.universalRouter?.commands &&
    Array.isArray(q.universalRouter.inputs)
  ) {
    return false
  }
  if (
    q.methodParameters?.calldata &&
    typeof q.methodParameters.calldata === 'string' &&
    q.methodParameters.calldata !== '0x'
  ) {
    return false
  }
  return true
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
export type GetGasEstimatesForClassicQuoteOptions = {
  /** When true, skip on-chain simulation (USD spot quotes have no executable swap calldata). */
  isUsdSpotQuote?: boolean
}

export async function getGasEstimatesForClassicQuote(
  quote: ClassicQuote,
  sender: string,
  chainId: number,
  gasStrategies: GasStrategy[],
  options?: GetGasEstimatesForClassicQuoteOptions
): Promise<GasEstimate[]> {
  const effectiveGasStrategies = normalizeGasStrategiesForEstimate(gasStrategies)

  if (options?.isUsdSpotQuote === true || isClassicQuoteWithoutExecutableCalldata(quote)) {
    const legacy = buildLegacyGasEstimatesFromQuote(quote, effectiveGasStrategies)
    if (legacy.length > 0) {
      getLogger().debug(
        'swapService',
        'getGasEstimatesForClassicQuote',
        options?.isUsdSpotQuote
          ? 'USD spot quote: gasEstimates from quote fields (no executable calldata)'
          : 'Non-executable classic quote: gasEstimates from quote fields',
        { chainId },
      )
    }
    return legacy
  }

  try {
    const config = loadSwapServiceConfig()
    const transaction = await buildTransactionFromClassicQuote(quote, config)
    return await resolveClassicGasEstimates({
      transaction,
      fromAddress: sender,
      chainId,
      quote,
      effectiveGasStrategies,
      mode: 'quotePoll',
      parseClassicQuoteBaseGasLimit,
      buildLegacyGasEstimatesFromQuote,
    })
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
  request: CreateSwapRequestWithGasStrategies,
  options?: { universalRouterVersion?: UniversalRouterVersion },
): Promise<CreateSwapResponse & { gasEstimates?: GasEstimate[] }> {
  const config = loadSwapServiceConfig()
  const requestId = generateRequestId('req')

  try {
    // Extract quote from request
    const quote: Quote = request.quote

    // Build transaction based on quote type
    // Use type guards to determine quote type
    let transaction: TransactionRequest

    const classicBuildOptions: ClassicSwapBuildOptions = {
      permitSignature: request.signature,
      permitData: request.permitData,
      universalRouterVersion: options?.universalRouterVersion,
      deadline: request.deadline ?? undefined,
    }

    // Connect-flow closed loop: if the client already locked quote permitData but omitted
    // signature, resolve the stored EIP-712 signature that matches those exact values.
    if (!classicBuildOptions.permitSignature && classicBuildOptions.permitData) {
      const permit = toPermitSingleFromRequest(classicBuildOptions.permitData)
      const swapper =
        typeof (request.quote as { swapper?: unknown })?.swapper === 'string'
          ? (request.quote as { swapper: string }).swapper
          : undefined
      const chainIdRaw = (request.quote as { chainId?: unknown })?.chainId
      const chainId = typeof chainIdRaw === 'number' ? chainIdRaw : Number(chainIdRaw)
      if (permit && swapper && Number.isFinite(chainId) && chainId > 0) {
        try {
          const stored = await findStoredSignatureMatchingPermitValues({
            owner: swapper,
            chainId,
            permit,
          })
          if (stored) {
            classicBuildOptions.permitSignature = stored
            getLogger().debug(
              'swapService',
              'createSwapService',
              'Injected stored Permit2 signature for CLASSIC swap',
              { requestId, chainId },
            )
          }
        } catch (err) {
          getLogger().warn('swapService', 'createSwapService', 'Stored permit signature lookup failed', {
            requestId,
            error: err instanceof Error ? err.message : String(err),
          })
        }
      }
    }

    if ('route' in quote || 'routeString' in quote) {
      // ClassicQuote - has route or routeString
      transaction = await buildTransactionFromClassicQuote(quote as ClassicQuote, config, classicBuildOptions)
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
      const chainId = requireTradingApiChainId(quote.chainId, 'createSwapService wrap/unwrap')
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
      const chainId = fromTradingApiChainId(transaction.chainId)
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
      const chainId = fromTradingApiChainId(transaction.chainId)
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

      gasEstimates =
        'route' in quote || 'routeString' in quote
          ? await resolveClassicGasEstimates({
              transaction,
              fromAddress,
              chainId,
              quote: quote as ClassicQuote,
              effectiveGasStrategies,
              mode: 'swapCreate',
              parseClassicQuoteBaseGasLimit,
              buildLegacyGasEstimatesFromQuote,
            })
          : []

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

