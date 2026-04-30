/**
 * LP Service V4 - Uniswap V4 Position Encoding
 *
 * Uses modifyLiquidities with encoded actions (V4Planner-style).
 * Data source: packages/uniswap-v4-subgraph networks.json
 * Encoding ref: packages/universal-router/test/integration-tests/shared/v4Planner.ts
 */

import { AbiCoder } from '@ethersproject/abi'
import { Contract } from '@ethersproject/contracts'
import type {
  CreateLPPositionRequest,
  CreateLPPositionResponse,
  IncreaseLPPositionRequest,
  IncreaseLPPositionResponse,
  DecreaseLPPositionRequest,
  DecreaseLPPositionResponse,
  ClaimLPFeesRequest,
  ClaimLPFeesResponse,
  TransactionRequest,
} from '../../../types/tradingApi.js'
import { generateRequestId } from '../../../services/hash-helpers.js'
import { deadlineFromNowUnixSec } from '../../../services/time-helpers/index.js'
import { DEFAULT_LP_DEADLINE_MINUTES } from '../../../constants/transactions.js'
import { LPNotImplementedError } from './lpService.js'
import { getV4PositionManagerAddress } from '../config/lpServiceConfig.js'
import {
  getChainFromChainId,
  getWrappedNativeAddressByChainIdSync,
  getNativeAddress,
  NATIVE_ADDRESS_FOR_TRADING_API,
} from '../../../constants/chainAddresses.js'
import { currencyFromChainIdAndAddress, isNativeCurrency } from '../../../graphql/utils/currencyResolver.js'
import { isNativeTokenAddress } from '../../../graphql/utils/validation.js'

const POOL_KEY_STRUCT = '(address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks)'

const V4_ACTIONS = {
  INCREASE_LIQUIDITY: 0x00,
  DECREASE_LIQUIDITY: 0x01,
  INCREASE_LIQUIDITY_FROM_DELTAS: 0x04,
  MINT_POSITION_FROM_DELTAS: 0x05,
  CLOSE_CURRENCY: 0x12,
  SWEEP: 0x14,
} as const

const ABI = new AbiCoder()

const DEFAULT_SLIPPAGE_BPS = 50

/** Resolve pool token address: native (0x0000/DEFAULT_NATIVE_ADDRESS/NATIVE) → WETH for V4 pools. 先解析为 Currency，再按 isNativeCurrency 精准分支。 */
function resolvePoolTokenAddress(chainId: number, address: string): string {
  if (!address) {return getWrappedNativeAddressByChainIdSync(chainId)}
  const currency = currencyFromChainIdAndAddress(chainId, address)
  if (currency !== null && isNativeCurrency(currency)) {
    return getWrappedNativeAddressByChainIdSync(chainId)
  }
  return address
}

function parseAmount(v: string | { amount?: string } | undefined): string {
  if (v == null) {return '0'}
  const s = typeof v === 'string' ? v : (v as { amount?: string })?.amount
  return s && s !== '0' ? String(BigInt(s)) : '0'
}

function mapFeeToV4(fee?: number): number {
  if (fee == null) {return 3000}
  if (fee <= 100) {return 100}
  if (fee <= 500) {return 500}
  if (fee <= 3000) {return 3000}
  return 10000
}

function getTickSpacing(fee: number): number {
  if (fee <= 100) {return 1}
  if (fee <= 500) {return 10}
  if (fee <= 3000) {return 60}
  return 200
}

function getPoolFromPosition(position: unknown): { token0: string; token1: string; fee?: number } | null {
  if (!position || typeof position !== 'object') {return null}
  const p = position as Record<string, unknown>
  const pool = p.pool ?? p
  if (!pool || typeof pool !== 'object') {return null}
  const po = pool as Record<string, unknown>
  const t0 = po.token0 ?? po.tokenA
  const t1 = po.token1 ?? po.tokenB
  if (typeof t0 !== 'string' || typeof t1 !== 'string') {return null}
  return { token0: t0, token1: t1, fee: typeof po.fee === 'number' ? po.fee : undefined }
}

/** V4 requires currency0 < currency1. Returns sorted (currency0, currency1) and whether we swapped. 原生使用链专属地址（getNativeAddress(chain)）。 */
function sortPoolCurrencies(
  addr0: string,
  addr1: string,
  weth: string,
  chainId: number
): { currency0: string; currency1: string; swapped: boolean } {
  const chain = getChainFromChainId(chainId)
  const nativeAddr = chain ? getNativeAddress(chain) : NATIVE_ADDRESS_FOR_TRADING_API
  const c0 = addr0.toLowerCase() === weth.toLowerCase() ? nativeAddr : addr0
  const c1 = addr1.toLowerCase() === weth.toLowerCase() ? nativeAddr : addr1
  const needSwap = c0.toLowerCase() > c1.toLowerCase()
  return {
    currency0: needSwap ? c1 : c0,
    currency1: needSwap ? c0 : c1,
    swapped: needSwap,
  }
}

