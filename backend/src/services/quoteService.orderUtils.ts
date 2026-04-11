/**
 * Quote Service Order Utilities
 *
 * Order generation utilities for UniswapX orders
 * Handles nonce generation, order hashing, encoding, price curves, and quote generation
 *
 * ✅ 仅使用本地数据源，不使用 Subgraph
 * Uses only local data source, no Subgraph queries
 *
 * ✅ 原生/0x0000 实现：additionalValidationContract/exclusiveFiller 占位使用 NATIVE_ADDRESS_FOR_TRADING_API；
 *    wrap/unwrap 校验用 getWrappedNativeAddress(tokenInChainId) 与 NATIVE_TOKEN_ADDRESS（DEFAULT_NATIVE_ADDRESS）比对。
 */

import { BigNumber } from '@ethersproject/bignumber'
import { keccak256 } from '@ethersproject/keccak256'
import { AddressZero } from '@ethersproject/constants'
import { defaultAbiCoder, _TypedDataEncoder } from '@laotl5342/ethers-lib-utils'
import { getCurrentTimestamp } from './time-helpers/index.js'
import { safeToNumber } from './math-helpers/index.js'
import {
  getChainAddresses,
  getChainAddressesV2,
  getChainAddressesV3,
} from './quoteService.addresses.js'
import {
  calculateDutchAuctionAmounts,
  calculateMpsPerPriorityFeeWei,
  computeMidPriceFormatted,
  computeMidPriceFormattedInverted,
} from './quoteService.calculations.js'
import type {
  QuoteRequest,
  ClassicQuoteData,
  DutchOrderInfoJSON,
  DutchOrderQuoteData,
  UnsignedV2DutchOrderInfoJSON,
  DutchOrderV2QuoteData,
  UnsignedV3DutchOrderInfoJSON,
  DutchOrderV3QuoteData,
  UnsignedPriorityOrderInfoJSON,
  PriorityOrderQuoteData,
  BridgeQuoteData,
  WrapUnwrapQuoteData,
  LimitOrderQuoteData,
} from './quoteService.types.js'
import {
  isUniswapXConfig,
  isUniswapXv2Config,
  isUniswapXv3Config,
  isUniswapXPriorityOrdersConfig,
} from './quoteService.types.js'
import { getChainFromChainId, getStablecoinSymbolByChain } from '../constants/chainAddresses.js'
import { STABLECOIN_DECIMALS_BY_KEY } from '../constants/tokenKeys.js'
import { getLogger } from '../utils/logger.js'
import { generateRequestId } from './hash-helpers.js'
import {
  BRIDGE_EXCLUSIVITY_DEADLINE_MINUTES,
  BRIDGE_FILL_DEADLINE_MINUTES,
} from '../constants/transactions.js'
import { getWrappedNativeAddress, NATIVE_TOKEN_ADDRESS } from './quoteService.addresses.js'
import { generateTimestamp, getCurrentUnixTimestamp } from './time-helpers/index.js'
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../constants/chainAddresses.js'
import { validateQuoteRequest } from '../utils/validateTradingApiResponse.js'

/**
 * 生成随机 nonce（用于订单唯一性）
 * 返回 hex 字符串，避免 Number 超出安全整数后 .toString() 变成科学计数法导致 BigNumber 报错
 */
export function generateNonceNumber(): string {
  const randomBytes = Array.from({ length: 32 }, () => Math.floor(Math.random() * 256))
  return '0x' + randomBytes.map(b => b.toString(16).padStart(2, '0')).join('')
}

/**
 * 生成报价ID（quoteId），用于订单唯一性标识
 * 每个报价应该有独立的 quoteId，用于标识特定的报价实例
 * @param requestId - 请求ID，用于关联
 * @returns 报价ID
 */
export function generateQuoteId(requestId: string): string {
  // 基于 requestId 和时间戳生成唯一的 quoteId，确保订单唯一性，避免碰撞
  const timestamp = generateTimestamp('unix')
  const nonce = generateNonceNumber()
  return `quote_${requestId}_${timestamp}_${nonce}`// 格式: quote_{requestId}_{timestamp}_{nonce}
}

/**
 * 使用 Trading API 统一校验 QuoteRequest（与 validateTradingApiResponse.ts 的 QuoteRequestSchema 一致）。
 * 校验 tokenIn/tokenOut/amount/type/chainIds 等格式与范围，无效时抛错。
 */
function validateQuoteRequestParams(request: QuoteRequest): void {
  validateQuoteRequest(request as unknown)
}

/**
 * DUTCH_ORDER EIP-712 类型定义（与 uniswapx-sdk 保持一致）
 */
