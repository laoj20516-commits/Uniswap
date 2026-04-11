/**
 * Order Service
 *
 * Service for creating and managing UniswapX orders (Dutch auctions, Priority orders).
 * Handles order creation, signature validation, and order storage.
 */

import { getLogger } from '../../../utils/logger.js'
import { parseSafe } from '../../../types/scalars.js'
import { ChainId, Routing, OrderStatus as BackendOrderStatus } from '../../../types/tradingApi.js'
import { TradingApiOrderStatus } from '../../../types/tradingApi.js'
import { SupportedChainsType } from '@uniswap/sdk-core'
import type {
  OrderRequest,
  OrderResponse,
  Quote,
  DutchQuote,
  DutchQuoteV2,
  DutchQuoteV3,
  PriorityQuote,
  GetOrdersResponse,
  UniswapXOrder,
  DutchOrderInfo,
  DutchOrderInfoV2,
  DutchOrderInfoV3,
  PriorityOrderInfo,
  OrderInput,
  OrderOutput,
  CosignerData,
  DutchInput,
  DutchOutput,
  DutchInputV3,
  DutchOutputV3,
  PriorityInput,
  PriorityOutput,
} from '../../../types/tradingApi.js'
import { OrderType } from '../../../types/tradingApi.js'
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../../../constants/chainAddresses.js'
import { loadOrderServiceConfig } from '../config/orderServiceConfig.js'
import { generateRequestId } from '../../../services/hash-helpers.js'
import { getCurrentTimestamp, getCurrentUnixTimestamp } from '../../../services/time-helpers/index.js'
import { getErrorMessage } from '../../../services/error-helpers.js'
import { BigNumber } from '@ethersproject/bignumber'
import { verifyTypedData, recoverAddress, type Address } from 'viem'
import {
  type ChainAddressesV1,
  getChainAddresses,
  getChainAddressesV2,
  getChainAddressesV3,
} from '../../../services/quoteService.addresses.js'
import {
  getReactor,
  getPermit2,
  OrderType as UniswapXOrderType,
  CosignedV2DutchOrder,
} from '@laotl5342/uniswapx-sdk'
import { parseExclusiveFillerData, ValidationType } from '@laotl5342/uniswapx-sdk'
import {
  getV3OrderHashFromOrderInfo,
  getPriorityOrderHashFromOrderInfo,
} from './uniswapxOrderHashAdapter.js'
import type {
  UnsignedV3DutchOrderInfoJSON,
  UnsignedPriorityOrderInfoJSON,
} from '../../../services/quoteService.types.js'
import { keccak256 } from '@ethersproject/keccak256'
import { getAddress } from '@ethersproject/address'
import { defaultAbiCoder } from '@ethersproject/abi'

/**
 * In-memory order storage (for development/testing)
 * In production, this should be replaced with a database
 */
interface StoredOrder {
  orderId: string
  requestId: string
  orderRequest: OrderRequest
  routingType: Routing
  createdAt: number
  expiresAt: number
  status: BackendOrderStatus
}

const orderStorage = new Map<string, StoredOrder>()

/**
 * Clean up expired orders from storage
 * Uses config to determine cleanup criteria:
 * - Checks enableOrderStorage flag
 * - Uses orderStorageTTL to identify stale orders
 * - Uses maxOrderAgeSecs as additional criteria
 */
function cleanupExpiredOrders(config: ReturnType<typeof loadOrderServiceConfig>): void {
  // Skip cleanup if order storage is disabled
  if (!config.enableOrderStorage) {
    return
  }

  const currentTime = getCurrentTimestamp()
  const expiredOrderIds: string[] = []
  const staleOrderIds: string[] = []

  // Calculate maximum age threshold (convert maxOrderAgeSecs to milliseconds)
  const maxOrderAgeMs = config.maxOrderAgeSecs * 1000
  const storageTTLMs = config.orderStorageTTL

  orderStorage.forEach((order, orderId) => {
    // Check if order has expired (past deadline)
    if (currentTime > order.expiresAt) {
      expiredOrderIds.push(orderId)
    }
    // Check if order is too old (exceeds maxOrderAgeSecs)
    else if (currentTime - order.createdAt > maxOrderAgeMs) {
      staleOrderIds.push(orderId)
    }
    // Check if order exceeds storage TTL
    else if (currentTime - order.createdAt > storageTTLMs) {
      staleOrderIds.push(orderId)
    }
  })

  // Remove expired orders
  expiredOrderIds.forEach((orderId) => {
    orderStorage.delete(orderId)
    getLogger().debug('orderService', 'cleanupExpiredOrders', 'Removed expired order', { orderId })
  })

  // Remove stale orders (avoid duplicates)
  const uniqueStaleIds = staleOrderIds.filter((id) => !expiredOrderIds.includes(id))
  uniqueStaleIds.forEach((orderId) => {
    const order = orderStorage.get(orderId)
    if (order) {
      const orderAge = currentTime - order.createdAt
      orderStorage.delete(orderId)
      getLogger().debug('orderService', 'cleanupExpiredOrders', 'Removed stale order (exceeded TTL)', {
        orderId,
        age: orderAge,
        maxAgeMs: maxOrderAgeMs,
        storageTTLMs,
      })
    }
  })

  const totalRemoved = expiredOrderIds.length + uniqueStaleIds.length
  if (totalRemoved > 0) {
    getLogger().info('orderService', 'cleanupExpiredOrders', 'Cleaned up orders', {
      expiredCount: expiredOrderIds.length,
      staleCount: uniqueStaleIds.length,
      totalRemoved,
      config: {
        enableOrderStorage: config.enableOrderStorage,
        maxOrderAgeSecs: config.maxOrderAgeSecs,
        orderStorageTTL: config.orderStorageTTL,
      },
    })
  }
}

/**
 * Extract order info from quote based on routing type
 */
function extractOrderInfoFromQuote(
  quote: Quote,
  routingType: Routing
): {
  swapper: string
  chainId: number
  deadline: number
  nonce: string
  inputToken?: string
} {
  if (routingType === Routing.DUTCH_LIMIT && 'orderInfo' in quote) {
    const orderInfo = (quote as DutchQuote).orderInfo
    return {
      swapper: orderInfo.swapper || '',
      chainId: orderInfo.chainId || 1,
      deadline: orderInfo.deadline || 0,
      nonce: orderInfo.nonce || '0',
      inputToken: undefined,
    }
  } else if (routingType === Routing.DUTCH_V2 && 'orderInfo' in quote) {
    const orderInfo = (quote as DutchQuoteV2).orderInfo
    return {
      swapper: orderInfo.swapper || '',
      chainId: orderInfo.chainId || 1,
      deadline: orderInfo.deadline || 0,
      nonce: orderInfo.nonce || '0',
      inputToken: orderInfo.input?.token,
    }
  } else if (routingType === Routing.DUTCH_V3 && 'orderInfo' in quote) {
    const orderInfo = (quote as DutchQuoteV3).orderInfo
    return {
      swapper: orderInfo.swapper || '',
      chainId: orderInfo.chainId || 1,
      deadline: orderInfo.deadline || 0,
      nonce: orderInfo.nonce || '0',
      inputToken: orderInfo.input?.token,
    }
  } else if (routingType === Routing.PRIORITY && 'orderInfo' in quote) {
    const orderInfo = (quote as PriorityQuote).orderInfo
    return {
      swapper: orderInfo.swapper || '',
      chainId: orderInfo.chainId || 1,
      deadline: orderInfo.deadline || 0,
      nonce: orderInfo.nonce || '0',
      inputToken: orderInfo.input?.token,
    }
  }

  throw new Error(`Unable to extract order info from quote for routing type: ${routingType}`)
}

/**
 * Decode encodedOrder to extract missing fields (exclusiveFiller, exclusivityOverrideBps, permit2Signature)
 * Attempts to decode V3 or PRIORITY order structure to extract these fields
 */