/** Resolve and validate chainId for V4 - required for PositionManager lookup */
function resolveChainId(request: { chainId?: unknown }): number {
  const chainId = request.chainId as number | undefined
  if (chainId == null || typeof chainId !== 'number' || !Number.isInteger(chainId) || chainId <= 0) {
    throw new LPNotImplementedError(
      'INVALID_REQUEST',
      'chainId is required for V4 LP operations and must be a positive integer'
    )
  }
  return chainId
}

/** Invert ticks when token order is swapped (tick' ≈ -tick - 1) */
function invertTicks(tickLower: number, tickUpper: number): { tickLower: number; tickUpper: number } {
  return { tickLower: -tickUpper - 1, tickUpper: -tickLower - 1 }
}

/** Encode (bytes actions, bytes[] params) for modifyLiquidities */
function encodeUnlockData(actions: string, params: string[]): string {
  return ABI.encode(['bytes', 'bytes[]'], [actions, params])
}

export async function createLPPositionV4(
  request: CreateLPPositionRequest
): Promise<CreateLPPositionResponse> {
  const chainId = resolveChainId(request)
  const pmAddress = getV4PositionManagerAddress(chainId)
  if (!pmAddress) {
    throw new LPNotImplementedError(
      'CHAIN_NOT_SUPPORTED',
      `V4 LP not supported for chainId ${chainId}`
    )
  }

  const pool = getPoolFromPosition(request.position)
  if (!pool) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'position.pool with token0, token1 is required')
  }

  const tickLower = (request.position as { tickLower?: number })?.tickLower ?? 0
  const tickUpper = (request.position as { tickUpper?: number })?.tickUpper ?? 0
  if (tickLower >= tickUpper) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'tickLower must be less than tickUpper')
  }

  const amount0Raw = parseAmount((request.amount0 as { amount?: string })?.amount ?? (request.amount0 as string))
  const amount1Raw = parseAmount((request.amount1 as { amount?: string })?.amount ?? (request.amount1 as string))
  if (BigInt(amount0Raw) === 0n && BigInt(amount1Raw) === 0n) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'amount0 and amount1 cannot both be zero')
  }

  const fee = mapFeeToV4(pool.fee)
  const tickSpacing = getTickSpacing(fee)
  const weth = getWrappedNativeAddressByChainIdSync(chainId)
  const addr0 = resolvePoolTokenAddress(chainId, pool.token0)
  const addr1 = resolvePoolTokenAddress(chainId, pool.token1)

  const chain = getChainFromChainId(chainId)
  const { currency0, currency1, swapped } = sortPoolCurrencies(addr0, addr1, weth, chainId)
  let amt0 = amount0Raw
  let amt1 = amount1Raw
  let tickL = tickLower
  let tickU = tickUpper
  if (swapped) {
    [amt0, amt1] = [amt1, amt0]
    const inv = invertTicks(tickLower, tickUpper)
    tickL = inv.tickLower
    tickU = inv.tickUpper
  }

  const poolKey = {
    currency0,
    currency1,
    fee,
    tickSpacing,
    hooks: NATIVE_ADDRESS_FOR_TRADING_API,
  }

  const recipient = request.walletAddress ?? NATIVE_ADDRESS_FOR_TRADING_API
  const deadline =
    request.deadline != null
      ? request.deadline
      : deadlineFromNowUnixSec(DEFAULT_LP_DEADLINE_MINUTES)

  let actions = '0x'
  const params: string[] = []
  const nativeAddr = chain ? getNativeAddress(chain) : NATIVE_ADDRESS_FOR_TRADING_API

  const mintParams = ABI.encode(
    [POOL_KEY_STRUCT, 'int24', 'int24', 'uint128', 'uint128', 'address', 'bytes'],
    [poolKey, tickL, tickU, amt0, amt1, recipient, '0x']
  )
  actions += V4_ACTIONS.MINT_POSITION_FROM_DELTAS.toString(16).padStart(2, '0')
  params.push(mintParams)

  const close0 = ABI.encode(['address'], [currency0])
  actions += V4_ACTIONS.CLOSE_CURRENCY.toString(16).padStart(2, '0')
  params.push(close0)

  const close1 = ABI.encode(['address'], [currency1])
  actions += V4_ACTIONS.CLOSE_CURRENCY.toString(16).padStart(2, '0')
  params.push(close1)

  let value = '0x0'
  if (chain && (isNativeTokenAddress(currency0, chain) || isNativeTokenAddress(currency1, chain))) {
    const sweepParams = ABI.encode(['address', 'address'], [nativeAddr, recipient])
    actions += V4_ACTIONS.SWEEP.toString(16).padStart(2, '0')
    params.push(sweepParams)
    const nativeAmount = isNativeTokenAddress(currency0, chain) ? amt0 : amt1
    value = `0x${BigInt(nativeAmount).toString(16)}`
  }

  const unlockData = encodeUnlockData(actions, params)

  const createTx: TransactionRequest = {
    from: recipient,
    to: pmAddress,
    data: encodeModifyLiquiditiesCall(unlockData, deadline),
    value,
    chainId,
  }

  return {
    requestId: generateRequestId(),
    create: createTx,
    dependentAmount: amt1 !== '0' ? amt1 : undefined,
  }
}

