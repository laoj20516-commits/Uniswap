/**
 * LP Service V4 - Uniswap V4 Position Encoding
 *
 * Uses modifyLiquidities with encoded actions (V4Planner-style).
 * Data source: packages/uniswap-v4-subgraph networks.json
 * Encoding ref: packages/universal-router/test/integration-tests/shared/v4Planner.ts
 */

import { AbiCoder } from '@ethersproject/abi'
import { Contract } from '@ethersproject/contracts'
import { resolveLpDepositAmounts } from './resolveLpDepositAmounts.js'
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
import { getV4PositionManagerAddress, getV4PositionManagerAddresses } from '../config/lpServiceConfig.js'
import {
  getChainFromChainId,
  NATIVE_ADDRESS_FOR_TRADING_API,
} from '../../../constants/chainAddresses.js'
import { isNativeTokenAddress } from '../../../graphql/utils/validation.js'
import { computeV4PoolIdFromPoolKey } from '../../../services/v4PoolKeyUtils.js'
import { fetchV4PoolSlot0FromStateView } from '../../../services/v4PoolStateViewService.js'
import { getRpcProviderByChainIdForQuote } from '../../../utils/rpc.js'
import { getLogger } from '../../../utils/logger.js'
import { prependLpPermit2ToPositionManagerCalldata } from './lpPermit2MulticallEncoding.js'

const POOL_KEY_STRUCT = '(address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks)'

const V4_ACTIONS = {
  INCREASE_LIQUIDITY: 0x00,
  DECREASE_LIQUIDITY: 0x01,
  MINT_POSITION: 0x02,
  INCREASE_LIQUIDITY_FROM_DELTAS: 0x04,
  MINT_POSITION_FROM_DELTAS: 0x05,
  SETTLE_PAIR: 0x0d,
  CLOSE_CURRENCY: 0x12,
  SWEEP: 0x14,
} as const

const ABI = new AbiCoder()

const DEFAULT_SLIPPAGE_BPS = 50

/**
 * When `initialPrice` is set the client is creating a new pool (or seeding first liquidity).
 * Production PositionManager uses multicall(initializePool, modifyLiquidities) — initializePool
 * no-ops if the pool already exists (returns type(int24).max).
 * @see packages/v4-periphery/src/base/PoolInitializer_v4.sol
 */
const POSITION_MANAGER_MULTICALL_ABI = [
  'function initializePool((address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks) key, uint160 sqrtPriceX96) external payable returns (int24)',
  'function modifyLiquidities(bytes unlockData, uint256 deadline) external payable',
  'function multicall(bytes[] data) external payable returns (bytes[])',
] as const

/** V4 Currency native is address(0); Trading API 0xeeee / placeholders map here. */
const V4_NATIVE_CURRENCY = NATIVE_ADDRESS_FOR_TRADING_API