function decodeEncodedOrderFields(
  encodedOrder: string,
  routingType: Routing
): {
  exclusiveFiller: string
  exclusivityOverrideBps: string
  permit2Signature: string
} {
  // Default values
  const defaults = {
    exclusiveFiller: NATIVE_ADDRESS_FOR_TRADING_API,
    exclusivityOverrideBps: '0',
    permit2Signature: encodedOrder || '0x',
  }

  if (!encodedOrder || encodedOrder === '0x' || encodedOrder.length < 10) {
    return defaults
  }

  try {
    if (routingType === Routing.DUTCH_V3) {
      // V3 order ABI structure
      const V3_ORDER_ABI =
        'tuple(address reactor, address swapper, uint256 deadline, uint256 nonce, tuple(uint256 startAmount, uint256 maxAmount, uint256 adjustmentPerGweiBaseFee, tuple(uint256[] relativeBlocks, uint256[] relativeAmounts) curve) input, tuple(address token, uint256 startAmount, uint256 minAmount, uint256 adjustmentPerGweiBaseFee, tuple(uint256[] relativeBlocks, uint256[] relativeAmounts) curve, address recipient)[] outputs, address exclusiveFiller, uint256 exclusivityOverrideBps, bytes permit2Signature, address additionalValidationContract, bytes additionalValidationData)'

      try {
        const decoded = defaultAbiCoder.decode([V3_ORDER_ABI], encodedOrder)
        const orderData = decoded[0]

        // Convert BigNumber to string for exclusivityOverrideBps
        const exclusivityOverrideBps =
          orderData.exclusivityOverrideBps instanceof BigNumber
            ? orderData.exclusivityOverrideBps.toString()
            : String(orderData.exclusivityOverrideBps || '0')

        return {
          exclusiveFiller: orderData.exclusiveFiller || defaults.exclusiveFiller,
          exclusivityOverrideBps: exclusivityOverrideBps || defaults.exclusivityOverrideBps,
          permit2Signature: orderData.permit2Signature || defaults.permit2Signature,
        }
      } catch (decodeError) {
        getLogger().debug('orderService', 'decodeEncodedOrderFields', 'Failed to decode V3 order, using defaults', {
          error: getErrorMessage(decodeError),
        })
        return defaults
      }
    } else if (routingType === Routing.PRIORITY) {
      // PRIORITY order ABI structure
      const PRIORITY_ORDER_ABI =
        'tuple(address reactor, address swapper, uint256 deadline, uint256 nonce, tuple(address token, uint256 amount, uint256 mpsPerPriorityFeeWei) input, tuple(address token, uint256 amount, uint256 mpsPerPriorityFeeWei, address recipient)[] outputs, address exclusiveFiller, uint256 exclusivityOverrideBps, bytes permit2Signature, address additionalValidationContract, bytes additionalValidationData, uint256 baselinePriorityFeeWei, uint256 auctionStartBlock)'

      try {
        const decoded = defaultAbiCoder.decode([PRIORITY_ORDER_ABI], encodedOrder)
        const orderData = decoded[0]

        // Convert BigNumber to string for exclusivityOverrideBps
        const exclusivityOverrideBps =
          orderData.exclusivityOverrideBps instanceof BigNumber
            ? orderData.exclusivityOverrideBps.toString()
            : String(orderData.exclusivityOverrideBps || '0')

        return {
          exclusiveFiller: orderData.exclusiveFiller || defaults.exclusiveFiller,
          exclusivityOverrideBps: exclusivityOverrideBps || defaults.exclusivityOverrideBps,
          permit2Signature: orderData.permit2Signature || defaults.permit2Signature,
        }
      } catch (decodeError) {
        getLogger().debug('orderService', 'decodeEncodedOrderFields', 'Failed to decode PRIORITY order, using defaults', {
          error: getErrorMessage(decodeError),
        })
        return defaults
      }
    }

    // Unknown routing type, return defaults
    return defaults
  } catch (error) {
    getLogger().debug('orderService', 'decodeEncodedOrderFields', 'Failed to decode encodedOrder, using defaults', {
      error: getErrorMessage(error),
      routingType,
    })
    return defaults
  }
}

/**
 * Build UnsignedV3DutchOrderInfoJSON from DutchQuoteV3
 * Note: This converts from Trading API types to internal order generation types
 */
function buildV3OrderInfoJSON(quote: DutchQuoteV3): UnsignedV3DutchOrderInfoJSON {
  const orderInfo = quote.orderInfo
  const encodedOrder = quote.encodedOrder || '0x'

  // Decode missing fields from encodedOrder
  const decodedFields = decodeEncodedOrderFields(encodedOrder, Routing.DUTCH_V3)

  return {
    reactor: orderInfo.reactor || '',
    swapper: orderInfo.swapper || '',
    nonce: orderInfo.nonce || '0',
    deadline: orderInfo.deadline || 0,
    additionalValidationContract: orderInfo.additionalValidationContract || NATIVE_ADDRESS_FOR_TRADING_API,
    additionalValidationData: orderInfo.additionalValidationData || '0x',
    exclusiveFiller: decodedFields.exclusiveFiller,
    exclusivityOverrideBps: decodedFields.exclusivityOverrideBps,
    permit2Signature: decodedFields.permit2Signature,
    startingBaseFee: orderInfo.startingBaseFee || '0',
    input: {
      startAmount: orderInfo.input.startAmount || '0',
      maxAmount: orderInfo.input.maxAmount || '0',
      adjustmentPerGweiBaseFee: orderInfo.input.adjustmentPerGweiBaseFee || '0',
      curve: {
        relativeBlocks: orderInfo.input.curve?.relativeBlocks || [],
        relativeAmounts: orderInfo.input.curve?.relativeAmounts || [],
      },
    },
    outputs: (orderInfo.outputs || []).map((output) => ({
      token: output.token || '',
      startAmount: output.startAmount || '0',
      minAmount: output.minAmount || '0',
      adjustmentPerGweiBaseFee: output.adjustmentPerGweiBaseFee || '0',
      curve: {
        relativeBlocks: output.curve?.relativeBlocks || [],
        relativeAmounts: output.curve?.relativeAmounts || [],
      },
      recipient: output.recipient || '',
    })),
  }
}

/**
 * Build UnsignedPriorityOrderInfoJSON from PriorityQuote
 * Note: This converts from Trading API types to internal order generation types
 */
function buildPriorityOrderInfoJSON(quote: PriorityQuote): UnsignedPriorityOrderInfoJSON {
  const orderInfo = quote.orderInfo
  const encodedOrder = quote.encodedOrder || '0x'

  // Extract mpsPerPriorityFeeWei from input (it's in PriorityInput)
  const inputMpsPerPriorityFeeWei = orderInfo.input.mpsPerPriorityFeeWei || '0'

  // Decode missing fields from encodedOrder
  const decodedFields = decodeEncodedOrderFields(encodedOrder, Routing.PRIORITY)

  return {
    reactor: orderInfo.reactor || '',
    swapper: orderInfo.swapper || '',
    nonce: orderInfo.nonce || '0',
    deadline: orderInfo.deadline || 0,
    additionalValidationContract: orderInfo.additionalValidationContract || NATIVE_ADDRESS_FOR_TRADING_API,
    additionalValidationData: orderInfo.additionalValidationData || '0x',
    exclusiveFiller: decodedFields.exclusiveFiller,
    exclusivityOverrideBps: decodedFields.exclusivityOverrideBps,
    permit2Signature: decodedFields.permit2Signature,
    mpsPerPriorityFeeWei: inputMpsPerPriorityFeeWei,
    baselinePriorityFeeWei: orderInfo.baselinePriorityFeeWei || '0',
    auctionStartBlock: orderInfo.auctionStartBlock || '0',
    input: {
      token: orderInfo.input.token || '',
      amount: orderInfo.input.amount || '0',
      mpsPerPriorityFeeWei: inputMpsPerPriorityFeeWei,
    },
    outputs: (orderInfo.outputs || []).map((output) => ({
      token: output.token || '',
      amount: output.amount || '0',
      mpsPerPriorityFeeWei: output.mpsPerPriorityFeeWei || '0',
      recipient: output.recipient || '',
    })),
  }
}

/**
 * Recover address from signature and hash using ecrecover
 * Uses viem to recover the signer address from a keccak256 hash and signature
 */
async function recoverAddressFromSignature(hash: string, signature: string): Promise<string | null> {
  try {
    const recovered = await recoverAddress({
      hash: hash as `0x${string}`,
      signature: signature as `0x${string}`,
    })
    return getAddress(recovered).toLowerCase()
  } catch (error) {
    getLogger().error('orderService', 'recoverAddressFromSignature', 'Failed to recover address', {
      error: getErrorMessage(error),
    })
    return null
  }
}