const MODIFY_LIQUIDITIES_ABI = [
  'function modifyLiquidities(bytes unlockData, uint256 deadline) external payable',
]

function encodeModifyLiquiditiesCall(unlockData: string, deadline: number): string {
  const iface = new Contract(NATIVE_ADDRESS_FOR_TRADING_API, MODIFY_LIQUIDITIES_ABI).interface
  return iface.encodeFunctionData('modifyLiquidities', [unlockData, deadline])
}

export async function increaseLPPositionV4(
  request: IncreaseLPPositionRequest
): Promise<IncreaseLPPositionResponse> {
  const chainId = resolveChainId(request)
  const pmAddress = getV4PositionManagerAddress(chainId)
  if (!pmAddress) {
    throw new LPNotImplementedError(
      'CHAIN_NOT_SUPPORTED',
      `V4 LP not supported for chainId ${chainId}`
    )
  }

  const tokenId = request.tokenId
  if (tokenId == null || tokenId < 0) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'tokenId is required for increase')
  }

  const amount0Raw = parseAmount(request.amount0)
  const amount1Raw = parseAmount(request.amount1)
  if (BigInt(amount0Raw) === 0n && BigInt(amount1Raw) === 0n) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'amount0 and amount1 cannot both be zero')
  }

  const pool = getPoolFromPosition(request.position)
  if (!pool) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'position.pool with token0, token1 is required for increase')
  }
  const weth = getWrappedNativeAddressByChainIdSync(chainId)
  const addr0 = resolvePoolTokenAddress(chainId, pool.token0)
  const addr1 = resolvePoolTokenAddress(chainId, pool.token1)
  const chain = getChainFromChainId(chainId)
  const { currency0, currency1, swapped } = sortPoolCurrencies(addr0, addr1, weth, chainId)
  let amt0 = amount0Raw
  let amt1 = amount1Raw
  if (swapped) {[amt0, amt1] = [amt1, amt0]}

  const nativeAddr = chain ? getNativeAddress(chain) : NATIVE_ADDRESS_FOR_TRADING_API
  let actions = '0x'
  const params: string[] = []
  const incrParams = ABI.encode(
    ['uint256', 'uint128', 'uint128', 'bytes'],
    [tokenId, amt0, amt1, '0x']
  )
  actions += V4_ACTIONS.INCREASE_LIQUIDITY_FROM_DELTAS.toString(16).padStart(2, '0')
  params.push(incrParams)
  const close0 = ABI.encode(['address'], [currency0])
  actions += V4_ACTIONS.CLOSE_CURRENCY.toString(16).padStart(2, '0')
  params.push(close0)
  const close1 = ABI.encode(['address'], [currency1])
  actions += V4_ACTIONS.CLOSE_CURRENCY.toString(16).padStart(2, '0')
  params.push(close1)
  let value = '0x0'
  if (chain && (isNativeTokenAddress(currency0, chain) || isNativeTokenAddress(currency1, chain))) {
    const sweepParams = ABI.encode(['address', 'address'], [nativeAddr, request.walletAddress ?? NATIVE_ADDRESS_FOR_TRADING_API])
    actions += V4_ACTIONS.SWEEP.toString(16).padStart(2, '0')
    params.push(sweepParams)
    const nativeAmount = isNativeTokenAddress(currency0, chain) ? amt0 : amt1
    value = `0x${BigInt(nativeAmount).toString(16)}`
  }
  const unlockData = encodeUnlockData(actions, params)

  const deadline =
    request.deadline != null
      ? request.deadline
      : deadlineFromNowUnixSec(DEFAULT_LP_DEADLINE_MINUTES)
  const recipient = request.walletAddress ?? NATIVE_ADDRESS_FOR_TRADING_API

  const increaseTx: TransactionRequest = {
    from: recipient,
    to: pmAddress,
    data: encodeModifyLiquiditiesCall(unlockData, deadline),
    value,
    chainId,
  }

  return {
    requestId: generateRequestId(),
    increase: increaseTx,
    dependentAmount: amt1 !== '0' ? amt1 : undefined,
  }
}

