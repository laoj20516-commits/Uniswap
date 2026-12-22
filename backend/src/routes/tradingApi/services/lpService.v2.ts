/**
 * LP Service V2 - Uniswap V2 Liquidity Encoding
 *
 * Uses V2 Router02 for addLiquidity / removeLiquidity.
 * V2 positions are fungible LP tokens; create/increase both use addLiquidity.
 * V2 has no separate claim - fees are collected when removing liquidity.
 */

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
import { getV2RouterAddress } from '../config/lpServiceConfig.js'
import {
  getWrappedNativeAddressByChainIdSync,
  NATIVE_ADDRESS_FOR_TRADING_API,
} from '../../../constants/chainAddresses.js'
import { currencyFromChainIdAndAddress, isNativeCurrency } from '../../../graphql/utils/currencyResolver.js'

const V2_ROUTER_ABI = [
  'function addLiquidity(address tokenA, address tokenB, uint amountADesired, uint amountBDesired, uint amountAMin, uint amountBMin, address to, uint deadline) returns (uint amountA, uint amountB, uint liquidity)',
  'function addLiquidityETH(address token, uint amountTokenDesired, uint amountTokenMin, uint amountETHMin, address to, uint deadline) payable returns (uint amountToken, uint amountETH, uint liquidity)',
  'function removeLiquidity(address tokenA, address tokenB, uint liquidity, uint amountAMin, uint amountBMin, address to, uint deadline) returns (uint amountA, uint amountB)',
  'function removeLiquidityETH(address token, uint liquidity, uint amountTokenMin, uint amountETHMin, address to, uint deadline) returns (uint amountToken, uint amountETH)',
]

const DEFAULT_SLIPPAGE_BPS = 50

/** Resolve pool token address: native → WETH for V2 pools. 先解析为 Currency，再按 isNativeCurrency 精准分支。 */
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

function sortTokenPair(addr0: string, addr1: string): [string, string] {
  const a = addr0.toLowerCase()
  const b = addr1.toLowerCase()
  return a < b ? [addr0, addr1] : [addr1, addr0]
}

function getPoolFromPosition(position: unknown): { token0: string; token1: string } | null {
  if (!position || typeof position !== 'object') {return null}
  const p = position as Record<string, unknown>
  const pool = p.pool ?? p
  if (!pool || typeof pool !== 'object') {return null}
  const po = pool as Record<string, unknown>
  const t0 = po.token0 ?? po.tokenA
  const t1 = po.token1 ?? po.tokenB
  if (typeof t0 !== 'string' || typeof t1 !== 'string') {return null}
  return { token0: t0, token1: t1 }
}

export async function createLPPositionV2(
  request: CreateLPPositionRequest
): Promise<CreateLPPositionResponse> {
  return addLiquidityV2(request, 'create')
}

export async function increaseLPPositionV2(
  request: IncreaseLPPositionRequest
): Promise<IncreaseLPPositionResponse> {
  return addLiquidityV2(request as unknown as CreateLPPositionRequest, 'increase')
}

async function addLiquidityV2(
  request: CreateLPPositionRequest | IncreaseLPPositionRequest,
  mode: 'create' | 'increase'
): Promise<CreateLPPositionResponse | IncreaseLPPositionResponse> {
  if (request.chainId === undefined || request.chainId === null) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'chainId is required (same as frontend request body)')
  }
  const chainId = Number(request.chainId)
  const routerAddress = getV2RouterAddress(chainId)
  if (!routerAddress) {
    throw new LPNotImplementedError(
      'CHAIN_NOT_SUPPORTED',
      `V2 LP not supported for chainId ${chainId}`
    )
  }

  const pool = getPoolFromPosition(request.position)
  if (!pool) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'position.pool with token0, token1 is required')
  }

  const amount0Raw = parseAmount((request.amount0 as { amount?: string })?.amount ?? (request.amount0 as string))
  const amount1Raw = parseAmount((request.amount1 as { amount?: string })?.amount ?? (request.amount1 as string))
  if (BigInt(amount0Raw) === 0n && BigInt(amount1Raw) === 0n) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'amount0 and amount1 cannot both be zero')
  }

  const weth = getWrappedNativeAddressByChainIdSync(chainId)
  const addr0 = resolvePoolTokenAddress(chainId, pool.token0)
  const addr1 = resolvePoolTokenAddress(chainId, pool.token1)
  const [tokenA, tokenB] = sortTokenPair(addr0, addr1)
  const amountARaw = tokenA === addr0 ? amount0Raw : amount1Raw
  const amountBRaw = tokenB === addr1 ? amount1Raw : amount0Raw

  const slippageBps = request.slippageTolerance != null
    ? Math.round(request.slippageTolerance * 100)
    : DEFAULT_SLIPPAGE_BPS
  const mult = BigInt(10000 - slippageBps)
  const amountAMin = amountARaw === '0' ? '0' : String((BigInt(amountARaw) * mult) / 10000n)
  const amountBMin = amountBRaw === '0' ? '0' : String((BigInt(amountBRaw) * mult) / 10000n)

  const deadline =
    request.deadline != null
      ? request.deadline
      : deadlineFromNowUnixSec(DEFAULT_LP_DEADLINE_MINUTES)
  const recipient = request.walletAddress ?? NATIVE_ADDRESS_FOR_TRADING_API

  const iface = new Contract(routerAddress, V2_ROUTER_ABI).interface
  let data: string
  let value = '0x0'

  const isEthA = tokenA.toLowerCase() === weth.toLowerCase()
  const isEthB = tokenB.toLowerCase() === weth.toLowerCase()

  if (isEthA || isEthB) {
    const token = isEthA ? tokenB : tokenA
    const amountTokenDesired = isEthA ? amountBRaw : amountARaw
    const amountTokenMin = isEthA ? amountBMin : amountAMin
    const amountETHMin = isEthA ? amountAMin : amountBMin
    value = isEthA ? `0x${BigInt(amountARaw).toString(16)}` : `0x${BigInt(amountBRaw).toString(16)}`
    data = iface.encodeFunctionData('addLiquidityETH', [
      token,
      amountTokenDesired,
      amountTokenMin,
      amountETHMin,
      recipient,
      deadline,
    ])
  } else {
    data = iface.encodeFunctionData('addLiquidity', [
      tokenA,
      tokenB,
      amountARaw,
      amountBRaw,
      amountAMin,
      amountBMin,
      recipient,
      deadline,
    ])
  }

  const createTx: TransactionRequest = {
    from: recipient,
    to: routerAddress,
    data,
    value,
    chainId,
  }

  if (mode === 'create') {
    return {
      requestId: generateRequestId(),
      create: createTx,
      dependentAmount: amount1Raw !== '0' ? amount1Raw : undefined,
    }
  }
  return {
    requestId: generateRequestId(),
    increase: createTx,
    dependentAmount: amount1Raw !== '0' ? amount1Raw : undefined,
  }
}