/**
 * Get EIP-712 domain for UniswapX orders
 * Domain uses Permit2 contract address as verifyingContract
 */
async function getEIP712Domain(chainId: ChainId): Promise<{
  name: string
  version: string
  chainId: number
  verifyingContract: Address
}> {
  let permit2Address: string
  try {
    permit2Address = getPermit2(chainId) ?? ''
  } catch {
    permit2Address = ''
  }
  if (!permit2Address) {
    const chainAddresses: ChainAddressesV1 = await getChainAddresses(chainId)
    permit2Address = (chainAddresses.permit2Address as `0x${string}`) || '0x000000000022D473030F116dDEE9F6B43aC78BA3'
  }

  return {
    name: 'Permit2',
    version: '1',
    chainId: chainId as number,
    verifyingContract: permit2Address as Address,
  }
}

/**
 * EIP-712 message type for DUTCH_LIMIT order
 */
interface DutchLimitEIP712Message {
  info: {
    reactor: Address
    swapper: Address
    nonce: bigint
    deadline: bigint
    additionalValidationContract: Address
    additionalValidationData: `0x${string}`
  }
  decayStartTime: bigint
  decayEndTime: bigint
  exclusiveFiller: Address
  exclusivityOverrideBps: bigint
  inputToken: Address
  inputStartAmount: bigint
  inputEndAmount: bigint
  outputs: Array<{
    token: Address
    startAmount: bigint
    endAmount: bigint
    recipient: Address
  }>
}

/**
 * Build EIP-712 message for DUTCH_LIMIT order
 */
function buildDutchLimitMessage(quote: DutchQuote): DutchLimitEIP712Message {
  const dutchOrderInfo = quote.orderInfo
  return {
    info: {
      reactor: dutchOrderInfo.reactor as Address,
      swapper: dutchOrderInfo.swapper as Address,
      nonce: BigInt(dutchOrderInfo.nonce),
      deadline: BigInt(dutchOrderInfo.deadline),
      additionalValidationContract: (dutchOrderInfo.additionalValidationContract || NATIVE_ADDRESS_FOR_TRADING_API) as Address,
      additionalValidationData: (dutchOrderInfo.additionalValidationData || '0x') as `0x${string}`,
    },
    decayStartTime: BigInt(dutchOrderInfo.decayStartTime || 0),
    decayEndTime: BigInt(dutchOrderInfo.decayEndTime || 0),
    exclusiveFiller: (dutchOrderInfo.exclusiveFiller || NATIVE_ADDRESS_FOR_TRADING_API) as Address,
    exclusivityOverrideBps: BigInt(dutchOrderInfo.exclusivityOverrideBps || '0'),
    inputToken: dutchOrderInfo.input.token as Address,
    inputStartAmount: BigInt(dutchOrderInfo.input.startAmount),
    inputEndAmount: BigInt(dutchOrderInfo.input.endAmount),
    outputs: dutchOrderInfo.outputs.map((output) => ({
      token: output.token as Address,
      startAmount: BigInt(output.startAmount),
      endAmount: BigInt(output.endAmount),
      recipient: output.recipient as Address,
    })),
  }
}

/**
 * EIP-712 message type for DUTCH_V2 order
 */
interface DutchV2EIP712Message {
  info: {
    reactor: Address
    swapper: Address
    nonce: bigint
    deadline: bigint
    additionalValidationContract: Address
    additionalValidationData: `0x${string}`
  }
  cosigner: Address
  baseInputToken: Address
  baseInputStartAmount: bigint
  baseInputEndAmount: bigint
  baseOutputs: Array<{
    token: Address
    startAmount: bigint
    endAmount: bigint
    recipient: Address
  }>
}

/**
 * Build EIP-712 message for DUTCH_V2 order
 */
async function buildDutchV2Message(quote: DutchQuoteV2): Promise<DutchV2EIP712Message> {
  const dutchV2OrderInfo = quote.orderInfo
  const chainId = dutchV2OrderInfo.chainId as unknown as ChainId
  const chainAddresses = await getChainAddressesV2(chainId)
  return {
    info: {
      reactor: dutchV2OrderInfo.reactor as Address,
      swapper: dutchV2OrderInfo.swapper as Address,
      nonce: BigInt(dutchV2OrderInfo.nonce),
      deadline: BigInt(dutchV2OrderInfo.deadline),
      additionalValidationContract: (dutchV2OrderInfo.additionalValidationContract || NATIVE_ADDRESS_FOR_TRADING_API) as Address,
      additionalValidationData: (dutchV2OrderInfo.additionalValidationData || '0x') as `0x${string}`,
    },
    cosigner: (dutchV2OrderInfo.cosigner || chainAddresses.cosigner || NATIVE_ADDRESS_FOR_TRADING_API) as Address,
    baseInputToken: dutchV2OrderInfo.input.token as Address,
    baseInputStartAmount: BigInt(dutchV2OrderInfo.input.startAmount),
    baseInputEndAmount: BigInt(dutchV2OrderInfo.input.endAmount),
    baseOutputs: dutchV2OrderInfo.outputs.map((output) => ({
      token: output.token as Address,
      startAmount: BigInt(output.startAmount),
      endAmount: BigInt(output.endAmount),
      recipient: output.recipient as Address,
    })),
  }
}

/**
 * EIP-712 types structure
 */
interface EIP712Types {
  [key: string]: Array<{ name: string; type: string }>
}

/**
 * Build EIP-712 types based on routing type
 * Note: Only DUTCH_LIMIT and DUTCH_V2 support EIP-712 typed data
 * V3 and PRIORITY use keccak256 hash instead
 * CLASSIC, BRIDGE, WRAP, UNWRAP don't support order creation
 */
function getEIP712Types(routingType: Routing): EIP712Types {
  if (routingType === Routing.DUTCH_LIMIT) {
    return {
      ExclusiveDutchOrder: [
        { name: 'info', type: 'OrderInfo' },
        { name: 'decayStartTime', type: 'uint256' },
        { name: 'decayEndTime', type: 'uint256' },
        { name: 'exclusiveFiller', type: 'address' },
        { name: 'exclusivityOverrideBps', type: 'uint256' },
        { name: 'inputToken', type: 'address' },
        { name: 'inputStartAmount', type: 'uint256' },
        { name: 'inputEndAmount', type: 'uint256' },
        { name: 'outputs', type: 'DutchOutput[]' },
      ],
      OrderInfo: [
        { name: 'reactor', type: 'address' },
        { name: 'swapper', type: 'address' },
        { name: 'nonce', type: 'uint256' },
        { name: 'deadline', type: 'uint256' },
        { name: 'additionalValidationContract', type: 'address' },
        { name: 'additionalValidationData', type: 'bytes' },
      ],
      DutchOutput: [
        { name: 'token', type: 'address' },
        { name: 'startAmount', type: 'uint256' },
        { name: 'endAmount', type: 'uint256' },
        { name: 'recipient', type: 'address' },
      ],
    }
  } else if (routingType === Routing.DUTCH_V2) {
    return {
      V2DutchOrder: [
        { name: 'info', type: 'OrderInfo' },
        { name: 'cosigner', type: 'address' },
        { name: 'baseInputToken', type: 'address' },
        { name: 'baseInputStartAmount', type: 'uint256' },
        { name: 'baseInputEndAmount', type: 'uint256' },
        { name: 'baseOutputs', type: 'DutchOutput[]' },
      ],
      OrderInfo: [
        { name: 'reactor', type: 'address' },
        { name: 'swapper', type: 'address' },
        { name: 'nonce', type: 'uint256' },
        { name: 'deadline', type: 'uint256' },
        { name: 'additionalValidationContract', type: 'address' },
        { name: 'additionalValidationData', type: 'bytes' },
      ],
      DutchOutput: [
        { name: 'token', type: 'address' },
        { name: 'startAmount', type: 'uint256' },
        { name: 'endAmount', type: 'uint256' },
        { name: 'recipient', type: 'address' },
      ],
    }
  }

  // V3 and PRIORITY use keccak256 hash, not EIP-712
  // CLASSIC, BRIDGE, WRAP, UNWRAP don't support order creation
  throw new Error(`EIP-712 types not defined for routing type: ${routingType}`)
}