export async function decreaseLPPositionV4(
  request: DecreaseLPPositionRequest
): Promise<DecreaseLPPositionResponse> {
  const chainId = resolveChainId(request)
  const pmAddress = getV4PositionManagerAddress(chainId)
  if (!pmAddress) {
    throw new LPNotImplementedError(
      'CHAIN_NOT_SUPPORTED',
      `V4 LP not supported for chainId ${chainId}`
    )
  }

  const tokenId = request.tokenId
  if (tokenId == null || tokenId < 0) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'tokenId is required for decrease')
  }

  const positionLiquidity = request.positionLiquidity ?? request.poolLiquidity
  if (!positionLiquidity || BigInt(String(positionLiquidity)) === 0n) {
    throw new LPNotImplementedError(
      'INVALID_REQUEST',
      'positionLiquidity is required for V4 decrease'
    )
  }

  const liquidityPct = request.liquidityPercentageToDecrease ?? 1
  const liquidityToBurn = String(
    (BigInt(String(positionLiquidity)) * BigInt(Math.round(liquidityPct * 10000))) / 10000n
  )

  const expected0 = request.expectedTokenOwed0RawAmount ? String(request.expectedTokenOwed0RawAmount) : '0'
  const expected1 = request.expectedTokenOwed1RawAmount ? String(request.expectedTokenOwed1RawAmount) : '0'
  const slippageBps = request.slippageTolerance != null
    ? Math.round(request.slippageTolerance * 100)
    : DEFAULT_SLIPPAGE_BPS
  const mult = BigInt(10000 - slippageBps)

  const pool = getPoolFromPosition(request.position)
  if (!pool) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'position.pool with token0, token1 is required for decrease')
  }
  const weth = getWrappedNativeAddressByChainIdSync(chainId)
  const addr0 = resolvePoolTokenAddress(chainId, pool.token0)
  const addr1 = resolvePoolTokenAddress(chainId, pool.token1)
  const { currency0, currency1, swapped } = sortPoolCurrencies(addr0, addr1, weth, chainId)
  const exp0 = expected0 === '0' ? '0' : String((BigInt(expected0) * mult) / 10000n)
  const exp1 = expected1 === '0' ? '0' : String((BigInt(expected1) * mult) / 10000n)
  const amount0Min = swapped ? exp1 : exp0
  const amount1Min = swapped ? exp0 : exp1

  let actions = '0x'
  const params: string[] = []
  const decrParams = ABI.encode(
    ['uint256', 'uint256', 'uint128', 'uint128', 'bytes'],
    [tokenId, liquidityToBurn, amount0Min, amount1Min, '0x']
  )
  actions += V4_ACTIONS.DECREASE_LIQUIDITY.toString(16).padStart(2, '0')
  params.push(decrParams)

  const close0 = ABI.encode(['address'], [currency0])
  actions += V4_ACTIONS.CLOSE_CURRENCY.toString(16).padStart(2, '0')
  params.push(close0)
  const close1 = ABI.encode(['address'], [currency1])
  actions += V4_ACTIONS.CLOSE_CURRENCY.toString(16).padStart(2, '0')
  params.push(close1)

  const sweep0 = ABI.encode(['address', 'address'], [currency0, request.walletAddress ?? NATIVE_ADDRESS_FOR_TRADING_API])
  actions += V4_ACTIONS.SWEEP.toString(16).padStart(2, '0')
  params.push(sweep0)
  const sweep1 = ABI.encode(['address', 'address'], [currency1, request.walletAddress ?? NATIVE_ADDRESS_FOR_TRADING_API])
  actions += V4_ACTIONS.SWEEP.toString(16).padStart(2, '0')
  params.push(sweep1)

  const unlockData = encodeUnlockData(actions, params)

  const deadline =
    request.deadline != null
      ? request.deadline
      : deadlineFromNowUnixSec(DEFAULT_LP_DEADLINE_MINUTES)
  const recipient = request.walletAddress ?? NATIVE_ADDRESS_FOR_TRADING_API

  const decreaseTx: TransactionRequest = {
    from: recipient,
    to: pmAddress,
    data: encodeModifyLiquiditiesCall(unlockData, deadline),
    value: '0x0',
    chainId,
  }

  return {
    requestId: generateRequestId(),
    decrease: decreaseTx,
  }
}

export async function claimLPFeesV4(_request: ClaimLPFeesRequest): Promise<ClaimLPFeesResponse> {
  throw new LPNotImplementedError(
    'NOT_APPLICABLE',
    'V4 fee claim uses collect/delta flow - use decrease with liquidityPercentageToDecrease to collect fees'
  )
}