/** Resolve V4 pool currency: native placeholders → address(0). Do not map to WETH. */
function resolveV4PoolCurrency(chainId: number, address: string): string {
  if (!address) {
    return V4_NATIVE_CURRENCY
  }
  const chain = getChainFromChainId(chainId)
  if (chain && isNativeTokenAddress(address, chain)) {
    return V4_NATIVE_CURRENCY
  }
  return address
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

function getPoolFromPosition(position: unknown): {
  token0: string
  token1: string
  fee?: number
  tickSpacing?: number
  hooks?: string
} | null {
  if (!position || typeof position !== 'object') {return null}
  const p = position as Record<string, unknown>
  const pool = p.pool ?? p
  if (!pool || typeof pool !== 'object') {return null}
  const po = pool as Record<string, unknown>
  const t0 = po.token0 ?? po.tokenA
  const t1 = po.token1 ?? po.tokenB
  if (typeof t0 !== 'string' || typeof t1 !== 'string') {return null}
  const hooksRaw = po.hooks
  const hooks =
    typeof hooksRaw === 'string'
      ? hooksRaw
      : Array.isArray(hooksRaw) && typeof (hooksRaw[0] as { address?: string } | undefined)?.address === 'string'
        ? (hooksRaw[0] as { address: string }).address
        : undefined
  return {
    token0: t0,
    token1: t1,
    fee: typeof po.fee === 'number' ? po.fee : undefined,
    tickSpacing: typeof po.tickSpacing === 'number' ? po.tickSpacing : undefined,
    hooks,
  }
}

/** V4 requires currency0 < currency1. Native must be address(0) in the PoolKey. */
function sortV4PoolCurrencies(
  addr0: string,
  addr1: string,
): { currency0: string; currency1: string; swapped: boolean } {
  const needSwap = addr0.toLowerCase() > addr1.toLowerCase()
  return {
    currency0: needSwap ? addr1 : addr0,
    currency1: needSwap ? addr0 : addr1,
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

const POSITION_MANAGER_LIQUIDITY_ABI = [
  'function getPositionLiquidity(uint256 tokenId) view returns (uint128 liquidity)',
] as const

/** On-chain V4 NFT liquidity — authoritative for decrease burn amount. */
export async function fetchV4PositionLiquidityFromPositionManager(
  chainId: number,
  tokenId: number | string,
): Promise<bigint | null> {
  const provider = getRpcProviderByChainIdForQuote(chainId)
  if (!provider) {
    return null
  }
  for (const pmAddress of getV4PositionManagerAddresses(chainId)) {
    try {
      const pm = new Contract(pmAddress, [...POSITION_MANAGER_LIQUIDITY_ABI], provider)
      const liquidity = await pm.getPositionLiquidity(tokenId)
      const value =
        typeof liquidity === 'object' && liquidity !== null && 'toString' in liquidity
          ? BigInt(String((liquidity as { toString: () => string }).toString()))
          : BigInt(String(liquidity))
      if (value > 0n) {
        return value
      }
    } catch (error) {
      getLogger().warn('fetchV4PositionLiquidityFromPositionManager failed', {
        chainId,
        tokenId,
        pmAddress,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
  return null
}

/** Encode (bytes actions, bytes[] params) for modifyLiquidities */
function encodeUnlockData(actions: string, params: string[]): string {
  return ABI.encode(['bytes', 'bytes[]'], [actions, params])
}

export async function createLPPositionV4(
  request: CreateLPPositionRequest
): Promise<CreateLPPositionResponse> {
  const chainId = resolveChainId(request)

  const pool = getPoolFromPosition(request.position)
  if (!pool) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'position.pool with token0, token1 is required')
  }

  const tickLower = (request.position as { tickLower?: number })?.tickLower ?? 0
  const tickUpper = (request.position as { tickUpper?: number })?.tickUpper ?? 0
  if (tickLower >= tickUpper) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'tickLower must be less than tickUpper')
  }

  const { amount0: amount0Raw, amount1: amount1Raw } = resolveLpDepositAmounts(request)
  if (BigInt(amount0Raw) === 0n && BigInt(amount1Raw) === 0n) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'amount0 and amount1 cannot both be zero')
  }

  const fee = mapFeeToV4(pool.fee)
  const tickSpacing =
    typeof pool.tickSpacing === 'number' && pool.tickSpacing > 0 ? pool.tickSpacing : getTickSpacing(fee)
  const addr0 = resolveV4PoolCurrency(chainId, pool.token0)
  const addr1 = resolveV4PoolCurrency(chainId, pool.token1)

  const chain = getChainFromChainId(chainId)
  const { currency0, currency1, swapped } = sortV4PoolCurrencies(addr0, addr1)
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

  const hooks =
    typeof pool.hooks === 'string' && pool.hooks.length > 0 ? pool.hooks : V4_NATIVE_CURRENCY
  const pmAddress = getV4PositionManagerAddress(chainId, hooks)
  if (!pmAddress) {
    throw new LPNotImplementedError(
      'CHAIN_NOT_SUPPORTED',
      `V4 LP not supported for chainId ${chainId}`
    )
  }
  const poolKey = {
    currency0,
    currency1,
    fee,
    tickSpacing,
    hooks,
  }

  const recipient = request.walletAddress ?? V4_NATIVE_CURRENCY
  const deadline =
    request.deadline != null
      ? request.deadline
      : deadlineFromNowUnixSec(DEFAULT_LP_DEADLINE_MINUTES)

  const initialPriceRaw = parseOptionalSqrtPriceX96(
    (request as { initialPrice?: string | number | null }).initialPrice,
  )
  const requestSqrt = parseOptionalSqrtPriceX96(
    (request as { sqrtRatioX96?: string | number | null }).sqrtRatioX96,
  )
  const currentTickRaw = (request as { currentTick?: number | null }).currentTick

  const { TickMath, maxLiquidityForAmounts } = await import('@laotl5342/v3-sdk')
  const JSBI = (await import('jsbi')).default
  const sqrtForLiquidity = await resolveSqrtPriceX96ForV4Liquidity({
    chainId,
    currency0,
    currency1,
    fee,
    tickSpacing,
    hooks,
    requestSqrt: initialPriceRaw ?? requestSqrt,
    currentTick: typeof currentTickRaw === 'number' ? currentTickRaw : null,
    // Create may seed a brand-new pool before StateView has slot0.
    allowMidRangeFallback: initialPriceRaw == null && requestSqrt == null,
  })

  const sqrtRatioAX96 = TickMath.getSqrtRatioAtTick(tickL)
  const sqrtRatioBX96 = TickMath.getSqrtRatioAtTick(tickU)
  const liquidity = maxLiquidityForAmounts(
    JSBI.BigInt(sqrtForLiquidity.toString()),
    sqrtRatioAX96,
    sqrtRatioBX96,
    amt0,
    amt1,
    true,
  ).toString()
  if (liquidity === '0') {
    throw new LPNotImplementedError(
      'INVALID_REQUEST',
      'Computed liquidity is zero for the given amounts and price range',
    )
  }

  // Production path: MINT_POSITION then SETTLE_PAIR (docs PositionManager create pool + liquidity).
  // amount*Max must include slippage headroom — liquidity sizing can need slightly more of one side.
  const slippageBps =
    typeof (request as { slippageTolerance?: number }).slippageTolerance === 'number'
      ? Math.max(0, Math.floor((request as { slippageTolerance: number }).slippageTolerance * 100))
      : DEFAULT_SLIPPAGE_BPS
  const amount0Max = applySlippageBpsUp(amt0, slippageBps)
  const amount1Max = applySlippageBpsUp(amt1, slippageBps)

  let actions = '0x'
  const params: string[] = []
  const mintParams = ABI.encode(
    [POOL_KEY_STRUCT, 'int24', 'int24', 'uint256', 'uint128', 'uint128', 'address', 'bytes'],
    [poolKey, tickL, tickU, liquidity, amount0Max, amount1Max, recipient, '0x'],
  )
  actions += V4_ACTIONS.MINT_POSITION.toString(16).padStart(2, '0')
  params.push(mintParams)

  const settlePair = ABI.encode(['address', 'address'], [currency0, currency1])
  actions += V4_ACTIONS.SETTLE_PAIR.toString(16).padStart(2, '0')
  params.push(settlePair)

  let value = '0x0'
  if (chain && (isNativeTokenAddress(currency0, chain) || isNativeTokenAddress(currency1, chain))) {
    const nativeAmount = isNativeTokenAddress(currency0, chain) ? amount0Max : amount1Max
    value = `0x${BigInt(nativeAmount).toString(16)}`
  }

  const unlockData = encodeUnlockData(actions, params)
  const modifyData = encodeModifyLiquiditiesCall(unlockData, deadline)

  const followOnCalls =
    initialPriceRaw != null
      ? [
          encodeInitializePoolCall({ poolKey, sqrtPriceX96: initialPriceRaw }),
          modifyData,
        ]
      : [modifyData]

  const createData = prependLpPermit2ToPositionManagerCalldata({
    owner: recipient,
    signature: (request as { signature?: string }).signature,
    batchPermitDataValues: (request as { batchPermitData?: { values?: unknown } }).batchPermitData
      ?.values,
    followOnCalls,
  })

  const createTx: TransactionRequest = {
    from: recipient,
    to: pmAddress,
    data: createData,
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

function parseOptionalSqrtPriceX96(raw: string | number | null | undefined): bigint | null {
  if (raw == null || raw === '') {
    return null
  }
  try {
    const value = typeof raw === 'number' ? BigInt(Math.trunc(raw)) : BigInt(String(raw))
    return value > 0n ? value : null
  } catch {
    return null
  }
}

/**
 * Production path for V4 liquidity math.
 *
 * Increase (allowMidRangeFallback=false): live pool price is authoritative —
 * StateView.getSlot0 first, then client sqrt/currentTick. Never invent mid-range.
 *
 * Create (allowMidRangeFallback=true): client `initialPrice` / `sqrtRatioX96` first
 * (seeding a new pool), then StateView, then currentTick, then mid-range last resort.
 */
export async function resolveSqrtPriceX96ForV4Liquidity(args: {
  chainId: number
  currency0: string
  currency1: string
  fee: number
  tickSpacing: number
  hooks: string
  requestSqrt?: bigint | null
  currentTick?: number | null
  allowMidRangeFallback: boolean
}): Promise<bigint> {
  const preferClientSqrtFirst = args.allowMidRangeFallback
  if (preferClientSqrtFirst && args.requestSqrt != null && args.requestSqrt > 0n) {
    return args.requestSqrt
  }

  const poolId = computeV4PoolIdFromPoolKey({
    currency0: args.currency0,
    currency1: args.currency1,
    fee: args.fee,
    tickSpacing: args.tickSpacing,
    hooks: args.hooks,
  })
  const slot0 = await fetchV4PoolSlot0FromStateView(args.chainId, poolId)
  if (slot0?.sqrtPriceX96) {
    const onChain = parseOptionalSqrtPriceX96(slot0.sqrtPriceX96)
    if (onChain != null) {
      return onChain
    }
  }

  if (args.requestSqrt != null && args.requestSqrt > 0n) {
    return args.requestSqrt
  }

  if (typeof args.currentTick === 'number' && Number.isFinite(args.currentTick)) {
    const { TickMath } = await import('@laotl5342/v3-sdk')
    return BigInt(TickMath.getSqrtRatioAtTick(Math.trunc(args.currentTick)).toString())
  }

  if (args.allowMidRangeFallback) {
    const { TickMath } = await import('@laotl5342/v3-sdk')
    // Create-only last resort (tick 0 ≈ 1:1) when seeding a yet-unknown pool price.
    return BigInt(TickMath.getSqrtRatioAtTick(0).toString())
  }

  throw new LPNotImplementedError(
    'INVALID_REQUEST',
    'sqrtRatioX96 (or on-chain pool slot0 / currentTick) is required to compute V4 liquidity',
  )
}

/** Raise raw amount by `slippageBps` (e.g. 50 = 0.50%) for mint max-in checks. */
function applySlippageBpsUp(rawAmount: string, slippageBps: number): string {
  const base = BigInt(rawAmount)
  if (base === 0n || slippageBps <= 0) {
    return rawAmount
  }
  return ((base * BigInt(10_000 + slippageBps)) / 10_000n).toString()
}

function encodeInitializePoolCall(args: {
  poolKey: {
    currency0: string
    currency1: string
    fee: number
    tickSpacing: number
    hooks: string
  }
  sqrtPriceX96: bigint
}): string {
  const iface = new Contract(NATIVE_ADDRESS_FOR_TRADING_API, [...POSITION_MANAGER_MULTICALL_ABI]).interface
  return iface.encodeFunctionData('initializePool', [args.poolKey, args.sqrtPriceX96])
}

export async function increaseLPPositionV4(
  request: IncreaseLPPositionRequest
): Promise<IncreaseLPPositionResponse> {
  const chainId = resolveChainId(request)

  const tokenId = request.tokenId
  if (tokenId == null || tokenId < 0) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'tokenId is required for increase')
  }

  const { amount0: amount0Raw, amount1: amount1Raw } = resolveLpDepositAmounts(request)
  if (BigInt(amount0Raw) === 0n && BigInt(amount1Raw) === 0n) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'amount0 and amount1 cannot both be zero')
  }

  const pool = getPoolFromPosition(request.position)
  if (!pool) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'position.pool with token0, token1 is required for increase')
  }

  const fee = mapFeeToV4(pool.fee)
  const tickSpacing =
    typeof pool.tickSpacing === 'number' && pool.tickSpacing > 0 ? pool.tickSpacing : getTickSpacing(fee)
  const hooks =
    typeof pool.hooks === 'string' && pool.hooks.length > 0 ? pool.hooks : V4_NATIVE_CURRENCY
  const pmAddress = getV4PositionManagerAddress(chainId, hooks)
  if (!pmAddress) {
    throw new LPNotImplementedError(
      'CHAIN_NOT_SUPPORTED',
      `V4 LP not supported for chainId ${chainId}`
    )
  }
  const addr0 = resolveV4PoolCurrency(chainId, pool.token0)
  const addr1 = resolveV4PoolCurrency(chainId, pool.token1)
  const chain = getChainFromChainId(chainId)
  const { currency0, currency1, swapped } = sortV4PoolCurrencies(addr0, addr1)
  let amt0 = amount0Raw
  let amt1 = amount1Raw
  const positionRec = request.position as {
    tickLower?: number
    tickUpper?: number
  } | null
  let tickL = typeof positionRec?.tickLower === 'number' ? positionRec.tickLower : -887220
  let tickU = typeof positionRec?.tickUpper === 'number' ? positionRec.tickUpper : 887220
  if (swapped) {
    [amt0, amt1] = [amt1, amt0]
    const inv = invertTicks(tickL, tickU)
    tickL = inv.tickLower
    tickU = inv.tickUpper
  }

  const requestSqrt = parseOptionalSqrtPriceX96(
    (request as { sqrtRatioX96?: string | number | null }).sqrtRatioX96,
  )
  const currentTickRaw = (request as { currentTick?: number | null }).currentTick
  const { TickMath, maxLiquidityForAmounts } = await import('@laotl5342/v3-sdk')
  const JSBI = (await import('jsbi')).default
  const sqrtForLiquidity = await resolveSqrtPriceX96ForV4Liquidity({
    chainId,
    currency0,
    currency1,
    fee,
    tickSpacing,
    hooks,
    requestSqrt,
    currentTick: typeof currentTickRaw === 'number' ? currentTickRaw : null,
    // Increase must use the live pool price — never invent mid-range liquidity.
    allowMidRangeFallback: false,
  })
  const liquidity = maxLiquidityForAmounts(
    JSBI.BigInt(sqrtForLiquidity.toString()),
    TickMath.getSqrtRatioAtTick(tickL),
    TickMath.getSqrtRatioAtTick(tickU),
    amt0,
    amt1,
    true,
  ).toString()
  if (liquidity === '0') {
    throw new LPNotImplementedError(
      'INVALID_REQUEST',
      'Computed liquidity is zero for the given increase amounts and price range',
    )
  }

  const slippageBps =
    typeof (request as { slippageTolerance?: number }).slippageTolerance === 'number'
      ? Math.max(0, Math.floor((request as { slippageTolerance: number }).slippageTolerance * 100))
      : DEFAULT_SLIPPAGE_BPS
  const amount0Max = applySlippageBpsUp(amt0, slippageBps)
  const amount1Max = applySlippageBpsUp(amt1, slippageBps)

  // Production: INCREASE_LIQUIDITY + SETTLE_PAIR (+ SWEEP for native). FROM_DELTAS is deprecated.
  let actions = '0x'
  const params: string[] = []
  const incrParams = ABI.encode(
    ['uint256', 'uint256', 'uint128', 'uint128', 'bytes'],
    [tokenId, liquidity, amount0Max, amount1Max, '0x'],
  )
  actions += V4_ACTIONS.INCREASE_LIQUIDITY.toString(16).padStart(2, '0')
  params.push(incrParams)

  const settlePair = ABI.encode(['address', 'address'], [currency0, currency1])
  actions += V4_ACTIONS.SETTLE_PAIR.toString(16).padStart(2, '0')
  params.push(settlePair)

  let value = '0x0'
  if (chain && (isNativeTokenAddress(currency0, chain) || isNativeTokenAddress(currency1, chain))) {
    const sweepParams = ABI.encode(
      ['address', 'address'],
      [V4_NATIVE_CURRENCY, request.walletAddress ?? V4_NATIVE_CURRENCY],
    )
    actions += V4_ACTIONS.SWEEP.toString(16).padStart(2, '0')
    params.push(sweepParams)
    const nativeAmount = isNativeTokenAddress(currency0, chain) ? amount0Max : amount1Max
    value = `0x${BigInt(nativeAmount).toString(16)}`
  }
  const unlockData = encodeUnlockData(actions, params)

  const deadline =
    request.deadline != null
      ? request.deadline
      : deadlineFromNowUnixSec(DEFAULT_LP_DEADLINE_MINUTES)
  const recipient = request.walletAddress ?? V4_NATIVE_CURRENCY

  const modifyData = encodeModifyLiquiditiesCall(unlockData, deadline)
  const increaseData = prependLpPermit2ToPositionManagerCalldata({
    owner: recipient,
    signature: (request as { signature?: string }).signature,
    batchPermitDataValues: (request as { batchPermitData?: { values?: unknown } }).batchPermitData
      ?.values,
    followOnCalls: [modifyData],
  })

  const increaseTx: TransactionRequest = {
    from: recipient,
    to: pmAddress,
    data: increaseData,
    value,
    chainId,
  }

  return {
    requestId: generateRequestId(),
    increase: increaseTx,
    dependentAmount: resolveIncreaseDependentAmount(request, amt0, amt1),
  }
}