/**
 * Build EIP-712 message based on routing type
 * Note: Only DUTCH_LIMIT and DUTCH_V2 support EIP-712 messages
 * V3 and PRIORITY use keccak256 hash instead
 */
async function buildEIP712Message(
  quote: DutchQuote | DutchQuoteV2 | DutchQuoteV3 | PriorityQuote,
  routingType: Routing
): Promise<Record<string, unknown>> {
  if (routingType === Routing.DUTCH_LIMIT && 'orderInfo' in quote) {
    return buildDutchLimitMessage(quote as DutchQuote) as unknown as Record<string, unknown>
  } else if (routingType === Routing.DUTCH_V2 && 'orderInfo' in quote) {
    return (await buildDutchV2Message(quote as DutchQuoteV2)) as unknown as Record<string, unknown>
  }

  // V3 and PRIORITY use keccak256 hash, not EIP-712
  // CLASSIC, BRIDGE, WRAP, UNWRAP don't support order creation (no orderInfo)
  throw new Error(`EIP-712 message building not supported for routing type: ${routingType}`)
}

/**
 * Get primary type for EIP-712 based on routing type
 */
function getPrimaryType(routingType: Routing): string {
  if (routingType === Routing.DUTCH_LIMIT) {
    return 'ExclusiveDutchOrder'
  } else if (routingType === Routing.DUTCH_V2) {
    return 'V2DutchOrder'
  }

  throw new Error(`Primary type not defined for routing type: ${routingType}`)
}

/**
 * Validate order signature using EIP-712 typed data verification
 */
async function validateOrderSignature(
  orderRequest: OrderRequest,
  routingType: Routing,
  config: ReturnType<typeof loadOrderServiceConfig>
): Promise<boolean> {
  if (!config.enableSignatureValidation) {
    return true // Skip validation if disabled
  }

  // Check that signature exists
  if (!orderRequest.signature || orderRequest.signature.length === 0) {
    getLogger().warn('orderService', 'validateOrderSignature', 'Missing signature', {
      routingType,
    })
    return false
  }

  try {
    // Extract order info to get swapper address and chain ID
    const orderInfo = extractOrderInfoFromQuote(orderRequest.quote, routingType)
    const swapper = orderInfo.swapper
    const chainId = orderInfo.chainId

    if (!swapper || swapper === NATIVE_ADDRESS_FOR_TRADING_API) {
      getLogger().warn('orderService', 'validateOrderSignature', 'Invalid swapper address', {
        routingType,
        swapper,
      })
      return false
    }

    // Basic signature format check (65 bytes for standard ECDSA signature)
    const signature = orderRequest.signature
    if (signature.length < 130) {
      // 0x + 130 hex chars = 65 bytes
      getLogger().warn('orderService', 'validateOrderSignature', 'Invalid signature length', {
        routingType,
        signatureLength: signature.length,
      })
      return false
    }

    // For DUTCH_LIMIT and DUTCH_V2, use EIP-712 signature verification
    if (routingType === Routing.DUTCH_LIMIT || routingType === Routing.DUTCH_V2) {
      try {
        const domain = await getEIP712Domain(chainId)
        const types = getEIP712Types(routingType)
        const message = await buildEIP712Message(orderRequest.quote, routingType)
        const primaryType = getPrimaryType(routingType)

        // Verify signature using viem's verifyTypedData
        const isValid = await verifyTypedData({
          address: swapper as Address,
          domain,
          types,
          primaryType,
          message,
          signature: signature as `0x${string}`,
        })

        if (!isValid) {
          getLogger().warn('orderService', 'validateOrderSignature', 'EIP-712 signature verification failed', {
            routingType,
            swapper,
            chainId,
          })
          return false
        }

        getLogger().debug('orderService', 'validateOrderSignature', 'EIP-712 signature verification passed', {
          routingType,
          swapper,
          chainId,
          primaryType,
        })

        return true
      } catch (error) {
        getLogger().error('orderService', 'validateOrderSignature', 'EIP-712 signature verification error', {
          routingType,
          swapper,
          chainId,
          error: getErrorMessage(error),
        })
        return false
      }
    }

    // For V3 and PRIORITY orders, signature verification uses keccak256 hash
    // Generate order hash and recover signer address from signature
    if (routingType === Routing.DUTCH_V3 && 'orderInfo' in orderRequest.quote) {
      try {
        const quoteV3 = orderRequest.quote as DutchQuoteV3
        const orderInfoJSON = buildV3OrderInfoJSON(quoteV3)

        // Validate reactor address: prefer @laotl5342/uniswapx-sdk (same repo); fallback to quoteService.addresses
        try {
          let expectedReactor: string | undefined
          try {
            expectedReactor = getReactor(chainId, UniswapXOrderType.Dutch)
          } catch {
            const chainIdAsSupportedChain = chainId as unknown as SupportedChainsType
            const chainAddressesV3 = await getChainAddressesV3(chainIdAsSupportedChain)
            expectedReactor = chainAddressesV3.reactor
          }
          if (expectedReactor && quoteV3.orderInfo.reactor && quoteV3.orderInfo.reactor.toLowerCase() !== expectedReactor.toLowerCase()) {
            getLogger().warn('orderService', 'validateOrderSignature', 'V3 reactor address mismatch', {
              routingType,
              swapper,
              chainId,
              expectedReactor,
              actualReactor: quoteV3.orderInfo.reactor,
            })
          }
        } catch (chainAddressError) {
          getLogger().debug('orderService', 'validateOrderSignature', 'Skipping V3 reactor validation (unsupported chain)', {
            chainId,
            error: getErrorMessage(chainAddressError),
          })
        }

        // Extract input token from orderInfo
        const inputToken = quoteV3.orderInfo.input?.token || ''
        if (!inputToken) {
          getLogger().warn('orderService', 'validateOrderSignature', 'Missing input token for V3 order', {
            routingType,
            swapper,
            chainId,
          })
          return false
        }

        // Generate order hash using SDK (same logic as frontend)
        const orderHash = getV3OrderHashFromOrderInfo(orderInfoJSON, chainId, inputToken)

        // Recover signer address from signature
        const recoveredAddress = await recoverAddressFromSignature(orderHash, signature)
        if (!recoveredAddress) {
          getLogger().warn('orderService', 'validateOrderSignature', 'Failed to recover address from V3 signature', {
            routingType,
            swapper,
            chainId,
          })
          return false
        }

        // Compare recovered address with swapper address
        const swapperLower = swapper.toLowerCase()
        if (recoveredAddress !== swapperLower) {
          getLogger().warn('orderService', 'validateOrderSignature', 'V3 signature verification failed - address mismatch', {
            routingType,
            swapper,
            recoveredAddress,
            chainId,
          })
          return false
        }

        getLogger().debug('orderService', 'validateOrderSignature', 'V3 signature verification passed', {
          routingType,
          swapper,
          chainId,
          orderHash: orderHash.substring(0, 20) + '...',
        })

        return true
      } catch (error) {
        getLogger().error('orderService', 'validateOrderSignature', 'V3 signature verification error', {
          routingType,
          swapper,
          chainId,
          error: getErrorMessage(error),
        })
        return false
      }
    } else if (routingType === Routing.PRIORITY && 'orderInfo' in orderRequest.quote) {
      try {
        const quotePriority = orderRequest.quote as PriorityQuote
        const orderInfoJSON = buildPriorityOrderInfoJSON(quotePriority)

        // Generate order hash using SDK (same logic as frontend)
        const orderHash = getPriorityOrderHashFromOrderInfo(orderInfoJSON, chainId)

        // Recover signer address from signature
        const recoveredAddress = await recoverAddressFromSignature(orderHash, signature)
        if (!recoveredAddress) {
          getLogger().warn('orderService', 'validateOrderSignature', 'Failed to recover address from PRIORITY signature', {
            routingType,
            swapper,
            chainId,
          })
          return false
        }

        // Compare recovered address with swapper address
        const swapperLower = swapper.toLowerCase()
        if (recoveredAddress !== swapperLower) {
          getLogger().warn('orderService', 'validateOrderSignature', 'PRIORITY signature verification failed - address mismatch', {
            routingType,
            swapper,
            recoveredAddress,
            chainId,
          })
          return false
        }

        getLogger().debug('orderService', 'validateOrderSignature', 'PRIORITY signature verification passed', {
          routingType,
          swapper,
          chainId,
          orderHash: orderHash.substring(0, 20) + '...',
        })

        return true
      } catch (error) {
        getLogger().error('orderService', 'validateOrderSignature', 'PRIORITY signature verification error', {
          routingType,
          swapper,
          chainId,
          error: getErrorMessage(error),
        })
        return false
      }
    }

    // Unknown routing type
    getLogger().warn('orderService', 'validateOrderSignature', 'Unknown routing type for signature verification', {
      routingType,
      swapper,
      chainId,
    })
    return false
  } catch (error) {
    getLogger().error('orderService', 'validateOrderSignature', 'Signature validation error', {
      routingType,
      error: getErrorMessage(error),
    })
    return false
  }
}

