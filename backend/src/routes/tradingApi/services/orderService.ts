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
  CosignedV3DutchOrder,
  CosignedPriorityOrder,
  UnsignedV2DutchOrder,
  UnsignedV3DutchOrder,
  UnsignedPriorityOrder,
  DutchOrder,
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

/** OpenAPI SettledAmount shape (tokenIn/amountIn/tokenOut/amountOut). */
export type OrderSettledAmount = NonNullable<UniswapXOrder['settledAmounts']>[number]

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
  /** Set when a filler settles the order on-chain (local Anvil or indexed fill). */
  txHash?: string
  filler?: string
  settledAmounts?: OrderSettledAmount[]
  /** Persisted cosignature when RFQ hard-quote cosigns DUTCH_V2. */
  cosignature?: string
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
  const chainId = Number(dutchV2OrderInfo.chainId)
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
): Promise<DutchLimitEIP712Message | DutchV2EIP712Message> {
  if (routingType === Routing.DUTCH_LIMIT && 'orderInfo' in quote) {
    return buildDutchLimitMessage(quote as DutchQuote)
  } else if (routingType === Routing.DUTCH_V2 && 'orderInfo' in quote) {
    return await buildDutchV2Message(quote as DutchQuoteV2)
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
 * Normalize ethers BigNumber / JSON `{type,hex}` values for viem `verifyTypedData`.
 */
function normalizeEip712ValueForViem(value: unknown): unknown {
  if (value == null) {
    return value
  }
  if (BigNumber.isBigNumber(value)) {
    return BigInt(value.toString())
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    (value as { type?: string; hex?: string }).type === 'BigNumber' &&
    typeof (value as { hex?: string }).hex === 'string'
  ) {
    return BigInt((value as { hex: string }).hex)
  }
  if (Array.isArray(value)) {
    return value.map(normalizeEip712ValueForViem)
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      out[key] = normalizeEip712ValueForViem(nested)
    }
    return out
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return BigInt(Math.trunc(value))
  }
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    return BigInt(value)
  }
  return value
}

/**
 * Production web signs Permit2 `PermitWitnessTransferFrom` for DUTCH_V2 (not bare `V2DutchOrder`).
 */