const DUTCH_ORDER_TYPES = {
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

/**
 * 生成订单哈希（DUTCH_V1）
 * 使用 uniswapx-sdk 的 EIP-712 结构化数据哈希方法
 */
export function generateOrderHash(orderInfo: DutchOrderInfoJSON): string {
  const witnessInfo = {
    info: {
      reactor: orderInfo.reactor,
      swapper: orderInfo.swapper,
      nonce: BigNumber.from(orderInfo.nonce),
      deadline: orderInfo.deadline,
      additionalValidationContract: orderInfo.additionalValidationContract,
      additionalValidationData: orderInfo.additionalValidationData,
    },
    decayStartTime: orderInfo.decayStartTime,
    decayEndTime: orderInfo.decayEndTime,
    exclusiveFiller: orderInfo.exclusiveFiller,
    exclusivityOverrideBps: BigNumber.from(orderInfo.exclusivityOverrideBps),
    inputToken: orderInfo.input.token,
    inputStartAmount: BigNumber.from(orderInfo.input.startAmount),
    inputEndAmount: BigNumber.from(orderInfo.input.endAmount),
    outputs: orderInfo.outputs.map((output) => ({
      token: output.token,
      startAmount: BigNumber.from(output.startAmount),
      endAmount: BigNumber.from(output.endAmount),
      recipient: output.recipient,
    })),
  }

  return _TypedDataEncoder.from(DUTCH_ORDER_TYPES).hash(witnessInfo)
}

/**
 * DUTCH_ORDER ABI 定义（与 uniswapx-sdk 保持一致）
 */
const DUTCH_ORDER_ABI = [
  'tuple(' +
    [
      'tuple(address,address,uint256,uint256,address,bytes)',
      'uint256',
      'uint256',
      'address',
      'uint256',
      'tuple(address,uint256,uint256)',
      'tuple(address,uint256,uint256,address)[]',
    ].join(',') +
    ')',
]

/**
 * 生成编码的订单（DUTCH_V1）
 * 使用 uniswapx-sdk 的 ABI 编码方法
 */
export function generateEncodedOrder(orderInfo: DutchOrderInfoJSON): string {
  return defaultAbiCoder.encode(DUTCH_ORDER_ABI, [
    [
      [
        orderInfo.reactor,
        orderInfo.swapper,
        BigNumber.from(orderInfo.nonce),
        orderInfo.deadline,
        orderInfo.additionalValidationContract,
        orderInfo.additionalValidationData,
      ],
      orderInfo.decayStartTime,
      orderInfo.decayEndTime,
      orderInfo.exclusiveFiller,
      BigNumber.from(orderInfo.exclusivityOverrideBps),
      [
        orderInfo.input.token,
        BigNumber.from(orderInfo.input.startAmount),
        BigNumber.from(orderInfo.input.endAmount),
      ],
      orderInfo.outputs.map((output) => [
        output.token,
        BigNumber.from(output.startAmount),
        BigNumber.from(output.endAmount),
        output.recipient,
      ]),
    ],
  ])
}

/**
 * V2_DUTCH_ORDER EIP-712 类型定义（与 uniswapx-sdk 保持一致）
 */
const V2_DUTCH_ORDER_TYPES = {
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

/**
 * 生成订单哈希（V2版本）
 * 使用 uniswapx-sdk 的 EIP-712 结构化数据哈希方法
 */
export function generateOrderHashV2(orderInfo: UnsignedV2DutchOrderInfoJSON): string {
  const witnessInfo = {
    info: {
      reactor: orderInfo.reactor,
      swapper: orderInfo.swapper,
      nonce: BigNumber.from(orderInfo.nonce),
      deadline: orderInfo.deadline,
      additionalValidationContract: orderInfo.additionalValidationContract,
      additionalValidationData: orderInfo.additionalValidationData,
    },
    cosigner: orderInfo.cosigner,
    baseInputToken: orderInfo.input.token,
    baseInputStartAmount: BigNumber.from(orderInfo.input.startAmount),
    baseInputEndAmount: BigNumber.from(orderInfo.input.endAmount),
    baseOutputs: orderInfo.outputs.map((output) => ({
      token: output.token,
      startAmount: BigNumber.from(output.startAmount),
      endAmount: BigNumber.from(output.endAmount),
      recipient: output.recipient,
    })),
  }

  return _TypedDataEncoder.from(V2_DUTCH_ORDER_TYPES).hash(witnessInfo)
}

/**
 * V2_DUTCH_ORDER ABI 定义（与 uniswapx-sdk 保持一致）
 */
const V2_DUTCH_ORDER_ABI = [
  'tuple(' +
    [
      'tuple(address,address,uint256,uint256,address,bytes)', // OrderInfo
      'address', // cosigner
      'tuple(address,uint256,uint256)', // input
      'tuple(address,uint256,uint256,address)[]', // outputs
      'tuple(uint256,uint256,address,uint256,uint256,uint256[])', // cosignerData
      'bytes', // cosignature
    ].join(',') +
    ')',
]

/**
 * 生成编码的订单（V2版本）
 * 使用 uniswapx-sdk 的 ABI 编码方法
 */
export function generateEncodedOrderV2(orderInfo: UnsignedV2DutchOrderInfoJSON): string {
  return defaultAbiCoder.encode(V2_DUTCH_ORDER_ABI, [
    [
      [
        orderInfo.reactor,
        orderInfo.swapper,
        BigNumber.from(orderInfo.nonce),
        orderInfo.deadline,
        orderInfo.additionalValidationContract,
        orderInfo.additionalValidationData,
      ],
      orderInfo.cosigner,
      [
        orderInfo.input.token,
        BigNumber.from(orderInfo.input.startAmount),
        BigNumber.from(orderInfo.input.endAmount),
      ],
      orderInfo.outputs.map((output) => [
        output.token,
        BigNumber.from(output.startAmount),
        BigNumber.from(output.endAmount),
        output.recipient,
      ]),
      // 使用空默认值（未签名订单）
      [0, 0, AddressZero, 0, 0, [0]],
      '0x',
    ],
  ])
}

/**
 * 生成订单哈希（V3版本）
 * 使用 uniswapx-sdk 的 keccak256 + ABI 编码方法
 * 注意：需要从外部传入 inputToken，因为 V3DutchInputJSON 不包含 token 字段
 */
export function generateOrderHashV3(
  orderInfo: UnsignedV3DutchOrderInfoJSON,
  inputToken: string
): string {
  return keccak256(
    defaultAbiCoder.encode(
      [
        'tuple(address reactor, address swapper, uint256 deadline, uint256 nonce, address inputToken, uint256 inputStartAmount, uint256 inputEndAmount, address outputToken, uint256 outputStartAmount, uint256 outputEndAmount, bytes exclusiveFiller, uint256 exclusivityOverrideBps, bytes permit2Signature)',
      ],
      [
        {
          reactor: orderInfo.reactor,
          swapper: orderInfo.swapper,
          deadline: BigNumber.from(orderInfo.deadline),
          nonce: BigNumber.from(orderInfo.nonce),
          inputToken: inputToken,
          inputStartAmount: BigNumber.from(orderInfo.input.startAmount),
          inputEndAmount: BigNumber.from(orderInfo.input.maxAmount),
          outputToken: orderInfo.outputs[0].token,
          outputStartAmount: BigNumber.from(orderInfo.outputs[0].startAmount),
          outputEndAmount: BigNumber.from(orderInfo.outputs[0].minAmount),
          exclusiveFiller: orderInfo.exclusiveFiller,
          exclusivityOverrideBps: BigNumber.from(orderInfo.exclusivityOverrideBps),
          permit2Signature: orderInfo.permit2Signature,
        },
      ]
    )
  )
}

/**
 * 生成编码的订单数据（V3版本）
 * V3 订单的序列化在 uniswapx-sdk 中未完全实现，使用ABI编码的方式实现序列化，符合uniswapx-sdk的ABI编码规范，用于计算订单哈希
 */
export function generateEncodedOrderV3(orderInfo: UnsignedV3DutchOrderInfoJSON): string {
  return defaultAbiCoder.encode(
    [
      'tuple(address reactor, address swapper, uint256 deadline, uint256 nonce, tuple(uint256 startAmount, uint256 maxAmount, uint256 adjustmentPerGweiBaseFee, tuple(uint256[] relativeBlocks, uint256[] relativeAmounts) curve) input, tuple(address token, uint256 startAmount, uint256 minAmount, uint256 adjustmentPerGweiBaseFee, tuple(uint256[] relativeBlocks, uint256[] relativeAmounts) curve, address recipient)[] outputs, address exclusiveFiller, uint256 exclusivityOverrideBps, bytes permit2Signature, address additionalValidationContract, bytes additionalValidationData)',
    ],
    [
      {
        reactor: orderInfo.reactor,
        swapper: orderInfo.swapper,
        deadline: BigNumber.from(orderInfo.deadline),
        nonce: BigNumber.from(orderInfo.nonce),
        input: {
          startAmount: BigNumber.from(orderInfo.input.startAmount),
          maxAmount: BigNumber.from(orderInfo.input.maxAmount),
          adjustmentPerGweiBaseFee: BigNumber.from(orderInfo.input.adjustmentPerGweiBaseFee),
          curve: {
            relativeBlocks: orderInfo.input.curve.relativeBlocks,
            relativeAmounts: orderInfo.input.curve.relativeAmounts.map((a) => BigNumber.from(a)),
          },
        },
        outputs: orderInfo.outputs.map((output) => ({
          token: output.token,
          startAmount: BigNumber.from(output.startAmount),
          minAmount: BigNumber.from(output.minAmount),
          adjustmentPerGweiBaseFee: BigNumber.from(output.adjustmentPerGweiBaseFee),
          curve: {
            relativeBlocks: output.curve.relativeBlocks,
            relativeAmounts: output.curve.relativeAmounts.map((a) => BigNumber.from(a)),
          },
          recipient: output.recipient,
        })),
        exclusiveFiller: orderInfo.exclusiveFiller,
        exclusivityOverrideBps: BigNumber.from(orderInfo.exclusivityOverrideBps),
        permit2Signature: orderInfo.permit2Signature,
        additionalValidationContract: orderInfo.additionalValidationContract,
        additionalValidationData: orderInfo.additionalValidationData,
      },
    ]
  )
}

/**
 * 生成价格曲线（用于 V3 的曲线机制）
 * V3 使用基于区块的相对价格曲线
 */
export function generatePriceCurve(
  startAmount: BigNumber,
  endAmount: BigNumber,
  numPoints: number = 10
): { relativeBlocks: number[]; relativeAmounts: string[] } {
  // 生成线性递减曲线
  // relativeBlocks: 相对于订单开始时间的区块数
  // relativeAmounts: 每个区块点的相对金额（从 startAmount 到 endAmount）
  const relativeBlocks: number[] = []
  const relativeAmounts: string[] = []

  for (let i = 0; i <= numPoints; i++) {
    relativeBlocks.push(i * 10) // 每 10 个区块一个点
    // 线性插值：amount = startAmount - (startAmount - endAmount) * (i / numPoints)
    const progress = i / numPoints
    const amount = startAmount.sub(startAmount.sub(endAmount).mul(Math.floor(progress * 10000)).div(10000))
    relativeAmounts.push(amount.toString())
  }

  return { relativeBlocks, relativeAmounts }
}

/**
 * 生成订单哈希（Priority版本）
 * 使用 uniswapx-sdk 的 keccak256 + ABI 编码方法，调用顺序与uniswapx-sdk的PriorityOrder.hash()方法一致，用于计算订单哈希
 */
export function generateOrderHashPriority(orderInfo: UnsignedPriorityOrderInfoJSON): string {
  return keccak256(
    defaultAbiCoder.encode(
      [
        'tuple(address reactor, address swapper, uint256 deadline, uint256 nonce, address inputToken, uint256 inputStartAmount, uint256 inputEndAmount, address outputToken, uint256 outputStartAmount, uint256 outputEndAmount, bytes exclusiveFiller, uint256 exclusivityOverrideBps, bytes permit2Signature, uint256 mpsPerPriorityFeeWei, uint256 baselinePriorityFeeWei)',
      ],
      [
        {
          reactor: orderInfo.reactor,
          swapper: orderInfo.swapper,
          deadline: BigNumber.from(orderInfo.deadline),
          nonce: BigNumber.from(orderInfo.nonce),
          inputToken: orderInfo.input.token,
          inputStartAmount: BigNumber.from(orderInfo.input.amount),
          inputEndAmount: BigNumber.from(orderInfo.input.amount), // Priority 订单输入金额固定
          outputToken: orderInfo.outputs[0].token,
          outputStartAmount: BigNumber.from(orderInfo.outputs[0].amount),
          outputEndAmount: BigNumber.from(orderInfo.outputs[0].amount), // Priority 订单输出金额固定
          exclusiveFiller: orderInfo.exclusiveFiller,
          exclusivityOverrideBps: BigNumber.from(orderInfo.exclusivityOverrideBps),
          permit2Signature: orderInfo.permit2Signature,
          mpsPerPriorityFeeWei: BigNumber.from(orderInfo.mpsPerPriorityFeeWei),
          baselinePriorityFeeWei: BigNumber.from(orderInfo.baselinePriorityFeeWei),
        },
      ]
    )
  )
}

/**
 * 生成编码的订单（Priority版本）
 * 使用 uniswapx-sdk 的 ABI 编码方法
 */
export function generateEncodedOrderPriority(orderInfo: UnsignedPriorityOrderInfoJSON): string {
  return defaultAbiCoder.encode(
    [
      'tuple(address reactor, address swapper, uint256 deadline, uint256 nonce, tuple(address token, uint256 amount, uint256 mpsPerPriorityFeeWei) input, tuple(address token, uint256 amount, uint256 mpsPerPriorityFeeWei, address recipient)[] outputs, address exclusiveFiller, uint256 exclusivityOverrideBps, bytes permit2Signature, address additionalValidationContract, bytes additionalValidationData, uint256 baselinePriorityFeeWei, uint256 auctionStartBlock)',
    ],
    [
      {
        reactor: orderInfo.reactor,
        swapper: orderInfo.swapper,
        deadline: BigNumber.from(orderInfo.deadline),
        nonce: BigNumber.from(orderInfo.nonce),
        input: {
          token: orderInfo.input.token,
          amount: BigNumber.from(orderInfo.input.amount),
          mpsPerPriorityFeeWei: BigNumber.from(orderInfo.input.mpsPerPriorityFeeWei),
        },
        outputs: orderInfo.outputs.map((output) => ({
          token: output.token,
          amount: BigNumber.from(output.amount),
          mpsPerPriorityFeeWei: BigNumber.from(output.mpsPerPriorityFeeWei),
          recipient: output.recipient,
        })),
        exclusiveFiller: orderInfo.exclusiveFiller,
        exclusivityOverrideBps: BigNumber.from(orderInfo.exclusivityOverrideBps),
        permit2Signature: orderInfo.permit2Signature,
        additionalValidationContract: orderInfo.additionalValidationContract,
        additionalValidationData: orderInfo.additionalValidationData,
        baselinePriorityFeeWei: BigNumber.from(orderInfo.baselinePriorityFeeWei),
        auctionStartBlock: BigNumber.from(orderInfo.auctionStartBlock),
      },
    ]
  )
}

/**
 * 计算荷兰式拍卖的输入/输出金额（公共逻辑）
 */
function calculateDutchAmounts(
  isExactInput: boolean,
  amount: string,
  classicQuote: ClassicQuoteData,
  slippageTolerance: number
): {
  inputStartAmount: BigNumber
  inputEndAmount: BigNumber
  outputStartAmount: BigNumber
  outputEndAmount: BigNumber
} {
  if (isExactInput) {
    const inputStartAmount = BigNumber.from(amount)
    const inputEndAmount = BigNumber.from(amount)
    const quoteBN = BigNumber.from(classicQuote.quote)
    const { startAmount, endAmount } = calculateDutchAuctionAmounts(quoteBN, slippageTolerance)
    return {
      inputStartAmount,
      inputEndAmount,
      outputStartAmount: startAmount,
      outputEndAmount: endAmount,
    }
  } else {
    const quoteBN = BigNumber.from(classicQuote.quote)
    const outputStartAmount = quoteBN
    const outputEndAmount = quoteBN
    const amountBN = BigNumber.from(amount)
    const { startAmount, endAmount } = calculateDutchAuctionAmounts(amountBN, slippageTolerance)
    return {
      inputStartAmount: endAmount,
      inputEndAmount: startAmount,
      outputStartAmount,
      outputEndAmount,
    }
  }
}

/**
 * 创建 Permit2 数据（公共逻辑）
 */
function createPermitData(chainId: number, permit2Address: string) {
  return {
    domain: {
      name: 'Permit2',
      chainId,
      verifyingContract: permit2Address,
    },
    types: {},
    values: {},
  }
}

export async function generateDutchV1Quote(
  request: QuoteRequest,
  classicQuote: ClassicQuoteData,
  swapper: string,
  recipient: string
): Promise<DutchOrderQuoteData> {
  const {
    tokenIn,
    tokenInChainId,
    tokenOut,
    tokenOutChainId,
    amount,
    type: tradeType,
  } = request

  // 输入验证（与 validateTradingApiResponse.ts 统一）
  validateQuoteRequestParams(request)

  const isExactInput = tradeType === 'EXACT_INPUT'
  const currentTime = getCurrentTimestamp()

  if (tokenInChainId !== tokenOutChainId) {
    getLogger().error('quoteService.orderUtils', 'generateDutchV1Quote', 'DUTCH_V1 orders only support same-chain swaps', {
      tokenInChainId,
      tokenOutChainId,
    })
    throw new Error('DUTCH_V1 orders only support same-chain swaps')
  }

  // 从配置中读取值，如果不存在则使用默认值
  // 使用类型守卫而不是类型断言，更安全
  const config = request.configs?.[0]
  const uniswapXConfig = isUniswapXConfig(config) ? config : undefined
  const auctionPeriodSecs = uniswapXConfig?.auctionPeriodSecs ?? 60
  const startTimeBufferSecs = uniswapXConfig?.startTimeBufferSecs ?? 30
  const deadlineBufferSecs = uniswapXConfig?.deadlineBufferSecs ?? 12
  const slippageTolerance = uniswapXConfig?.slippageTolerance ?? 0.5
  const exclusivityOverrideBps = uniswapXConfig?.exclusivityOverrideBps ?? 0

  const decayStartTime = currentTime + startTimeBufferSecs
  const decayEndTime = decayStartTime + auctionPeriodSecs
  const deadline = decayEndTime + deadlineBufferSecs

  const { permit2Address, reactor } = await getChainAddresses(tokenInChainId)

  // 验证链地址配置
  if (!permit2Address || !reactor) {
    getLogger().error('quoteService.orderUtils', 'generateDutchV1Quote', 'Missing chain addresses', {
      tokenInChainId,
      permit2Address,
      reactor,
    })
    throw new Error(`Missing chain addresses for chain ${tokenInChainId}`)
  }

  // 使用公共函数计算荷兰式拍卖金额
  const { inputStartAmount, inputEndAmount, outputStartAmount, outputEndAmount } = calculateDutchAmounts(
    isExactInput,
    amount,
    classicQuote,
    slippageTolerance
  )

  const orderInfo: DutchOrderInfoJSON = {
    chainId: tokenInChainId,
    permit2Address,
    reactor,
    swapper,
    nonce: generateNonceNumber().toString(),//格式: nonce_{nonce}，确保符合EIP-712规范
    deadline,
    additionalValidationContract: NATIVE_ADDRESS_FOR_TRADING_API,
    additionalValidationData: '0x',
    decayStartTime,
    decayEndTime,
    exclusiveFiller: NATIVE_ADDRESS_FOR_TRADING_API,
    exclusivityOverrideBps: exclusivityOverrideBps.toString(),
    input: {
      token: tokenIn,
      startAmount: inputStartAmount.toString(),
      endAmount: inputEndAmount.toString(),
    },
    outputs: [
      {
        token: tokenOut,
        startAmount: outputStartAmount.toString(),
        endAmount: outputEndAmount.toString(),
        recipient,
      },
    ],
  }

  const orderHash = generateOrderHash(orderInfo)
  const encodedOrder = generateEncodedOrder(orderInfo)

  // 使用公共函数创建 Permit2 数据
  const permitData = createPermitData(tokenInChainId, permit2Address)

  // 生成独立的 quoteId（每个报价应该有独立的 quoteId）
  const quoteId = generateQuoteId(classicQuote.requestId || generateRequestId('req'))
  const requestId = classicQuote.requestId || generateRequestId('req')

  return {
    orderInfo,
    quoteId,
    requestId,
    encodedOrder,
    orderHash,
    startTimeBufferSecs,
    auctionPeriodSecs,
    deadlineBufferSecs,
    slippageTolerance: slippageTolerance.toString(),
    permitData,
  }
}

/**
 * 生成 DUTCH_V2 订单报价
 */
export async function generateDutchV2Quote(
  request: QuoteRequest,
  classicQuote: ClassicQuoteData,
  swapper: string,
  recipient: string
): Promise<DutchOrderV2QuoteData> {
  const {
    tokenIn,
    tokenInChainId,
    tokenOut,
    tokenOutChainId,
    amount,
    type: tradeType,
  } = request

  // 输入验证（与 validateTradingApiResponse.ts 统一）
  validateQuoteRequestParams(request)

  const isExactInput = tradeType === 'EXACT_INPUT'
  const currentTime = getCurrentTimestamp()

  if (tokenInChainId !== tokenOutChainId) {
    getLogger().error('quoteService.orderUtils', 'generateDutchV2Quote', 'DUTCH_V2 orders only support same-chain swaps', {
      tokenInChainId,
      tokenOutChainId,
    })
    throw new Error('DUTCH_V2 orders only support same-chain swaps')
  }

  // 从配置中读取值，如果不存在则使用默认值
  // 使用类型守卫而不是类型断言，更安全
  const config = request.configs?.[0]
  const uniswapXv2Config = isUniswapXv2Config(config) ? config : undefined
  const deadlineBufferSecs = uniswapXv2Config?.deadlineBufferSecs ?? 300
  const slippageToleranceStr = uniswapXv2Config?.slippageTolerance ?? '0.5'
  const slippageTolerance = parseFloat(slippageToleranceStr)
  const deadline = currentTime + deadlineBufferSecs

  const { permit2Address, reactor, cosigner } = await getChainAddressesV2(tokenInChainId)

  // 验证链地址配置
  if (!permit2Address || !reactor || !cosigner) {
    getLogger().error('quoteService.orderUtils', 'generateDutchV2Quote', 'Missing chain addresses', {
      tokenInChainId,
      permit2Address,
      reactor,
      cosigner,
    })
    throw new Error(`Missing chain addresses for chain ${tokenInChainId}`)
  }

  // 使用公共函数计算荷兰式拍卖金额
  const { inputStartAmount, inputEndAmount, outputStartAmount, outputEndAmount } = calculateDutchAmounts(
    isExactInput,
    amount,
    classicQuote,
    slippageTolerance
  )

  const orderInfo: UnsignedV2DutchOrderInfoJSON = {
    chainId: tokenInChainId,
    permit2Address,
    reactor,
    swapper,
    nonce: generateNonceNumber().toString(),//格式: nonce_{nonce}，确保符合EIP-712规范
    deadline,
    additionalValidationContract: NATIVE_ADDRESS_FOR_TRADING_API,
    additionalValidationData: '0x',
    input: {
      token: tokenIn,
      startAmount: inputStartAmount.toString(),
      endAmount: inputEndAmount.toString(),
    },
    outputs: [
      {
        token: tokenOut,
        startAmount: outputStartAmount.toString(),
        endAmount: outputEndAmount.toString(),
        recipient,
      },
    ],
    cosigner,
  }

  const orderHash = generateOrderHashV2(orderInfo)
  const encodedOrder = generateEncodedOrderV2(orderInfo)

  // 使用公共函数创建 Permit2 数据
  const permitData = createPermitData(tokenInChainId, permit2Address)

  // 生成独立的 quoteId（每个报价应该有独立的 quoteId）
  const quoteId = generateQuoteId(classicQuote.requestId || generateRequestId('req'))
  const requestId = classicQuote.requestId || generateRequestId('req')

  return {
    orderInfo,
    quoteId,
    requestId,
    encodedOrder,
    orderHash,
    deadlineBufferSecs,
    slippageTolerance: slippageTolerance.toString(),
    permitData,
  }
}

/**
 * 生成 DUTCH_V3 订单报价
 */
export async function generateDutchV3Quote(
  request: QuoteRequest,
  classicQuote: ClassicQuoteData,
  swapper: string,
  recipient: string,
  gasPriceWei: BigNumber
): Promise<DutchOrderV3QuoteData> {
  const {
    tokenIn,
    tokenInChainId,
    tokenOut,
    tokenOutChainId,
    amount,
    type: tradeType,
  } = request

  // 输入验证（与 validateTradingApiResponse.ts 统一）
  validateQuoteRequestParams(request)

  if (gasPriceWei.lte(0)) {
    getLogger().warn('quoteService.orderUtils', 'generateDutchV3Quote', 'gasPriceWei is zero or negative', {
      gasPriceWei: gasPriceWei.toString(),
    })
  }

  const isExactInput = tradeType === 'EXACT_INPUT'
  const currentTime = getCurrentTimestamp()

  if (tokenInChainId !== tokenOutChainId) {
    getLogger().error('quoteService.orderUtils', 'generateDutchV3Quote', 'DUTCH_V3 orders only support same-chain swaps', {
      tokenInChainId,
      tokenOutChainId,
    })
    throw new Error('DUTCH_V3 orders only support same-chain swaps')
  }

  // 从配置中读取值，如果不存在则使用默认值
  // 使用类型守卫而不是类型断言，更安全
  const config = request.configs?.[0]
  const uniswapXv3Config = isUniswapXv3Config(config) ? config : undefined
  const deadlineBufferSecs = uniswapXv3Config?.deadlineBufferSecs ?? 300
  const slippageToleranceStr = uniswapXv3Config?.slippageTolerance?.toString() ?? '0.5'
  const slippageTolerance = parseFloat(slippageToleranceStr)
  const deadline = currentTime + deadlineBufferSecs

  const chainAddressesV3 = await getChainAddressesV3(tokenInChainId)

  // 验证链地址配置
  if (!chainAddressesV3.permit2Address || !chainAddressesV3.reactor) {
    getLogger().error('quoteService.orderUtils', 'generateDutchV3Quote', 'Missing chain addresses', {
      tokenInChainId,
      permit2Address: chainAddressesV3.permit2Address,
      reactor: chainAddressesV3.reactor,
    })
    throw new Error(`Missing chain addresses for chain ${tokenInChainId}`)
  }

  // 计算 startingBaseFee（从 wei 转换为 gwei）
  const startingBaseFee = gasPriceWei.div(BigNumber.from(10).pow(9))

  // 使用公共函数计算荷兰式拍卖金额
  const { inputStartAmount, inputEndAmount, outputStartAmount, outputEndAmount } = calculateDutchAmounts(
    isExactInput,
    amount,
    classicQuote,
    slippageTolerance
  )

  // DUTCH_V3 使用不同的字段名（maxAmount/minAmount 而不是 endAmount）
  const inputMaxAmount = inputEndAmount
  const outputMinAmount = outputEndAmount

  const inputCurve = generatePriceCurve(inputStartAmount, inputMaxAmount)
  const outputCurve = generatePriceCurve(outputStartAmount, outputMinAmount)
  const adjustmentPerGweiBaseFee = BigNumber.from(0)

  const orderInfo: UnsignedV3DutchOrderInfoJSON = {
    reactor: chainAddressesV3.reactor,
    swapper,
    nonce: generateNonceNumber().toString(),//格式: nonce_{nonce}，确保符合EIP-712规范
    deadline,
    additionalValidationContract: NATIVE_ADDRESS_FOR_TRADING_API,
    additionalValidationData: '0x',
    input: {
      startAmount: inputStartAmount.toString(),
      maxAmount: inputMaxAmount.toString(),
      adjustmentPerGweiBaseFee: adjustmentPerGweiBaseFee.toString(),
      curve: inputCurve,
    },
    outputs: [
      {
        token: tokenOut,
        startAmount: outputStartAmount.toString(),
        minAmount: outputMinAmount.toString(),
        adjustmentPerGweiBaseFee: adjustmentPerGweiBaseFee.toString(),
        curve: outputCurve,
        recipient,
      },
    ],
    exclusiveFiller: NATIVE_ADDRESS_FOR_TRADING_API,
    exclusivityOverrideBps: '0',
    permit2Signature: '0x',
    startingBaseFee: startingBaseFee.toString(),
  }

  const orderHash = generateOrderHashV3(orderInfo, tokenIn)
  const encodedOrder = generateEncodedOrderV3(orderInfo)

  // 使用公共函数创建 Permit2 数据
  const permitData = createPermitData(tokenInChainId, chainAddressesV3.permit2Address)

  // 生成独立的 quoteId（每个报价应该有独立的 quoteId）
  const quoteId = generateQuoteId(classicQuote.requestId || generateRequestId('req'))
  const requestId = classicQuote.requestId || generateRequestId('req')

  return {
    orderInfo,
    encodedOrder,
    quoteId,
    requestId,
    orderHash,
    deadlineBufferSecs,
    slippageTolerance: slippageTolerance.toString(),
    permitData,
    classicGasUseEstimateUSD: classicQuote.gasUseEstimateUSD,
  }
}

/**
 * 生成 PRIORITY 订单报价
 */
export async function generatePriorityQuote(
  request: QuoteRequest,
  classicQuote: ClassicQuoteData,
  swapper: string,
  recipient: string,
  gasPriceWei: BigNumber,
  currentBlockNumber: number
): Promise<PriorityOrderQuoteData> {
  const {
    tokenIn,
    tokenInChainId,
    tokenOut,
    tokenOutChainId,
    amount,
    type: tradeType,
  } = request

  // 输入验证（与 validateTradingApiResponse.ts 统一）
  validateQuoteRequestParams(request)

  if (gasPriceWei.lte(0)) {
    getLogger().warn('quoteService.orderUtils', 'generatePriorityQuote', 'gasPriceWei is zero or negative', {
      gasPriceWei: gasPriceWei.toString(),
    })
  }

  if (currentBlockNumber < 0) {
    getLogger().warn('quoteService.orderUtils', 'generatePriorityQuote', 'currentBlockNumber is negative', {
      currentBlockNumber,
    })
  }

  const isExactInput = tradeType === 'EXACT_INPUT'
  const currentTime = getCurrentTimestamp()

  if (tokenInChainId !== tokenOutChainId) {
    getLogger().error('quoteService.orderUtils', 'generatePriorityQuote', 'PRIORITY orders only support same-chain swaps', {
      tokenInChainId,
      tokenOutChainId,
    })
    throw new Error('PRIORITY orders only support same-chain swaps')
  }

  // 从配置中读取值，如果不存在则使用默认值
  // 使用类型守卫而不是类型断言，更安全
  const config = request.configs?.[0]
  const priorityConfig = isUniswapXPriorityOrdersConfig(config) ? config : undefined
  const startTimeBufferSecs = priorityConfig?.startTimeBufferSecs ?? 30
  const deadlineBufferSecs = priorityConfig?.deadlineBufferSecs ?? 300
  const slippageTolerance = 0.5 // Priority orders don't have slippageTolerance in config
  const deadline = currentTime + deadlineBufferSecs

  const chainAddresses = await getChainAddresses(tokenInChainId)

  // 验证链地址配置
  if (!chainAddresses.permit2Address || !chainAddresses.reactor) {
    getLogger().error('quoteService.orderUtils', 'generatePriorityQuote', 'Missing chain addresses', {
      tokenInChainId,
      permit2Address: chainAddresses.permit2Address,
      reactor: chainAddresses.reactor,
    })
    throw new Error(`Missing chain addresses for chain ${tokenInChainId}`)
  }

  // 计算 baselinePriorityFeeWei（从配置中读取，如果不存在则使用 gasPrice 的 10%）
  const baselinePriorityFeeWei = priorityConfig?.baselinePriorityFeeWei
    ? BigNumber.from(priorityConfig.baselinePriorityFeeWei)
    : gasPriceWei.div(10)
  const auctionStartBlock = currentBlockNumber

  // 确定输入和输出金额
  let inputAmount: BigNumber
  let outputAmount: BigNumber

  if (isExactInput) {
    inputAmount = BigNumber.from(amount)
    outputAmount = BigNumber.from(classicQuote.quote)
  } else {
    outputAmount = BigNumber.from(amount)
    inputAmount = BigNumber.from(classicQuote.quote)
  }

  // 验证金额有效性
  if (inputAmount.lte(0) || outputAmount.lte(0)) {
    getLogger().error('quoteService.orderUtils', 'generatePriorityQuote', 'Invalid amounts', {
      inputAmount: inputAmount.toString(),
      outputAmount: outputAmount.toString(),
    })
    throw new Error('Input and output amounts must be greater than 0')
  }

  // 计算 mpsPerPriorityFeeWei（每秒百万单位每优先级费用 wei）
  // 如果配置中提供了 mpsPerPriorityFeeWei，则使用配置值；否则计算
  let mpsPerPriorityFeeWei: BigNumber
  if (priorityConfig?.mpsPerPriorityFeeWei) {
    mpsPerPriorityFeeWei = BigNumber.from(priorityConfig.mpsPerPriorityFeeWei)
  } else {
    const inputMpsPerPriorityFeeWei = calculateMpsPerPriorityFeeWei(inputAmount, baselinePriorityFeeWei)
    const outputMpsPerPriorityFeeWei = calculateMpsPerPriorityFeeWei(outputAmount, baselinePriorityFeeWei)
    // 使用平均值作为订单的 mpsPerPriorityFeeWei
    mpsPerPriorityFeeWei = inputMpsPerPriorityFeeWei.add(outputMpsPerPriorityFeeWei).div(2)
  }

  // 计算输入和输出的 mpsPerPriorityFeeWei（用于订单信息）
  const inputMpsPerPriorityFeeWei = calculateMpsPerPriorityFeeWei(inputAmount, baselinePriorityFeeWei)
  const outputMpsPerPriorityFeeWei = calculateMpsPerPriorityFeeWei(outputAmount, baselinePriorityFeeWei)

  // 验证计算结果
  if (mpsPerPriorityFeeWei.lte(0)) {
    getLogger().warn('quoteService.orderUtils', 'generatePriorityQuote', 'mpsPerPriorityFeeWei is zero or negative', {
      inputMpsPerPriorityFeeWei: inputMpsPerPriorityFeeWei.toString(),
      outputMpsPerPriorityFeeWei: outputMpsPerPriorityFeeWei.toString(),
      mpsPerPriorityFeeWei: mpsPerPriorityFeeWei.toString(),
    })
  }

  const orderInfo: UnsignedPriorityOrderInfoJSON = {
    reactor: chainAddresses.reactor,
    swapper,
    nonce: generateNonceNumber().toString(),//格式: nonce_{nonce}，确保符合EIP-712规范
    deadline,
    additionalValidationContract: NATIVE_ADDRESS_FOR_TRADING_API,
    additionalValidationData: '0x',
    input: {
      token: tokenIn,
      amount: inputAmount.toString(),
      mpsPerPriorityFeeWei: inputMpsPerPriorityFeeWei.toString(),
    },
    outputs: [
      {
        token: tokenOut,
        amount: outputAmount.toString(),
        mpsPerPriorityFeeWei: outputMpsPerPriorityFeeWei.toString(),
        recipient,
      },
    ],
    exclusiveFiller: NATIVE_ADDRESS_FOR_TRADING_API,
    exclusivityOverrideBps: '0',
    permit2Signature: '0x',
    mpsPerPriorityFeeWei: mpsPerPriorityFeeWei.toString(),
    baselinePriorityFeeWei: baselinePriorityFeeWei.toString(),
    auctionStartBlock: auctionStartBlock.toString(),
  }

  const orderHash = generateOrderHashPriority(orderInfo)
  const encodedOrder = generateEncodedOrderPriority(orderInfo)

  // 使用公共函数创建 Permit2 数据
  const permitData = createPermitData(tokenInChainId, chainAddresses.permit2Address)

  // 转换 mpsPerPriorityFeeWei 为数字（用于返回类型）
  const amountInMpsPerPriorityFeeWei = safeToNumber(inputMpsPerPriorityFeeWei.toString(), 0)
  const amountOutMpsPerPriorityFeeWei = safeToNumber(outputMpsPerPriorityFeeWei.toString(), 0)

  // 验证转换结果
  if (!Number.isFinite(amountInMpsPerPriorityFeeWei) || !Number.isFinite(amountOutMpsPerPriorityFeeWei)) {
    getLogger().warn('quoteService.orderUtils', 'generatePriorityQuote', 'Invalid mpsPerPriorityFeeWei values', {
      inputMpsPerPriorityFeeWei: inputMpsPerPriorityFeeWei.toString(),
      outputMpsPerPriorityFeeWei: outputMpsPerPriorityFeeWei.toString(),
    })
  }

  // 生成独立的 quoteId（每个报价应该有独立的 quoteId）
  // PriorityOrderQuoteData 要求 quoteId 和 requestId 都是必需的（非可选）
  const requestId = classicQuote.requestId || generateRequestId('req')
  const quoteId = generateQuoteId(requestId)

  return {
    orderInfo,
    startTimeBufferSecs,
    deadlineBufferSecs,
    amountInMpsPerPriorityFeeWei,
    amountOutMpsPerPriorityFeeWei,
    classicGasUseEstimateUSD: classicQuote.gasUseEstimateUSD,
    permitData,
    quoteId,
    requestId,
    encodedOrder,
    orderHash,
    slippageTolerance: slippageTolerance.toString(),
  }
}

/**
 * 生成 BRIDGE 跨链桥接报价
 */
export async function generateBridgeQuote(
  request: QuoteRequest,
  classicQuote: ClassicQuoteData,
  swapper: string,
  estimatedFillTimeMs?: number
): Promise<BridgeQuoteData> {
  const {
    tokenIn,
    tokenInChainId,
    tokenOut,
    tokenOutChainId,
    amount,
    type: tradeType,
  } = request

  if (tokenInChainId === tokenOutChainId) {
    getLogger().error('quoteService.orderUtils', 'generateBridgeQuote', 'BRIDGE routing requires different chain IDs', {
      tokenInChainId,
      tokenOutChainId,
    })
    throw new Error('BRIDGE routing requires different chain IDs')
  }

  getLogger().debug('quoteService.orderUtils', 'generateBridgeQuote', 'Generating bridge quote', {
    tokenIn,
    tokenInChainId,
    tokenOut,
    tokenOutChainId,
    amount,
    tradeType,
  })

  const currentTime = getCurrentTimestamp()
  const quoteTimestamp = Math.floor(currentTime / 1000) // Unix timestamp in seconds

  // Bridge operations typically take longer - estimate fill time
  // 使用传入的预估时间，如果没有则使用默认值
  const fillTimeMs = estimatedFillTimeMs || 300000 // 5 minutes default for cross-chain bridges

  // Get gas info for source chain
  const { getGasPrice } = await import('./quoteService.blockchain.js')
  const gasPriceWei = await getGasPrice(tokenInChainId)
  const gasUseEstimate = 100000 // Higher gas estimate for bridge operations

  // Get token info for both chains
  const { getTokenInfo } = await import('./quoteService.blockchain.js')
  const [inputTokenInfo, outputTokenInfo] = await Promise.all([
    getTokenInfo(tokenIn, tokenInChainId),
    getTokenInfo(tokenOut, tokenOutChainId),
  ])

  // 使用从桥接服务获取的真实报价（已在 quoteService.ts 中获取）
  const outputAmount = classicQuote.quote || amount

  const exclusivityDeadline = quoteTimestamp + BRIDGE_EXCLUSIVITY_DEADLINE_MINUTES * 60
  const fillDeadline = quoteTimestamp + BRIDGE_FILL_DEADLINE_MINUTES * 60

  // 生成独立的 quoteId（每个报价应该有独立的 quoteId）
  const requestId = classicQuote.requestId || generateRequestId('req')
  const quoteId = generateQuoteId(requestId)

  getLogger().info('quoteService.orderUtils', 'generateBridgeQuote', 'Bridge quote generated', {
    requestId,
    quoteId,
    chainId: tokenInChainId,
    destinationChainId: tokenOutChainId,
    estimatedFillTimeMs: fillTimeMs,
    gasFee: BigNumber.from(gasUseEstimate).mul(gasPriceWei).toString(),
  })

  return {
    quoteId,
    requestId,
    chainId: tokenInChainId,
    destinationChainId: tokenOutChainId,
    swapper,
    input: {
      token: tokenIn,
      amount: amount,
      decimals: inputTokenInfo.decimals.toString(),
    },
    output: {
      token: tokenOut,
      amount: outputAmount,
      decimals: outputTokenInfo.decimals.toString(),
      recipient: swapper,
    },
    tradeType,
    quoteTimestamp,
    gasPrice: gasPriceWei.toString(),
    gasFee: BigNumber.from(gasUseEstimate).mul(gasPriceWei).toString(),
    gasUseEstimate: gasUseEstimate.toString(),
    estimatedFillTimeMs: fillTimeMs,
    exclusivityDeadline,
    fillDeadline,
  }
}

/**
 * 生成 LIMIT_ORDER 限价单报价
 */
export async function generateLimitOrderQuote(
  request: QuoteRequest,
  classicQuote: ClassicQuoteData,
  swapper: string,
  limitPrice: string, // Price in output token per input token (e.g., "2000" means 2000 USDC per ETH)
  options?: { syncAmountsWithClassic?: boolean }
): Promise<LimitOrderQuoteData> {
  const {
    tokenIn,
    tokenInChainId,
    tokenOut,
    tokenOutChainId,
    amount,
    type: tradeType,
  } = request

  if (tokenInChainId !== tokenOutChainId) {
    getLogger().error('quoteService.orderUtils', 'generateLimitOrderQuote', 'LIMIT_ORDER routing only supports same-chain swaps', {
      tokenInChainId,
      tokenOutChainId,
    })
    throw new Error('LIMIT_ORDER routing only supports same-chain swaps')
  }

  getLogger().debug('quoteService.orderUtils', 'generateLimitOrderQuote', 'Generating limit order quote', {
    tokenIn,
    tokenInChainId,
    tokenOut,
    tokenOutChainId,
    amount,
    limitPrice,
    tradeType,
  })

  // Get token info；限价页 `priceFromLimitOrderQuote` 要求 input/output.decimals 为 **tokenIn / tokenOut 链上语义**，
  // 不能与 classic.amountDecimals/quoteDecimals 混用（SOR 的 classic 在 EXACT_OUTPUT 下 amount=输出侧 raw、decimals 为输出精度，
  // 若误当作 input.decimals 会导致天文数字）。
  const { getTokenInfo } = await import('./quoteService.blockchain.js')
  let inputTokenInfo = await getTokenInfo(tokenIn, tokenInChainId)
  let outputTokenInfo = await getTokenInfo(tokenOut, tokenOutChainId)

  const chainIn = getChainFromChainId(tokenInChainId)
  const chainOut = getChainFromChainId(tokenOutChainId)
  const stableKeyIn = chainIn ? getStablecoinSymbolByChain(chainIn, tokenIn) : undefined
  const stableKeyOut = chainOut ? getStablecoinSymbolByChain(chainOut, tokenOut) : undefined
  if (stableKeyIn && stableKeyIn in STABLECOIN_DECIMALS_BY_KEY) {
    const expected = STABLECOIN_DECIMALS_BY_KEY[stableKeyIn]
    if (inputTokenInfo.decimals !== expected) {
      inputTokenInfo = { ...inputTokenInfo, decimals: expected }
    }
  }
  if (stableKeyOut && stableKeyOut in STABLECOIN_DECIMALS_BY_KEY) {
    const expected = STABLECOIN_DECIMALS_BY_KEY[stableKeyOut]
    if (outputTokenInfo.decimals !== expected) {
      outputTokenInfo = { ...outputTokenInfo, decimals: expected }
    }
  }

  const inputDecimals = inputTokenInfo.decimals
  const outputDecimals = outputTokenInfo.decimals

  // Calculate output amount based on limit price
  // limitPrice is in output token per input token
  // For EXACT_INPUT: outputAmount = inputAmount * limitPrice (adjusted for decimals)
  // For EXACT_OUTPUT: inputAmount = outputAmount / limitPrice (adjusted for decimals)
  const limitPriceBN = BigNumber.from(limitPrice)
  const amountBN = BigNumber.from(amount)

  let outputAmount: BigNumber
  if (tradeType === 'EXACT_INPUT') {
    if (options?.syncAmountsWithClassic === true) {
      outputAmount = BigNumber.from(classicQuote.quote)
    } else {
      // outputAmount = (amount * limitPrice * 10^outputDecimals) / 10^inputDecimals
      const decimalsDiff = outputDecimals - inputDecimals
      if (decimalsDiff >= 0) {
        outputAmount = amountBN.mul(limitPriceBN).mul(BigNumber.from(10).pow(decimalsDiff))
      } else {
        outputAmount = amountBN.mul(limitPriceBN).div(BigNumber.from(10).pow(-decimalsDiff))
      }
    }
  } else {
    // inputAmount = (outputAmount * 10^inputDecimals) / (limitPrice * 10^outputDecimals)
    const decimalsDiff = inputDecimals - outputDecimals
    if (decimalsDiff >= 0) {
      outputAmount = amountBN.mul(BigNumber.from(10).pow(decimalsDiff)).div(limitPriceBN)
    } else {
      outputAmount = amountBN.div(limitPriceBN.mul(BigNumber.from(10).pow(-decimalsDiff)))
    }
  }

  // Get gas info
  const { getGasPrice } = await import('./quoteService.blockchain.js')
  const gasPriceWei = await getGasPrice(tokenInChainId)
  const gasUseEstimate = 150000 // Limit orders may require more gas

  // 生成独立的 quoteId（每个报价应该有独立的 quoteId）
  const requestId = classicQuote.requestId || generateRequestId('req')
  const quoteId = generateQuoteId(requestId)

  getLogger().info('quoteService.orderUtils', 'generateLimitOrderQuote', 'Limit order quote generated', {
    requestId,
    quoteId,
    limitPrice,
    outputAmount: outputAmount.toString(),
    gasFee: BigNumber.from(gasUseEstimate).mul(gasPriceWei).toString(),
  })

  const classicReferenceAmounts =
    options?.syncAmountsWithClassic === true && tradeType === 'EXACT_INPUT'
      ? { inputRaw: classicQuote.amount, outputRaw: classicQuote.quote }
      : undefined

  const parseClassicDecimals = (raw: string | undefined, fallback: number): number => {
    if (raw === undefined || raw === '') return fallback
    const n = parseInt(String(raw), 10)
    return Number.isFinite(n) && n >= 0 && n <= 255 ? n : fallback
  }
  const dInMid = parseClassicDecimals(classicQuote.amountDecimals, inputDecimals)
  const dOutMid = parseClassicDecimals(classicQuote.quoteDecimals, outputDecimals)
  const midPriceFormatted =
    classicQuote.midPriceFormatted?.trim() ||
    computeMidPriceFormatted(classicQuote.amount, classicQuote.quote, dInMid, dOutMid)
  const midPriceFormattedInverted = computeMidPriceFormattedInverted(
    classicQuote.amount,
    classicQuote.quote,
    dInMid,
    dOutMid,
  )

  return {
    requestId,
    quoteId,
    chainId: tokenInChainId,
    swapper,
    input: {
      token: tokenIn,
      amount: amount,
      decimals: inputDecimals.toString(),
    },
    output: {
      token: tokenOut,
      amount: outputAmount.toString(),
      decimals: outputDecimals.toString(),
    },
    tradeType,
    limitPrice,
    ...(classicReferenceAmounts ? { classicReferenceAmounts } : {}),
    ...(midPriceFormatted ? { midPriceFormatted } : {}),
    ...(midPriceFormattedInverted ? { midPriceFormattedInverted } : {}),
    gasFee: BigNumber.from(gasUseEstimate).mul(gasPriceWei).toString(),
    gasUseEstimate: gasUseEstimate.toString(),
    gasPrice: gasPriceWei.toString(),
  }
}

/**
 * 生成 WRAP/UNWRAP 包装/解包报价
 */
export async function generateWrapUnwrapQuote(
  request: QuoteRequest,
  classicQuote: ClassicQuoteData,
  swapper: string,
  isWrap: boolean
): Promise<WrapUnwrapQuoteData> {
  const {
    tokenIn,
    tokenInChainId,
    tokenOut,
    tokenOutChainId,
    amount,
    type: tradeType,
  } = request

  if (tokenInChainId !== tokenOutChainId) {
    getLogger().error('quoteService.orderUtils', 'generateWrapUnwrapQuote', 'WRAP/UNWRAP routing only supports same-chain operations', {
      tokenInChainId,
      tokenOutChainId,
    })
    throw new Error('WRAP/UNWRAP routing only supports same-chain operations')
  }

  getLogger().debug('quoteService.orderUtils', 'generateWrapUnwrapQuote', 'Generating wrap/unwrap quote', {
    tokenIn,
    tokenInChainId,
    tokenOut,
    tokenOutChainId,
    amount,
    isWrap,
    tradeType,
  })

  // Get wrapped native currency address for the chain
  const wrappedAddress = await getWrappedNativeAddress(tokenInChainId)
  const nativeAddress = NATIVE_TOKEN_ADDRESS

  // Validate wrap/unwrap operation
  const inputToken = isWrap ? nativeAddress : wrappedAddress
  const outputToken = isWrap ? wrappedAddress : nativeAddress

  // Get token info
  const { getTokenInfo } = await import('./quoteService.blockchain.js')
  const [inputTokenInfo, outputTokenInfo] = await Promise.all([
    getTokenInfo(inputToken || (NATIVE_TOKEN_ADDRESS || ''), tokenInChainId),
    getTokenInfo(outputToken || (NATIVE_TOKEN_ADDRESS || ''), tokenOutChainId),
  ])

  // Wrap/unwrap is 1:1 conversion
  const outputAmount = amount

  // Get gas info
  const { getGasPrice } = await import('./quoteService.blockchain.js')
  const gasPriceWei = await getGasPrice(tokenInChainId)
  const gasUseEstimate = 50000 // Typical gas for wrap/unwrap operations
  const gasFeeBN = BigNumber.from(gasUseEstimate).mul(gasPriceWei)

  // Approximate USD conversion (simplified - in production would use price oracle)
  const { formatUnits } = await import('@ethersproject/units')
  const gasFeeUSD = formatUnits(gasFeeBN, 18)

  // 生成独立的 quoteId（每个报价应该有独立的 quoteId）
  const requestId = classicQuote.requestId || generateRequestId('req')
  const quoteId = generateQuoteId(requestId)

  const quoteTimestamp = getCurrentUnixTimestamp()
  const exclusivityDeadline = quoteTimestamp + BRIDGE_EXCLUSIVITY_DEADLINE_MINUTES * 60
  const fillDeadline = quoteTimestamp + BRIDGE_FILL_DEADLINE_MINUTES * 60

  getLogger().info('quoteService.orderUtils', 'generateWrapUnwrapQuote', `${isWrap ? 'WRAP' : 'UNWRAP'} quote generated`, {
    requestId,
    quoteId,
    isWrap,
    inputToken,
    outputToken,
    amount,
    gasFee: gasFeeBN.toString(),
    exclusivityDeadline,
    fillDeadline,
  })

  return {
    requestId,
    quoteId,
    swapper,
    input: {
      token: inputToken || (NATIVE_TOKEN_ADDRESS || ''),
      amount: amount,
      decimals: inputTokenInfo.decimals.toString(),
    },
    output: {
      token: outputToken || (NATIVE_TOKEN_ADDRESS || ''),
      amount: outputAmount,
      decimals: outputTokenInfo.decimals.toString(),
    },
    chainId: tokenInChainId,
    exclusivityDeadline,
    fillDeadline,
    tradeType,
    gasFee: gasFeeBN.toString(),
    gasFeeUSD: gasFeeUSD,
    gasFeeQuote: gasFeeBN.toString(), // Same as gasFee for wrap/unwrap
    gasUseEstimate: gasUseEstimate.toString(),
    gasPrice: gasPriceWei.toString(),
    isWrap,
  }
}