/**
 * Validate order expiration and extract deadline
 */
function validateOrderExpiration(
  quote: Quote,
  routingType: Routing,
  config: ReturnType<typeof loadOrderServiceConfig>
): { valid: boolean; status: BackendOrderStatus; deadline: number } {
  // orderInfo.deadline is Unix seconds (API/chain convention); use unix time for all comparisons
  const nowSec = getCurrentUnixTimestamp()

  // Extract deadline from orderInfo (structure varies by quote type)
  let deadline: number | undefined

  if ('orderInfo' in quote) {
    const orderInfo = (quote as DutchQuote | DutchQuoteV2 | DutchQuoteV3 | PriorityQuote).orderInfo
    if ('deadline' in orderInfo && typeof orderInfo.deadline === 'number') {
      deadline = orderInfo.deadline
    } else if ('deadline' in orderInfo && typeof orderInfo.deadline === 'string') {
      deadline = parseInt(orderInfo.deadline, 10)
    }
  }

  if (!deadline || deadline === 0) {
    // If no deadline, consider it valid but unverified
    getLogger().warn('orderService', 'validateOrderExpiration', 'No deadline found in order', {
      routingType,
    })
    return { valid: true, status: BackendOrderStatus.UNVERIFIED, deadline: nowSec + config.expirationBufferSecs }
  }

  // Check if order is expired
  if (nowSec > deadline) {
    getLogger().debug('orderService', 'validateOrderExpiration', 'Order expired', {
      routingType,
      nowSec,
      deadline,
      expiredBy: nowSec - deadline,
    })
    return { valid: false, status: BackendOrderStatus.EXPIRED, deadline }
  }

  // Check if order expires too soon (within buffer)
  const timeUntilExpiry = deadline - nowSec
  if (timeUntilExpiry < config.expirationBufferSecs) {
    getLogger().warn('orderService', 'validateOrderExpiration', 'Order expires too soon', {
      routingType,
      nowSec,
      deadline,
      timeUntilExpiry,
      bufferSecs: config.expirationBufferSecs,
    })
    // Still valid, but warn
  }

  // Check if order is too old (based on creation time)
  // Extract quoteTimestamp if available (typically unix seconds)
  let quoteTimestamp: number | undefined
  if ('quoteTimestamp' in quote && typeof quote.quoteTimestamp === 'number') {
    quoteTimestamp = quote.quoteTimestamp
  }

  if (quoteTimestamp) {
    const orderAge = nowSec - quoteTimestamp
    if (orderAge > config.maxOrderAgeSecs) {
      getLogger().warn('orderService', 'validateOrderExpiration', 'Order too old', {
        routingType,
        nowSec,
        quoteTimestamp,
        orderAge,
        maxOrderAgeSecs: config.maxOrderAgeSecs,
      })
      return { valid: false, status: BackendOrderStatus.EXPIRED, deadline }
    }
  }

  return { valid: true, status: BackendOrderStatus.OPEN, deadline }
}

/**
 * Determine routing type from quote
 * Uses config to validate routing type support
 */
function getRoutingTypeFromQuote(
  quote: Quote,
  config?: ReturnType<typeof loadOrderServiceConfig>
): Routing {
  // Check for Priority order (has mpsPerPriorityFeeWei or baselinePriorityFeeWei)
  if ('orderInfo' in quote) {
    const orderInfo = (quote as DutchQuote | DutchQuoteV2 | DutchQuoteV3 | PriorityQuote).orderInfo
    if ('mpsPerPriorityFeeWei' in orderInfo || 'baselinePriorityFeeWei' in orderInfo) {
      return Routing.PRIORITY
    }

    // Check for V3 order (has curve in input/output)
    if ('input' in orderInfo && orderInfo.input && typeof orderInfo.input === 'object') {
      const input = orderInfo.input
      if (
        ('curve' in input && input.curve) ||
        ('adjustmentPerGweiBaseFee' in input && input.adjustmentPerGweiBaseFee)
      ) {
        return Routing.DUTCH_V3
      }
    }

    // Check for V2 order (has cosigner)
    if ('cosigner' in orderInfo && orderInfo.cosigner) {
      return Routing.DUTCH_V2
    }

    // Default to DUTCH_LIMIT (V1) if has reactor but no other distinguishing features
    if ('reactor' in orderInfo && orderInfo.reactor) {
      return Routing.DUTCH_LIMIT
    }
  }

  // Fallback to DUTCH_LIMIT
  getLogger().warn('orderService', 'getRoutingTypeFromQuote', 'Unable to determine routing type, defaulting to DUTCH_LIMIT', {
    quoteKeys: Object.keys(quote),
  })
  return Routing.DUTCH_LIMIT
}

/**
 * Generate order ID
 */
function generateOrderId(requestId: string, quoteId?: string): string {
  const timestamp = getCurrentTimestamp()
  const random = Math.random().toString(36).substring(2, 9)
  // Use quoteId if available, otherwise use requestId
  const baseId = quoteId || requestId
  return `order_${baseId}_${timestamp}_${random}`
}

/**
 * Store order in memory storage
 */
function storeOrder(
  orderId: string,
  requestId: string,
  orderRequest: OrderRequest,
  routingType: Routing,
  deadline: number,
  status: BackendOrderStatus,
  config: ReturnType<typeof loadOrderServiceConfig>
): void {
  // deadline is in Unix seconds; cleanupExpiredOrders compares with getCurrentTimestamp() (ms), so store expiresAt in ms
  const storedOrder: StoredOrder = {
    orderId,
    requestId,
    orderRequest,
    routingType,
    createdAt: getCurrentTimestamp(),
    expiresAt: deadline * 1000,
    status,
  }

  orderStorage.set(orderId, storedOrder)

  getLogger().debug('orderService', 'storeOrder', 'Order stored', {
    orderId,
    requestId,
    routingType,
    deadline,
    status,
    storageSize: orderStorage.size,
  })

  // Cleanup expired orders periodically (every 100 orders)
  if (orderStorage.size % 100 === 0) {
    cleanupExpiredOrders(config)
  }
}

/**
 * Supported routing types for order creation
 * Only UniswapX gasless orders support order creation (have orderInfo)
 */
const SUPPORTED_ORDER_ROUTING_TYPES: readonly Routing[] = [
  Routing.DUTCH_LIMIT,
  Routing.DUTCH_V2,
  Routing.DUTCH_V3,
  Routing.PRIORITY,
] as const

/**
 * Map routing type to OrderType enum
 * Used for converting internal routing types to API order types
 */
const ROUTING_TO_ORDER_TYPE_MAP: Record<Routing, OrderType> = {
  [Routing.DUTCH_LIMIT]: OrderType.DUTCH_LIMIT,
  [Routing.DUTCH_V2]: OrderType.DUTCH_V2,
  [Routing.DUTCH_V3]: OrderType.DUTCH_V3,
  [Routing.PRIORITY]: OrderType.PRIORITY,
  [Routing.CLASSIC]: OrderType.DUTCH, // Fallback
  [Routing.BRIDGE]: OrderType.DUTCH, // Fallback
  [Routing.WRAP]: OrderType.DUTCH, // Fallback
  [Routing.UNWRAP]: OrderType.DUTCH, // Fallback
  [Routing.LIMIT_ORDER]: OrderType.DUTCH_LIMIT, // Fallback
} as const

/**
 * Map order status string to BackendOrderStatus enum
 * Used for filtering orders by status
 */