export async function decreaseLPPositionV2(
  request: DecreaseLPPositionRequest
): Promise<DecreaseLPPositionResponse> {
  if (request.chainId === undefined || request.chainId === null) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'chainId is required (same as frontend request body)')
  }
  const chainId = Number(request.chainId)
  const routerAddress = getV2RouterAddress(chainId)
  if (!routerAddress) {
    throw new LPNotImplementedError(
      'CHAIN_NOT_SUPPORTED',
      `V2 LP not supported for chainId ${chainId}`
    )
  }

  const pool = getPoolFromPosition(request.position)
  if (!pool) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'position.pool with token0, token1 is required')
  }

  const liquidityRaw = request.positionLiquidity ?? request.poolLiquidity ?? request.liquidity0 ?? request.liquidity1
  const liquidity =
    typeof liquidityRaw === 'string'
      ? liquidityRaw
      : liquidityRaw != null && typeof liquidityRaw === 'object' && 'amount' in liquidityRaw
        ? (liquidityRaw as { amount?: string }).amount
        : undefined
  if (!liquidity || BigInt(String(liquidity)) === 0n) {
    throw new LPNotImplementedError(
      'INVALID_REQUEST',
      'positionLiquidity (V2 LP token amount to burn) is required'
    )
  }

  const expected0 = request.expectedTokenOwed0RawAmount ? String(request.expectedTokenOwed0RawAmount) : '0'
  const expected1 = request.expectedTokenOwed1RawAmount ? String(request.expectedTokenOwed1RawAmount) : '0'
  const slippageBps = request.slippageTolerance != null
    ? Math.round(request.slippageTolerance * 100)
    : DEFAULT_SLIPPAGE_BPS
  const mult = BigInt(10000 - slippageBps)
  const amountAMin = expected0 === '0' ? '0' : String((BigInt(expected0) * mult) / 10000n)
  const amountBMin = expected1 === '0' ? '0' : String((BigInt(expected1) * mult) / 10000n)

  const weth = getWrappedNativeAddressByChainIdSync(chainId)
  const addr0 = resolvePoolTokenAddress(chainId, pool.token0)
  const addr1 = resolvePoolTokenAddress(chainId, pool.token1)
  const [tokenA, tokenB] = sortTokenPair(addr0, addr1)
  const minA = tokenA === addr0 ? amountAMin : amountBMin
  const minB = tokenB === addr1 ? amountBMin : amountAMin

  const deadline =
    request.deadline != null
      ? request.deadline
      : deadlineFromNowUnixSec(DEFAULT_LP_DEADLINE_MINUTES)
  const recipient = request.walletAddress ?? NATIVE_ADDRESS_FOR_TRADING_API

  const iface = new Contract(routerAddress, V2_ROUTER_ABI).interface
  const isEthA = tokenA.toLowerCase() === weth.toLowerCase()
  const isEthB = tokenB.toLowerCase() === weth.toLowerCase()

  let data: string
  if (isEthA || isEthB) {
    const token = isEthA ? tokenB : tokenA
    const amountTokenMin = isEthA ? minB : minA
    const amountETHMin = isEthA ? minA : minB
    data = iface.encodeFunctionData('removeLiquidityETH', [
      token,
      liquidity,
      amountTokenMin,
      amountETHMin,
      recipient,
      deadline,
    ])
  } else {
    data = iface.encodeFunctionData('removeLiquidity', [
      tokenA,
      tokenB,
      liquidity,
      minA,
      minB,
      recipient,
      deadline,
    ])
  }

  const decreaseTx: TransactionRequest = {
    from: recipient,
    to: routerAddress,
    data,
    value: '0x0',
    chainId,
  }

  return {
    requestId: generateRequestId(),
    decrease: decreaseTx,
  }
}

/**
 * V2 has no separate fee claim - fees accrue to the pool and are collected
 * automatically when removing liquidity (decrease). Return empty claim to indicate
 * no transaction is needed.
 */
export async function claimLPFeesV2(_request: ClaimLPFeesRequest): Promise<ClaimLPFeesResponse> {
  return {
    requestId: generateRequestId(),
    claim: undefined,
  }
}