async function verifyDutchV2Permit2Signature(
  orderRequest: OrderRequest,
  swapper: string,
  chainId: number,
  signature: string,
): Promise<boolean> {
  const quote = orderRequest.quote as DutchQuoteV2
  const encodedOrder =
    typeof quote.encodedOrder === 'string' && quote.encodedOrder.length >= 10
      ? quote.encodedOrder
      : ''
  if (!encodedOrder) {
    getLogger().warn('orderService', 'verifyDutchV2Permit2Signature', 'Missing encodedOrder', {
      swapper,
      chainId,
    })
    return false
  }

  const unsigned = UnsignedV2DutchOrder.parse(encodedOrder, chainId)
  const permit = unsigned.permitData()
  const types = { ...permit.types } as Record<string, Array<{ name: string; type: string }>>
  delete (types as { EIP712Domain?: unknown }).EIP712Domain

  const message = normalizeEip712ValueForViem(permit.values) as Record<string, unknown>
  return await verifyTypedData({
    address: swapper as Address,
    domain: {
      name: permit.domain.name ?? 'Permit2',
      chainId: Number(permit.domain.chainId ?? chainId),
      verifyingContract: (permit.domain.verifyingContract ??
        '0x000000000022D473030F116dDEE9F6B43aC78BA3') as Address,
      ...(permit.domain.version ? { version: String(permit.domain.version) } : {}),
    },
    types,
    primaryType: 'PermitWitnessTransferFrom',
    message,
    signature: signature as `0x${string}`,
  })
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

    // For DUTCH_LIMIT use ExclusiveDutchOrder EIP-712; DUTCH_V2 uses Permit2 witness transfer.
    if (routingType === Routing.DUTCH_LIMIT) {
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
          message: Object.fromEntries(Object.entries(message)),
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

    if (routingType === Routing.DUTCH_V2) {
      try {
        const isValid = await verifyDutchV2Permit2Signature(
          orderRequest,
          swapper,
          chainId,
          signature,
        )
        if (!isValid) {
          getLogger().warn('orderService', 'validateOrderSignature', 'DUTCH_V2 Permit2 signature verification failed', {
            routingType,
            swapper,
            chainId,
          })
          return false
        }
        getLogger().debug('orderService', 'validateOrderSignature', 'DUTCH_V2 Permit2 signature verification passed', {
          routingType,
          swapper,
          chainId,
        })
        return true
      } catch (error) {
        getLogger().error('orderService', 'validateOrderSignature', 'DUTCH_V2 Permit2 signature verification error', {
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
            const chainAddressesV3 = await getChainAddressesV3(chainId)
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
  _config?: ReturnType<typeof loadOrderServiceConfig>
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

function isLikelyOrderHash(id: string): boolean {
  return /^0x[0-9a-fA-F]{64}$/.test(id)
}

/**
 * Resolve the production tracking id for an UniswapX order.
 * Prefer cryptographic orderHash / hash-shaped orderId (web polls orderHashes=).
 */
function resolveOrderTrackingId(
  quote: OrderRequest['quote'],
  requestId: string,
): string {
  if (quote && typeof quote === 'object') {
    const orderHash =
      'orderHash' in quote && typeof quote.orderHash === 'string' ? quote.orderHash : undefined
    const orderId = 'orderId' in quote && typeof quote.orderId === 'string' ? quote.orderId : undefined
    if (orderHash && isLikelyOrderHash(orderHash)) {
      return orderHash
    }
    if (orderId && isLikelyOrderHash(orderId)) {
      return orderId
    }
    if (orderHash && orderHash.length > 0) {
      return orderHash
    }
    if (orderId && orderId.length > 0) {
      return orderId
    }
    if ('quoteId' in quote && typeof quote.quoteId === 'string' && quote.quoteId.length > 0) {
      getLogger().warn('orderService', 'resolveOrderTrackingId', 'Falling back to quoteId (no order hash)', {
        requestId,
        quoteId: quote.quoteId,
      })
      return quote.quoteId
    }
  }
  getLogger().warn('orderService', 'resolveOrderTrackingId', 'Synthesizing order id (no hash on quote)', {
    requestId,
  })
  return generateOrderId(requestId)
}

/**
 * Generate a synthetic order ID only when the quote has no tracking hash/id.
 */
function generateOrderId(requestId: string, quoteId?: string): string {
  const timestamp = getCurrentTimestamp()
  const random = Math.random().toString(36).substring(2, 9)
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
  config: ReturnType<typeof loadOrderServiceConfig>,
  extras?: { cosignature?: string },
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
    ...(extras?.cosignature ? { cosignature: extras.cosignature } : {}),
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
  Routing.LIMIT_ORDER,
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
  [Routing.LIMIT_ORDER]: OrderType.DUTCH_LIMIT, // OpenAPI OrderType has no Limit; gateway rewrites to 'Limit'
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
 * OpenAPI OrderTypeQuery aliases → response OrderType (Trading API).
 * Limit is OrderTypeQuery-only — matched via routing in matchesOrderTypeQuery, not here.
 */
const ORDER_TYPE_ALIASES: Record<string, OrderType> = {
  dutchlimit: OrderType.DUTCH_LIMIT,
  dutch_limit: OrderType.DUTCH_LIMIT,
  dutch_v2: OrderType.DUTCH_V2,
  dutchv2: OrderType.DUTCH_V2,
  dutch_v3: OrderType.DUTCH_V3,
  dutchv3: OrderType.DUTCH_V3,
  priority: OrderType.PRIORITY,
  dutch: OrderType.DUTCH,
} as const

/**
 * Check if stored order matches OpenAPI OrderTypeQuery filter(s).
 * - `Limit` → Routing.LIMIT_ORDER only (never DutchLimit / DUTCH_LIMIT)
 * - `Dutch` → V1 auctions (DUTCH_LIMIT / OrderType.Dutch|DutchLimit), exclude Limit
 * - `Dutch_V1_V2` → Dutch + Dutch_V2 (+ stored DutchLimit V1), exclude Limit
 */
function matchesOrderTypeQuery(
  routingType: Routing,
  orderType: OrderType,
  requestedTypes: string[],
): boolean {
  return requestedTypes.some((requestedType) => {
    const requestedLower = requestedType.toLowerCase().trim()

    if (
      requestedLower === 'limit' ||
      requestedLower === 'limit_order' ||
      requestedLower === 'limitorder'
    ) {
      return routingType === Routing.LIMIT_ORDER
    }

    if (requestedLower === 'dutch') {
      return (
        routingType !== Routing.LIMIT_ORDER &&
        (routingType === Routing.DUTCH_LIMIT ||
          orderType === OrderType.DUTCH ||
          orderType === OrderType.DUTCH_LIMIT)
      )
    }

    if (requestedLower === 'dutch_v1_v2' || requestedLower === 'dutchv1v2') {
      return (
        routingType !== Routing.LIMIT_ORDER &&
        (routingType === Routing.DUTCH_LIMIT ||
          routingType === Routing.DUTCH_V2 ||
          orderType === OrderType.DUTCH ||
          orderType === OrderType.DUTCH_LIMIT ||
          orderType === OrderType.DUTCH_V2)
      )
    }

    const orderTypeLower = orderType.toLowerCase()
    if (orderTypeLower === requestedLower || orderType === requestedType) {
      // LIMIT_ORDER is stored as OpenAPI DutchLimit — do not match V2/V3/Priority/DutchLimit filters
      return routingType !== Routing.LIMIT_ORDER
    }

    const aliasType = ORDER_TYPE_ALIASES[requestedLower]
    if (aliasType && aliasType === orderType) {
      return routingType !== Routing.LIMIT_ORDER
    }

    return false
  })
}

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
        orderId: resolveOrderTrackingId(request.quote, requestId),
        orderStatus: expirationCheck.status as OrderResponse['orderStatus'],
      }
    }

    // Prefer quote.orderId / orderHash so web `orderHashes=` polls and wallet `orderIds` match storage.
    const orderId = resolveOrderTrackingId(request.quote, requestId)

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
 * Store an order submitted via uniswapx-service gateway shape
 * (POST /api/order | /limit-order | /rfq) into the same in-memory map as Trading API.
 */
export function storeGatewaySubmittedOrder(params: {
  encodedOrder: string
  signature: string
  chainId: number
  routingType: Routing
  quoteId?: string
  requestId?: string
  cosignature?: string
}): { orderHash: string; requestId: string } {
  const config = loadOrderServiceConfig()
  const requestId = params.requestId || generateRequestId('req')
  let orderHash: string
  let deadline = Math.floor(Date.now() / 1000) + 3600
  let quote: OrderRequest['quote']

  if (params.routingType === Routing.DUTCH_V2) {
    try {
      const parsed = CosignedV2DutchOrder.parse(params.encodedOrder, params.chainId)
      orderHash = parsed.hash()
      const info = parsed.info
      deadline = info.deadline
      const orderInfo: DutchOrderInfoV2 = {
        chainId: params.chainId,
        reactor: info.reactor,
        swapper: info.swapper,
        nonce: info.nonce.toString(),
        deadline: info.deadline,
        additionalValidationContract: info.additionalValidationContract,
        additionalValidationData: info.additionalValidationData,
        cosigner: info.cosigner,
        input: {
          token: info.input.token,
          startAmount: info.input.startAmount.toString(),
          endAmount: info.input.endAmount.toString(),
        },
        outputs: info.outputs.map((o) => ({
          token: o.token,
          startAmount: o.startAmount.toString(),
          endAmount: o.endAmount.toString(),
          recipient: o.recipient,
        })),
      }
      quote = {
        encodedOrder: params.encodedOrder,
        orderId: orderHash,
        orderInfo,
        quoteId: params.quoteId,
      } as DutchQuoteV2
    } catch {
      orderHash = keccak256(params.encodedOrder)
      quote = {
        encodedOrder: params.encodedOrder,
        orderId: orderHash,
        orderInfo: {
          chainId: params.chainId,
          reactor: '0x0000000000000000000000000000000000000000',
          swapper: '0x0000000000000000000000000000000000000000',
          nonce: '0',
          deadline,
          additionalValidationContract: '0x0000000000000000000000000000000000000000',
          additionalValidationData: '0x',
          cosigner: '0x0000000000000000000000000000000000000000',
          input: { token: '0x0000000000000000000000000000000000000000', startAmount: '0', endAmount: '0' },
          outputs: [],
        },
        quoteId: params.quoteId,
      } as DutchQuoteV2
    }
  } else if (params.routingType === Routing.DUTCH_V3) {
    try {
      let orderHashResolved: string
      let deadlineResolved: number
      try {
        const cosigned = CosignedV3DutchOrder.parse(params.encodedOrder, params.chainId)
        orderHashResolved = cosigned.hash()
        deadlineResolved = cosigned.info.deadline
      } catch {
        const unsigned = UnsignedV3DutchOrder.parse(params.encodedOrder, params.chainId)
        orderHashResolved = unsigned.hash()
        deadlineResolved = unsigned.info.deadline
      }
      orderHash = orderHashResolved
      deadline = deadlineResolved
      quote = {
        encodedOrder: params.encodedOrder,
        orderId: orderHash,
        orderInfo: {
          chainId: params.chainId,
          reactor: '0x0000000000000000000000000000000000000000',
          swapper: '0x0000000000000000000000000000000000000000',
          nonce: '0',
          deadline,
          additionalValidationContract: '0x0000000000000000000000000000000000000000',
          additionalValidationData: '0x',
          cosigner: '0x0000000000000000000000000000000000000000',
          startingBaseFee: '0',
          input: {
            token: '0x0000000000000000000000000000000000000000',
            startAmount: '0',
            maxAmount: '0',
            adjustmentPerGweiBaseFee: '0',
            curve: { relativeBlocks: [], relativeAmounts: [] },
          },
          outputs: [],
        },
        quoteId: params.quoteId,
      } as DutchQuoteV3
    } catch {
      orderHash = keccak256(params.encodedOrder)
      quote = {
        encodedOrder: params.encodedOrder,
        orderId: orderHash,
        orderInfo: {
          chainId: params.chainId,
          reactor: '0x0000000000000000000000000000000000000000',
          swapper: '0x0000000000000000000000000000000000000000',
          nonce: '0',
          deadline,
          additionalValidationContract: '0x0000000000000000000000000000000000000000',
          additionalValidationData: '0x',
          cosigner: '0x0000000000000000000000000000000000000000',
          startingBaseFee: '0',
          input: {
            token: '0x0000000000000000000000000000000000000000',
            startAmount: '0',
            maxAmount: '0',
            adjustmentPerGweiBaseFee: '0',
            curve: { relativeBlocks: [], relativeAmounts: [] },
          },
          outputs: [],
        },
        quoteId: params.quoteId,
      } as DutchQuoteV3
    }
  } else if (params.routingType === Routing.PRIORITY) {
    try {
      let orderHashResolved: string
      let deadlineResolved: number
      try {
        const cosigned = CosignedPriorityOrder.parse(params.encodedOrder, params.chainId)
        orderHashResolved = cosigned.hash()
        deadlineResolved = cosigned.info.deadline
      } catch {
        const unsigned = UnsignedPriorityOrder.parse(params.encodedOrder, params.chainId)
        orderHashResolved = unsigned.hash()
        deadlineResolved = unsigned.info.deadline
      }
      orderHash = orderHashResolved
      deadline = deadlineResolved
      quote = {
        encodedOrder: params.encodedOrder,
        orderId: orderHash,
        orderInfo: {
          chainId: params.chainId,
          reactor: '0x0000000000000000000000000000000000000000',
          swapper: '0x0000000000000000000000000000000000000000',
          nonce: '0',
          deadline,
          additionalValidationContract: '0x0000000000000000000000000000000000000000',
          additionalValidationData: '0x',
          cosigner: '0x0000000000000000000000000000000000000000',
          auctionStartBlock: '0',
          baselinePriorityFeeWei: '0',
          input: {
            token: '0x0000000000000000000000000000000000000000',
            amount: '0',
            mpsPerPriorityFeeWei: '0',
          },
          outputs: [],
        },
        quoteId: params.quoteId,
      } as PriorityQuote
    } catch {
      orderHash = keccak256(params.encodedOrder)
      quote = {
        encodedOrder: params.encodedOrder,
        orderId: orderHash,
        orderInfo: {
          chainId: params.chainId,
          reactor: '0x0000000000000000000000000000000000000000',
          swapper: '0x0000000000000000000000000000000000000000',
          nonce: '0',
          deadline,
          additionalValidationContract: '0x0000000000000000000000000000000000000000',
          additionalValidationData: '0x',
          cosigner: '0x0000000000000000000000000000000000000000',
          auctionStartBlock: '0',
          baselinePriorityFeeWei: '0',
          input: {
            token: '0x0000000000000000000000000000000000000000',
            amount: '0',
            mpsPerPriorityFeeWei: '0',
          },
          outputs: [],
        },
        quoteId: params.quoteId,
      } as PriorityQuote
    }
  } else {
    // DUTCH_LIMIT (V1 Dutch) and LIMIT_ORDER — DutchOrder encoding (Limit = no amount decay)
    try {
      const parsed = DutchOrder.parse(params.encodedOrder, params.chainId)
      orderHash = parsed.hash()
      deadline = parsed.info.deadline
      const json = parsed.toJSON()
      const orderInfo: DutchOrderInfo = {
        chainId: params.chainId,
        reactor: json.reactor,
        swapper: json.swapper,
        nonce: json.nonce,
        deadline: json.deadline,
        additionalValidationContract: json.additionalValidationContract,
        additionalValidationData: json.additionalValidationData,
        decayStartTime: json.decayStartTime,
        decayEndTime: json.decayEndTime,
        exclusiveFiller: json.exclusiveFiller,
        exclusivityOverrideBps: json.exclusivityOverrideBps,
        input: json.input,
        outputs: json.outputs,
      }
      quote = {
        encodedOrder: params.encodedOrder,
        orderId: orderHash,
        orderInfo,
        quoteId: params.quoteId,
      } as DutchQuote
    } catch {
      orderHash = keccak256(params.encodedOrder)
      quote = {
        encodedOrder: params.encodedOrder,
        orderId: orderHash,
        orderInfo: {
          chainId: params.chainId,
          reactor: '0x0000000000000000000000000000000000000000',
          swapper: '0x0000000000000000000000000000000000000000',
          nonce: '0',
          deadline,
          exclusiveFiller: '0x0000000000000000000000000000000000000000',
          exclusivityOverrideBps: '0',
          input: { token: '0x0000000000000000000000000000000000000000', startAmount: '0', endAmount: '0' },
          outputs: [],
        },
        quoteId: params.quoteId,
      } as DutchQuote
    }
  }

  // Preserve cryptographic hash for resolveOrderTrackingId / gateway orderHashes polls.
  if (quote && typeof quote === 'object') {
    (quote as { orderHash?: string }).orderHash = orderHash
  }

  const orderRequest: OrderRequest = {
    signature: params.signature,
    quote,
    routing: params.routingType,
  }

  if (config.enableOrderStorage) {
    storeOrder(
      orderHash,
      requestId,
      orderRequest,
      params.routingType,
      deadline,
      BackendOrderStatus.OPEN,
      config,
      params.cosignature ? { cosignature: params.cosignature } : undefined,
    )
  }

  return { orderHash, requestId }
}

/**
 * Latest UniswapX order nonce observed for a swapper (gateway GET /nonce).
 * Client adds 1 for the next order (useUniswapXSwapCallback.getUpdatedNonce).
 */
export function getGatewayNonceForSwapper(address: string, chainId: number): string {
  const addr = address.toLowerCase()
  let maxNonce: bigint | null = null
  for (const stored of orderStorage.values()) {
    const quote = stored.orderRequest.quote
    if (!quote || typeof quote !== 'object' || !('orderInfo' in quote)) {
      continue
    }
    const info = quote.orderInfo as { swapper?: string; chainId?: number; nonce?: string | number }
    if (typeof info.swapper !== 'string' || info.swapper.toLowerCase() !== addr) {
      continue
    }
    if (info.chainId != null && Number(info.chainId) !== chainId) {
      continue
    }
    try {
      const n = BigInt(info.nonce ?? 0)
      if (maxNonce === null || n > maxNonce) {
        maxNonce = n
      }
    } catch {
      // ignore malformed nonce
    }
  }
  return maxNonce === null ? '0' : maxNonce.toString()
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
  let _orderHash: string = ''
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
      _orderHash = quote.orderHash
    } else {
      try {
        const chainIdNum = (orderInfo as { chainId?: number }).chainId ?? 1
        if (parsedCosignedV2) {
          _orderHash = parsedCosignedV2.hash()
        } else if (routingType === Routing.DUTCH_V3 && 'input' in orderInfo) {
          const inputToken = orderInfo.input?.token || ''
          const orderInfoJSON = buildV3OrderInfoJSON(quote as DutchQuoteV3)
          _orderHash = getV3OrderHashFromOrderInfo(orderInfoJSON, chainIdNum, inputToken)
        } else if (routingType === Routing.PRIORITY) {
          const orderInfoJSON = buildPriorityOrderInfoJSON(quote as PriorityQuote)
          _orderHash = getPriorityOrderHashFromOrderInfo(orderInfoJSON, chainIdNum)
        } else {
          _orderHash = encodedOrder ? keccak256(encodedOrder) : keccak256(JSON.stringify(orderInfo))
        }
      } catch (error) {
        getLogger().warn('orderService', 'convertStoredOrderToUniswapXOrder', 'Failed to generate order hash', {
          error: getErrorMessage(error),
        })
        _orderHash = keccak256(JSON.stringify(orderInfo))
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
    const resolved = parsedCosignedV2.resolve({ timestamp })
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
    encodedOrder,
    signature: orderRequest.signature,
    nonce: (orderInfo?.nonce || '0'),
    orderStatus: orderStatusEnum as UniswapXOrder['orderStatus'],
    orderId: storedOrder.orderId,
    chainId: (orderInfo?.chainId || 1) as number,
    quoteId: 'quoteId' in quote ? quote.quoteId : undefined,
    swapper: orderInfo?.swapper,
    txHash: storedOrder.txHash,
    input,
    outputs,
    cosignature: storedOrder.cosignature,
    cosignerData,
    settledAmounts: storedOrder.settledAmounts,
  }
}

/**
 * Mark a stored order as filled after on-chain settlement (local filler / indexer).
 * Returns false when the order id is unknown.
 */
export function markOrderFilled(
  orderId: string,
  params: {
    txHash: string
    filler?: string
    settledAmounts?: OrderSettledAmount[]
  },
): boolean {
  const stored = orderStorage.get(orderId)
  if (!stored) {
    getLogger().warn('orderService', 'markOrderFilled', 'Order not found', { orderId })
    return false
  }
  const txHash = typeof params.txHash === 'string' ? params.txHash.trim() : ''
  if (!txHash) {
    getLogger().warn('orderService', 'markOrderFilled', 'txHash required', { orderId })
    return false
  }
  stored.status = BackendOrderStatus.FILLED
  stored.txHash = txHash
  if (params.filler) {
    stored.filler = params.filler
  }
  if (params.settledAmounts && params.settledAmounts.length > 0) {
    stored.settledAmounts = params.settledAmounts
  }
  orderStorage.set(orderId, stored)
  getLogger().info('orderService', 'markOrderFilled', 'Order marked filled', {
    orderId,
    txHash,
    filler: params.filler,
  })
  return true
}

/**
 * Persist cosignature on an open order after local RFQ hard-quote cosign.
 */
export function attachOrderCosignature(orderId: string, cosignature: string): boolean {
  const stored = orderStorage.get(orderId)
  if (!stored || !cosignature) {
    return false
  }
  stored.cosignature = cosignature
  orderStorage.set(orderId, stored)
  return true
}

/**
 * After Trading API `POST /v1/order`, replace unsigned DUTCH_V2 `encodedOrder` with the
 * locally cosigned bytes so Anvil `reactor.execute` can settle the same stored row.
 */
export function attachLocalCosignedV2Order(
  orderId: string,
  params: { encodedCosignedOrder: string; cosignature: string; orderHash?: string },
): boolean {
  const stored = orderStorage.get(orderId)
  if (!stored || !params.encodedCosignedOrder || !params.cosignature) {
    return false
  }
  const quote = stored.orderRequest.quote
  if (quote && typeof quote === 'object' && 'encodedOrder' in quote) {
    (quote as { encodedOrder: string }).encodedOrder = params.encodedCosignedOrder
    if (params.orderHash && 'orderHash' in quote) {
      (quote as { orderHash?: string }).orderHash = params.orderHash
    }
  }
  stored.cosignature = params.cosignature
  orderStorage.set(orderId, stored)
  return true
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

          // Filter by orderType (OpenAPI OrderTypeQuery — Limit is routing-aware)
          if (params.orderType) {
            const expectedOrderType = getOrderTypeFromRouting(storedOrder.routingType)
            const requestedTypes = params.orderType.split(',').map((t) => t.trim())

            if (!matchesOrderTypeQuery(storedOrder.routingType, expectedOrderType, requestedTypes)) {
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

        if (aValue < bValue) {return -1 * sortOrder}
        if (aValue > bValue) {return 1 * sortOrder}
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