const ORDER_STATUS_MAP: Record<string, BackendOrderStatus> = {
  open: BackendOrderStatus.OPEN,
  expired: BackendOrderStatus.EXPIRED,
  error: BackendOrderStatus.ERROR,
  cancelled: BackendOrderStatus.CANCELLED,
  filled: BackendOrderStatus.FILLED,
  unverified: BackendOrderStatus.UNVERIFIED,
  'insufficient-funds': BackendOrderStatus.INSUFFICIENT_FUNDS,
  'pending-cancellation': BackendOrderStatus.PENDING_CANCELLATION,
} as const

/**
 * OrderType alias mapping for flexible matching
 * Supports various string formats for order types
 */
const ORDER_TYPE_ALIASES: Record<string, OrderType> = {
  'dutchlimit': OrderType.DUTCH_LIMIT,
  'dutch_limit': OrderType.DUTCH_LIMIT,
  'dutch_v2': OrderType.DUTCH_V2,
  'dutchv2': OrderType.DUTCH_V2,
  'dutch_v3': OrderType.DUTCH_V3,
  'dutchv3': OrderType.DUTCH_V3,
  'priority': OrderType.PRIORITY,
  'dutch': OrderType.DUTCH,
} as const

/**
 * Check if routing type supports order creation
 */
function isOrderRoutingTypeSupported(routingType: Routing): boolean {
  return SUPPORTED_ORDER_ROUTING_TYPES.includes(routingType)
}

/**
 * Get OrderType from Routing type
 */
function getOrderTypeFromRouting(routingType: Routing): OrderType {
  return ROUTING_TO_ORDER_TYPE_MAP[routingType] || OrderType.DUTCH_LIMIT
}

/**
 * Check if order type matches requested type(s)
 * Supports multiple types separated by comma and various aliases
 */
function matchesOrderType(orderType: OrderType, requestedTypes: string[]): boolean {
  const orderTypeLower = orderType.toLowerCase()

  return requestedTypes.some((requestedType) => {
    const requestedLower = requestedType.toLowerCase().trim()

    // Direct match
    if (orderTypeLower === requestedLower || orderType === requestedType) {
      return true
    }

    // Alias match
    const aliasType = ORDER_TYPE_ALIASES[requestedLower]
    if (aliasType && aliasType === orderType) {
      return true
    }

    return false
  })
}

/**
 * Validate order request structure
 * Uses config to validate configuration-dependent rules
 */
function validateOrderRequestStructure(
  orderRequest: OrderRequest,
  config: ReturnType<typeof loadOrderServiceConfig>
): void {
  if (!orderRequest.quote) {
    throw new Error('Missing required field: quote')
  }

  if (!orderRequest.signature) {
    throw new Error('Missing required field: signature')
  }

  // Validate routing type
  const routingType = orderRequest.routing || getRoutingTypeFromQuote(orderRequest.quote, config)
  if (!isOrderRoutingTypeSupported(routingType)) {
    throw new Error(
      `Order creation not supported for routing type: ${routingType}. Only DUTCH_LIMIT, DUTCH_V2, DUTCH_V3, and PRIORITY support order creation.`
    )
  }

  // Validate quote structure matches routing type
  if (!('orderInfo' in orderRequest.quote)) {
    throw new Error('Invalid quote structure: missing orderInfo')
  }

  // Additional validation based on config
  if (config.enableSignatureValidation && !orderRequest.signature) {
    throw new Error('Signature validation is enabled but signature is missing')
  }

  const orderInfo = (orderRequest.quote as Quote & { orderInfo: DutchOrderInfo | DutchOrderInfoV2 | DutchOrderInfoV3 | PriorityOrderInfo }).orderInfo

  if (!orderInfo.swapper) {
    throw new Error('Invalid orderInfo: missing swapper address')
  }

  if (!orderInfo.deadline) {
    throw new Error('Invalid orderInfo: missing deadline')
  }
}

/**
 * Create order from quote and signature
 *
 * @param request - OrderRequest containing quote and signature
 * @returns OrderResponse with order ID and status
 */
export async function createOrderService(request: OrderRequest): Promise<OrderResponse> {
  const config = loadOrderServiceConfig()
  const requestId = generateRequestId('req')

  try {
    // Validate order request structure
    validateOrderRequestStructure(request, config)

    // Determine routing type
    const routingType = request.routing || getRoutingTypeFromQuote(request.quote, config)

    // Extract quote ID if available
    const quoteId = 'quoteId' in request.quote ? request.quote.quoteId : undefined

    // Validate signature
    const signatureValid = await validateOrderSignature(request, routingType, config)
    if (!signatureValid) {
      getLogger().warn('orderService', 'createOrderService', 'Invalid order signature', {
        requestId,
        routingType,
        swapper: 'orderInfo' in request.quote ? request.quote.orderInfo.swapper : 'unknown',
      })
      throw new Error('Invalid order signature')
    }

    // Validate order expiration
    const expirationCheck = validateOrderExpiration(request.quote, routingType, config)
    if (!expirationCheck.valid) {
      getLogger().warn('orderService', 'createOrderService', 'Order validation failed', {
        requestId,
        routingType,
        status: expirationCheck.status,
        deadline: expirationCheck.deadline,
      })
      return {
        requestId,
        orderId: generateOrderId(requestId, quoteId),
        orderStatus: expirationCheck.status as OrderResponse['orderStatus'],
      }
    }

    // Generate order ID
    const orderId = generateOrderId(requestId, quoteId)

    // Store order if enabled
    if (config.enableOrderStorage) {
      storeOrder(orderId, requestId, request, routingType, expirationCheck.deadline, expirationCheck.status, config)
    }

    getLogger().info('orderService', 'createOrderService', 'Order created successfully', {
      requestId,
      orderId,
      quoteId: quoteId || 'N/A',
      routingType,
      orderStatus: expirationCheck.status,
      deadline: expirationCheck.deadline,
      swapper: 'orderInfo' in request.quote ? request.quote.orderInfo.swapper : 'unknown',
      chainId: 'orderInfo' in request.quote ? request.quote.orderInfo.chainId : 'unknown',
    })

    return {
      requestId,
      orderId,
      orderStatus: expirationCheck.status as OrderResponse['orderStatus'],
    }
  } catch (error) {
    const errorMessage = getErrorMessage(error)
    getLogger().error('orderService', 'createOrderService', 'Failed to create order', {
      requestId,
      error: errorMessage,
      routingType: request.routing || 'unknown',
    })
    throw error
  }
}

/**
 * Get stored order by order ID
 * @param orderId - Order ID to retrieve
 * @returns Stored order or undefined if not found
 */
export function getStoredOrder(orderId: string): StoredOrder | undefined {
  return orderStorage.get(orderId)
}

/**
 * Get all stored orders (for debugging/testing)
 * @returns Array of all stored orders
 */
export function getAllStoredOrders(): StoredOrder[] {
  return Array.from(orderStorage.values())
}

/**
 * Clear all stored orders (for testing)
 */
export function clearOrderStorage(): void {
  orderStorage.clear()
  getLogger().info('orderService', 'clearOrderStorage', 'All orders cleared from storage')
}

/**
 * Convert StoredOrder to UniswapXOrder format
 */