function resolveIncreaseDependentAmount(
  request: IncreaseLPPositionRequest,
  amt0: string,
  amt1: string,
): string | undefined {
  const independentToken = String((request as { independentToken?: string }).independentToken ?? '')
  if (independentToken === 'TOKEN_1' || independentToken.endsWith('_1')) {
    return amt0 !== '0' ? amt0 : undefined
  }
  return amt1 !== '0' ? amt1 : undefined
}

export async function decreaseLPPositionV4(
  request: DecreaseLPPositionRequest
): Promise<DecreaseLPPositionResponse> {
  const chainId = resolveChainId(request)

  const tokenId = request.tokenId
  if (tokenId == null || tokenId < 0) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'tokenId is required for decrease')
  }

  const liquidityPct = request.liquidityPercentageToDecrease ?? 1
  // Must match V3 contract and client fraction semantics — UI historically sent 0–100 by mistake.
  if (liquidityPct <= 0 || liquidityPct > 1) {
    throw new LPNotImplementedError(
      'INVALID_REQUEST',
      'liquidityPercentageToDecrease must be in (0, 1]',
    )
  }

  // Prefer live PositionManager liquidity — client GetPosition stubs can be stale vs Anvil mint.
  const onChainLiquidity = await fetchV4PositionLiquidityFromPositionManager(chainId, tokenId)
  const positionLiquidityRaw =
    onChainLiquidity != null && onChainLiquidity > 0n
      ? onChainLiquidity.toString()
      : request.positionLiquidity ?? request.poolLiquidity
  if (!positionLiquidityRaw || BigInt(String(positionLiquidityRaw)) === 0n) {
    throw new LPNotImplementedError(
      'INVALID_REQUEST',
      'positionLiquidity is required for V4 decrease',
    )
  }

  const liquidityToBurn = String(
    (BigInt(String(positionLiquidityRaw)) * BigInt(Math.round(liquidityPct * 10000))) / 10000n,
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
  const hooks =
    typeof pool.hooks === 'string' && pool.hooks.length > 0 ? pool.hooks : V4_NATIVE_CURRENCY
  const pmAddress = getV4PositionManagerAddress(chainId, hooks)
  if (!pmAddress) {
    throw new LPNotImplementedError(
      'CHAIN_NOT_SUPPORTED',
      `V4 LP not supported for chainId ${chainId}`
    )
  }
  // V4 native is address(0) — do not map to WETH (mismatched CLOSE_CURRENCY / SWEEP).
  const addr0 = resolveV4PoolCurrency(chainId, pool.token0)
  const addr1 = resolveV4PoolCurrency(chainId, pool.token1)
  const { currency0, currency1, swapped } = sortV4PoolCurrencies(addr0, addr1)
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