function convertStoredOrderToUniswapXOrder(storedOrder: StoredOrder): UniswapXOrder {
  const { orderRequest, routingType, status } = storedOrder
  const quote = orderRequest.quote

  // Extract order info based on routing type
  type OrderInfo = DutchOrderInfo | DutchOrderInfoV2 | DutchOrderInfoV3 | PriorityOrderInfo
  let orderInfo: OrderInfo | null = null
  let encodedOrder: string = ''
  let orderHash: string = ''
  /** When DUTCH_V2 encodedOrder is parseable as CosignedV2DutchOrder, use for resolveAt and cosignerData */
  let parsedCosignedV2: InstanceType<typeof CosignedV2DutchOrder> | null = null

  if ('orderInfo' in quote) {
    orderInfo = (quote as DutchQuote | DutchQuoteV2 | DutchQuoteV3 | PriorityQuote).orderInfo
    encodedOrder = 'encodedOrder' in quote ? quote.encodedOrder || '' : ''

    // DUTCH_V2: try SDK CosignedV2DutchOrder.parse for orderHash + later resolveAt/cosignerData
    if (routingType === Routing.DUTCH_V2 && encodedOrder && encodedOrder.length >= 10) {
      try {
        const chainIdNum = (orderInfo as { chainId?: number }).chainId ?? 1
        parsedCosignedV2 = CosignedV2DutchOrder.parse(encodedOrder, chainIdNum)
      } catch {
        parsedCosignedV2 = null
      }
    }

    // Generate order hash if not available
    if ('orderHash' in quote && quote.orderHash && typeof quote.orderHash === 'string') {
      orderHash = quote.orderHash
    } else {
      try {
        const chainIdNum = (orderInfo as { chainId?: number }).chainId ?? 1
        if (parsedCosignedV2) {
          orderHash = parsedCosignedV2.hash()
        } else if (routingType === Routing.DUTCH_V3 && 'input' in orderInfo) {
          const inputToken = orderInfo.input?.token || ''
          const orderInfoJSON = buildV3OrderInfoJSON(quote as DutchQuoteV3)
          orderHash = getV3OrderHashFromOrderInfo(orderInfoJSON, chainIdNum, inputToken)
        } else if (routingType === Routing.PRIORITY) {
          const orderInfoJSON = buildPriorityOrderInfoJSON(quote as PriorityQuote)
          orderHash = getPriorityOrderHashFromOrderInfo(orderInfoJSON, chainIdNum)
        } else {
          orderHash = encodedOrder ? keccak256(encodedOrder) : keccak256(JSON.stringify(orderInfo))
        }
      } catch (error) {
        getLogger().warn('orderService', 'convertStoredOrderToUniswapXOrder', 'Failed to generate order hash', {
          error: getErrorMessage(error),
        })
        orderHash = keccak256(JSON.stringify(orderInfo))
      }
    }
  }

  // Map BackendOrderStatus to Trading API OrderStatus enum
  const orderStatusMap: Record<BackendOrderStatus, TradingApiOrderStatus> = {
    [BackendOrderStatus.OPEN]: TradingApiOrderStatus.OPEN,
    [BackendOrderStatus.EXPIRED]: TradingApiOrderStatus.EXPIRED,
    [BackendOrderStatus.ERROR]: TradingApiOrderStatus.ERROR,
    [BackendOrderStatus.CANCELLED]: TradingApiOrderStatus.CANCELLED,
    [BackendOrderStatus.FILLED]: TradingApiOrderStatus.FILLED,
    [BackendOrderStatus.UNVERIFIED]: TradingApiOrderStatus.UNVERIFIED,
    [BackendOrderStatus.INSUFFICIENT_FUNDS]: TradingApiOrderStatus.INSUFFICIENT_FUNDS,
    [BackendOrderStatus.PENDING_CANCELLATION]: TradingApiOrderStatus.PENDING_CANCELLATION,
  }

  // Extract input and outputs
  let input: OrderInput | undefined
  let outputs: OrderOutput[] | undefined
  let cosignerData: CosignerData | undefined

  if (parsedCosignedV2) {
    // DUTCH_V2 full cosigned order: use SDK resolveAt(timestamp) for current amounts
    const timestamp = Math.floor(Date.now() / 1000)
    const resolved = parsedCosignedV2.resolveAt(timestamp)
    input = {
      token: resolved.input.token,
      startAmount: resolved.input.amount.toString(),
      endAmount: resolved.input.amount.toString(),
    }
    outputs = resolved.outputs.map((o: { token: string; amount: { toString: () => string } }, i: number) => ({
      token: o.token,
      startAmount: o.amount.toString(),
      endAmount: o.amount.toString(),
      recipient: parsedCosignedV2!.info.outputs[i]?.recipient ?? '',
      isFeeOutput: false,
    }))
    const cd = parsedCosignedV2.info.cosignerData
    cosignerData = {
      decayStartTime: cd.decayStartTime,
      decayEndTime: cd.decayEndTime,
      exclusiveFiller: cd.exclusiveFiller,
      inputOverride: cd.inputOverride.toString(),
      outputOverrides: cd.outputOverrides.map((x: { toString: () => string }) => x.toString()),
    }
  } else if (orderInfo) {
    // Extract input based on order info type
    if ('input' in orderInfo && orderInfo.input) {
      const inputData = orderInfo.input

      // Handle different input types
      if ('token' in inputData) {
        // Check for PriorityInput first (has amount and mpsPerPriorityFeeWei)
        if ('amount' in inputData && 'mpsPerPriorityFeeWei' in inputData) {
          // PriorityInput
          const priorityInput = inputData as PriorityInput
          input = {
            token: priorityInput.token,
            startAmount: priorityInput.amount,
            endAmount: priorityInput.amount, // Priority orders don't have endAmount, use same as startAmount
          }
        } else if ('maxAmount' in inputData && 'adjustmentPerGweiBaseFee' in inputData) {
          // DutchInputV3
          const dutchInputV3 = inputData as DutchInputV3
          input = {
            token: dutchInputV3.token,
            startAmount: dutchInputV3.startAmount,
            endAmount: dutchInputV3.maxAmount,
          }
        } else if ('startAmount' in inputData && 'endAmount' in inputData) {
          // DutchInput
          const dutchInput = inputData as DutchInput
          if (dutchInput.token) {
            input = {
              token: dutchInput.token,
              startAmount: dutchInput.startAmount,
              endAmount: dutchInput.endAmount,
            }
          }
        }
      }
    }

    // Extract outputs based on order info type
    if ('outputs' in orderInfo && Array.isArray(orderInfo.outputs)) {
      outputs = orderInfo.outputs.map((output): OrderOutput => {
        // Handle different output types
        if ('amount' in output) {
          // PriorityOutput
          const priorityOutput = output as PriorityOutput
          return {
            token: priorityOutput.token,
            startAmount: priorityOutput.amount,
            endAmount: priorityOutput.amount, // Priority orders don't have endAmount
            recipient: priorityOutput.recipient,
            isFeeOutput: false,
          }
        } else if ('minAmount' in output) {
          // DutchOutputV3
          const dutchOutputV3 = output as DutchOutputV3
          return {
            token: dutchOutputV3.token,
            startAmount: dutchOutputV3.startAmount,
            endAmount: dutchOutputV3.minAmount,
            recipient: dutchOutputV3.recipient,
            isFeeOutput: false,
          }
        } else {
          // DutchOutput
          const dutchOutput = output as DutchOutput
          return {
            token: dutchOutput.token,
            startAmount: dutchOutput.startAmount,
            endAmount: dutchOutput.endAmount,
            recipient: dutchOutput.recipient,
            isFeeOutput: false,
          }
        }
      })
    }
  }

  // cosignerData set above when parsedCosignedV2; otherwise left undefined

  // Map BackendOrderStatus to Trading API OrderStatus enum
  const orderStatusEnum = orderStatusMap[status]

  return {
    type: getOrderTypeFromRouting(routingType),
    encodedOrder: encodedOrder,
    signature: orderRequest.signature,
    nonce: (orderInfo?.nonce || '0'),
    orderStatus: orderStatusEnum as UniswapXOrder['orderStatus'],
    orderId: storedOrder.orderId,
    chainId: (orderInfo?.chainId || 1) as number,
    quoteId: 'quoteId' in quote ? quote.quoteId : undefined,
    swapper: orderInfo?.swapper,
    txHash: undefined, // Not available for unfilled orders
    input,
    outputs,
    cosignature: undefined, // Not stored currently
    cosignerData,
    settledAmounts: undefined, // Not available for unfilled orders
  }
}

/**
 * Get orders service
 * Retrieves orders based on query parameters
 * Uses config for pagination limits and storage settings
 */
export function getOrdersService(params: {
  orderId?: string
  orderIds?: string
  orderStatus?: string
  orderType?: string
  swapper?: string
  filler?: string
  limit?: number
  cursor?: string
  sortKey?: string
  sort?: string
}): GetOrdersResponse {
  const config = loadOrderServiceConfig()
  const requestId = generateRequestId('req')
  let orders: UniswapXOrder[] = []

  try {
    // Validate limit parameter
    if (params.limit !== undefined) {
      if (params.limit < 1 || params.limit > 1000) {
        throw new Error('Limit must be between 1 and 1000')
      }
    }

    // Get all stored orders
    const allStoredOrders = getAllStoredOrders()

    // Filter by orderId(s)
    if (params.orderId) {
      const storedOrder = getStoredOrder(params.orderId)
      if (storedOrder) {
        orders = [convertStoredOrderToUniswapXOrder(storedOrder)]
      }
    } else if (params.orderIds) {
      const orderIdList = params.orderIds.split(',').map((id) => id.trim()).filter((id) => id.length > 0)
      if (orderIdList.length === 0) {
        throw new Error('orderIds parameter contains no valid order IDs')
      }
      orders = orderIdList
        .map((id) => getStoredOrder(id))
        .filter((order): order is StoredOrder => order !== undefined)
        .map((order) => convertStoredOrderToUniswapXOrder(order))
    } else {
      // Filter by other parameters
      orders = allStoredOrders
        .filter((storedOrder) => {
          // Filter by orderStatus
          if (params.orderStatus) {
            const expectedStatus = ORDER_STATUS_MAP[params.orderStatus.toLowerCase()]
            if (expectedStatus && storedOrder.status !== expectedStatus) {
              return false
            }
          }

          // Filter by swapper
          if (params.swapper) {
            const quote = storedOrder.orderRequest.quote
            if ('orderInfo' in quote) {
              const orderInfo = (quote as DutchQuote | DutchQuoteV2 | DutchQuoteV3 | PriorityQuote).orderInfo
              if (orderInfo.swapper?.toLowerCase() !== params.swapper.toLowerCase()) {
                return false
              }
            } else {
              return false
            }
          }

          // Filter by filler (exclusiveFiller)
          if (params.filler) {
            const quote = storedOrder.orderRequest.quote
            if ('orderInfo' in quote) {
              const orderInfo = quote.orderInfo as DutchOrderInfo | DutchOrderInfoV2 | DutchOrderInfoV3 | PriorityOrderInfo
              let exclusiveFiller: string | undefined
              if ('exclusiveFiller' in orderInfo && orderInfo.exclusiveFiller) {
                exclusiveFiller = orderInfo.exclusiveFiller
              }
              // For V3/PRIORITY, exclusiveFiller may be encoded in additionalValidationData; decode via SDK
              if (!exclusiveFiller && 'additionalValidationData' in orderInfo && orderInfo.additionalValidationData) {
                const validation = parseExclusiveFillerData(orderInfo.additionalValidationData)
                if (validation.type === ValidationType.ExclusiveFiller && validation.data) {
                  exclusiveFiller = validation.data.filler
                }
              }
              if (!exclusiveFiller) {
                return false
              }
              if (exclusiveFiller.toLowerCase() !== params.filler.toLowerCase()) {
                return false
              }
            } else {
              return false
            }
          }

          // Filter by orderType
          if (params.orderType) {
            const expectedOrderType = getOrderTypeFromRouting(storedOrder.routingType)
            const requestedTypes = params.orderType.split(',').map((t) => t.trim())

            if (!matchesOrderType(expectedOrderType, requestedTypes)) {
              return false
            }
          }

          return true
        })
        .map((order) => convertStoredOrderToUniswapXOrder(order))
    }

    // Create a map for faster lookup (O(1) instead of O(n))
    // Used for both sorting and cursor generation
    const storedOrderMap = new Map(allStoredOrders.map((o) => [o.orderId, o]))

    // Sort orders
    if (params.sortKey && params.sort) {
      const sortOrder = params.sort.toLowerCase() === 'desc' ? -1 : 1

      orders.sort((a, b) => {
        let aValue: number = 0
        let bValue: number = 0

        switch (params.sortKey) {
          case 'createdAt': {
            const aStored = storedOrderMap.get(a.orderId)
            const bStored = storedOrderMap.get(b.orderId)
            aValue = aStored?.createdAt || 0
            bValue = bStored?.createdAt || 0
            break
          }
          case 'deadline': {
            // Extract deadline from orderInfo
            const aStored = storedOrderMap.get(a.orderId)
            const bStored = storedOrderMap.get(b.orderId)
            const aQuote = aStored?.orderRequest.quote
            const bQuote = bStored?.orderRequest.quote

            if (aQuote && 'orderInfo' in aQuote) {
              const aOrderInfo = aQuote.orderInfo as DutchOrderInfo | DutchOrderInfoV2 | DutchOrderInfoV3 | PriorityOrderInfo
              aValue = aOrderInfo.deadline || 0
            }
            if (bQuote && 'orderInfo' in bQuote) {
              const bOrderInfo = bQuote.orderInfo as DutchOrderInfo | DutchOrderInfoV2 | DutchOrderInfoV3 | PriorityOrderInfo
              bValue = bOrderInfo.deadline || 0
            }
            break
          }
          default:
            return 0
        }

        if (aValue < bValue) return -1 * sortOrder
        if (aValue > bValue) return 1 * sortOrder
        return 0
      })
    }

    // Apply cursor pagination
    // Use config to determine max limit if not specified
    const defaultLimit = Math.min(50, config.orderStorageTTL > 0 ? 100 : 50) // Reasonable default
    const limit = params.limit && params.limit > 0 ? Math.min(params.limit, 1000) : defaultLimit // Max 1000 items per page
    let startIndex = 0
    let nextCursor: string | undefined = undefined

    if (params.cursor) {
      const cursorStr = Buffer.from(params.cursor, 'base64').toString('utf-8')
      const cursorData = parseSafe(cursorStr)
      if (
        cursorData !== null &&
        typeof cursorData === 'object' &&
        !Array.isArray(cursorData) &&
        typeof (cursorData as { index?: number }).index === 'number' &&
        (cursorData as { index: number }).index >= 0
      ) {
        startIndex = (cursorData as { index: number }).index
      } else {
        getLogger().warn('orderService', 'getOrdersService', 'Invalid cursor format, starting from beginning', {
          cursor: params.cursor,
        })
        startIndex = 0
      }
    }

    // Apply pagination
    const endIndex = startIndex + limit
    const paginatedOrders = orders.slice(startIndex, endIndex)
    const hasNextPage = endIndex < orders.length

    // Generate next cursor if there are more results
    if (hasNextPage && paginatedOrders.length > 0) {
      try {
        // Create cursor with current end index and optional sort value
        const cursorData: { index: number; sortValue?: number } = { index: endIndex }

        // Include sort value in cursor if sorting by a specific field
        if (params.sortKey && paginatedOrders.length > 0) {
          const lastOrder = paginatedOrders[paginatedOrders.length - 1]
          const lastStoredOrder = storedOrderMap.get(lastOrder.orderId)

          if (params.sortKey === 'createdAt' && lastStoredOrder) {
            cursorData.sortValue = lastStoredOrder.createdAt
          } else if (params.sortKey === 'deadline' && lastStoredOrder) {
            const lastQuote = lastStoredOrder.orderRequest.quote
            if ('orderInfo' in lastQuote) {
              const lastOrderInfo = lastQuote.orderInfo as DutchOrderInfo | DutchOrderInfoV2 | DutchOrderInfoV3 | PriorityOrderInfo
              cursorData.sortValue = lastOrderInfo.deadline || 0
            }
          }
        }

        nextCursor = Buffer.from(JSON.stringify(cursorData)).toString('base64')
      } catch (error) {
        getLogger().warn('orderService', 'getOrdersService', 'Failed to generate cursor', {
          error: getErrorMessage(error),
        })
      }
    }

    getLogger().debug('orderService', 'getOrdersService', 'Retrieved orders', {
      requestId,
      totalCount: orders.length,
      returnedCount: paginatedOrders.length,
      startIndex,
      endIndex,
      hasNextPage,
      filters: {
        orderId: params.orderId,
        orderIds: params.orderIds,
        orderStatus: params.orderStatus,
        orderType: params.orderType,
        swapper: params.swapper,
        filler: params.filler,
        limit,
        cursor: params.cursor,
        sortKey: params.sortKey,
        sort: params.sort,
      },
    })

    return {
      requestId,
      orders: paginatedOrders,
      cursor: nextCursor,
    }
  } catch (error) {
    getLogger().error('orderService', 'getOrdersService', 'Failed to get orders', {
      requestId,
      error: getErrorMessage(error),
    })
    // Return empty result on error
    return {
      requestId,
      orders: [],
    }
  }
}

