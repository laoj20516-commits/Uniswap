/**
 * LP Service V3 - Uniswap V3 Position Encoding
 *
 * Uses @laotl5342/v3-sdk NonfungiblePositionManager to encode mint/increase/decrease/collect calldata.
 * Token decimals: Uses actual decimals from getTokenInfo (local + RPC) for accurate USDC/USDT etc.
 * Native tokens: 0x0000/DEFAULT_NATIVE_ADDRESS are resolved to WETH (V3 pools use wrapped native on-chain).
 */

import { createHash } from 'node:crypto'
import { Token, Percent } from '@laotl5342/sdk-core'
import { FeeAmount } from '@laotl5342/v3-sdk'
import { Pool, Position, NonfungiblePositionManager } from '@laotl5342/v3-sdk'
import { getNPMAddress } from '../config/lpServiceConfig.js'
import { CurrencyAmount } from '@laotl5342/sdk-core'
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
import { getTokenInfo } from '../../../services/quoteService.blockchain.js'
import { getTickAtSqrtRatioX96Safe } from '../../../services/quoteService.calculations.js'
import {
  getWrappedNativeAddressByChainIdSync,
  NATIVE_ADDRESS_FOR_TRADING_API,
} from '../../../constants/chainAddresses.js'
import { currencyFromChainIdAndAddress, isNativeCurrency } from '../../../graphql/utils/currencyResolver.js'

const DEFAULT_DECIMALS = 18

/** V3 Pool 要求 tick 与 sqrtRatioX96 满足 PRICE_BOUNDS；一律从 sqrt 推导，忽略请求里可能过期的 currentTick。 */
function requireTickCurrentFromSqrtRatioX96(sqrtRatioX96: string): number {
  const tick = getTickAtSqrtRatioX96Safe(sqrtRatioX96)
  if (tick === null) {
    throw new LPNotImplementedError(
      'INVALID_REQUEST',
      'Invalid sqrtRatioX96: cannot derive tick for V3 Pool (must satisfy v3-sdk PRICE_BOUNDS)'
    )
  }
  return tick
}

/** Resolve pool token address: native → WETH for V3 pools. 先解析为 Currency，再按 isNativeCurrency 精准分支。 */
function resolvePoolTokenAddress(chainId: number, address: string): string {
  if (!address) {return getWrappedNativeAddressByChainIdSync(chainId)}
  const currency = currencyFromChainIdAndAddress(chainId, address)
  if (currency !== null && isNativeCurrency(currency)) {
    return getWrappedNativeAddressByChainIdSync(chainId)
  }
  return address
}

async function getTokenDecimals(chainId: number, tokenAddress: string): Promise<number> {
  try {
    const info = await getTokenInfo(tokenAddress, chainId)
    return info.decimals ?? DEFAULT_DECIMALS
  } catch {
    return DEFAULT_DECIMALS
  }
}

async function createTokenWithDecimals(
  chainId: number,
  address: string,
  checksumAddr: string
): Promise<Token> {
  const decimals = await getTokenDecimals(chainId, address)
  return new Token(chainId, checksumAddr, decimals, undefined, undefined, true)
}
const DEFAULT_SLIPPAGE_BPS = 50 // 0.5%

function toChecksumAddress(addr: string): string {
  const a = addr.replace(/^0x/i, '').toLowerCase()
  if (a.length !== 40) {return addr}
  const hash = createHash('sha256').update(a).digest('hex')
  let result = '0x'
  for (let i = 0; i < 40; i++) {
    result += parseInt(hash[i], 16) >= 8 ? a[i].toUpperCase() : a[i]
  }
  return result
}

function mapFeeToFeeAmount(fee?: number): FeeAmount {
  if (fee == null) {return FeeAmount.MEDIUM}
  if (fee <= 100) {return FeeAmount.LOWEST}
  if (fee <= 500) {return FeeAmount.LOW}
  if (fee <= 3000) {return FeeAmount.MEDIUM}
  return FeeAmount.HIGH
}

function parseAmount(amount: string | { amount?: string } | undefined): string {
  if (amount == null) {return '0'}
  const s = typeof amount === 'string' ? amount : amount?.amount
  if (!s || s === '0') {return '0'}
  try {
    return String(BigInt(s))
  } catch {
    return '0'
  }
}

function isZeroAmount(amount: string): boolean {
  return !amount || amount === '0'
}

export async function createLPPositionV3(
  request: CreateLPPositionRequest
): Promise<CreateLPPositionResponse> {
  if (request.chainId === undefined || request.chainId === null) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'chainId is required (same as frontend request body)')
  }
  const chainId = Number(request.chainId)
  const npmAddress = getNPMAddress(chainId)
  if (!npmAddress) {
    throw new LPNotImplementedError(
      'CHAIN_NOT_SUPPORTED',
      `V3 LP not supported for chainId ${chainId}. NPM address not configured.`
    )
  }

  const position = request.position
  if (!position?.pool) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'position.pool is required')
  }
  const pool = position.pool as { token0: string; token1: string; fee?: number }
  const tickLower = position.tickLower ?? 0
  const tickUpper = position.tickUpper ?? 0
  if (tickLower >= tickUpper) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'tickLower must be less than tickUpper')
  }

  const amount0Raw = parseAmount((request.amount0 as { amount?: string })?.amount ?? (request.amount0 as string))
  const amount1Raw = parseAmount((request.amount1 as { amount?: string })?.amount ?? (request.amount1 as string))
  if (BigInt(amount0Raw) === 0n && BigInt(amount1Raw) === 0n) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'amount0 and amount1 cannot both be zero')
  }

  const feeAmount = mapFeeToFeeAmount(pool.fee)
  const addr0 = resolvePoolTokenAddress(chainId, pool.token0)
  const addr1 = resolvePoolTokenAddress(chainId, pool.token1)
  const [token0, token1] = await Promise.all([
    createTokenWithDecimals(chainId, addr0, toChecksumAddress(addr0)),
    createTokenWithDecimals(chainId, addr1, toChecksumAddress(addr1)),
  ])

  const sqrtRatioX96 = request.sqrtRatioX96
    ? String(request.sqrtRatioX96)
    : '79228162514264337593543950336' // 1:1 approx
  const liquidity = request.poolLiquidity ? String(request.poolLiquidity) : '0'
  const tickCurrent = requireTickCurrentFromSqrtRatioX96(sqrtRatioX96)

  const v3Pool = new Pool(
    token0,
    token1,
    feeAmount,
    sqrtRatioX96,
    liquidity,
    tickCurrent
  )

  const v3Position = Position.fromAmounts({
    pool: v3Pool,
    tickLower,
    tickUpper,
    amount0: amount0Raw,
    amount1: amount1Raw,
    useFullPrecision: false,
  })

  const slippageBps = request.slippageTolerance != null
    ? Math.round(request.slippageTolerance * 100)
    : DEFAULT_SLIPPAGE_BPS
  const slippage = new Percent(slippageBps, 10000)
  const deadline =
    request.deadline != null
      ? request.deadline
      : deadlineFromNowUnixSec(DEFAULT_LP_DEADLINE_MINUTES)

  const recipient = request.walletAddress ?? NATIVE_ADDRESS_FOR_TRADING_API
  const createPool = true

  const params = NonfungiblePositionManager.addCallParameters(v3Position, {
    recipient,
    slippageTolerance: slippage,
    deadline,
    createPool,
  })

  const createTx: TransactionRequest = {
    from: recipient,
    to: npmAddress,
    data: params.calldata,
    value: params.value ?? '0x0',
    chainId,
  }

  const requestId = generateRequestId()
  const dependentAmountStr = amount1Raw !== '0' ? amount1Raw : undefined

  return {
    requestId,
    create: createTx,
    dependentAmount: dependentAmountStr,
    poolLiquidity: request.poolLiquidity,
    currentTick: request.currentTick,
    sqrtRatioX96: request.sqrtRatioX96,
  }
}

export async function increaseLPPositionV3(
  request: IncreaseLPPositionRequest
): Promise<IncreaseLPPositionResponse> {
  if (request.chainId === undefined || request.chainId === null) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'chainId is required (same as frontend request body)')
  }
  const chainId = Number(request.chainId)
  const npmAddress = getNPMAddress(chainId)
  if (!npmAddress) {
    throw new LPNotImplementedError(
      'CHAIN_NOT_SUPPORTED',
      `V3 LP not supported for chainId ${chainId}. NPM address not configured.`
    )
  }

  const tokenId = request.tokenId
  if (tokenId == null || tokenId < 0) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'tokenId is required for increase')
  }

  const position = request.position
  if (!position?.pool) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'position.pool is required')
  }
  const pool = position.pool as { token0: string; token1: string; fee?: number }
  const tickLower = position.tickLower ?? 0
  const tickUpper = position.tickUpper ?? 0

  const amount0Raw = parseAmount(request.amount0)
  const amount1Raw = parseAmount(request.amount1)
  if (isZeroAmount(amount0Raw) && isZeroAmount(amount1Raw)) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'amount0 and amount1 cannot both be zero')
  }

  const feeAmount = mapFeeToFeeAmount(pool.fee)
  const addr0 = resolvePoolTokenAddress(chainId, pool.token0)
  const addr1 = resolvePoolTokenAddress(chainId, pool.token1)
  const [token0, token1] = await Promise.all([
    createTokenWithDecimals(chainId, addr0, toChecksumAddress(addr0)),
    createTokenWithDecimals(chainId, addr1, toChecksumAddress(addr1)),
  ])

  const sqrtRatioX96 = request.sqrtRatioX96 ? String(request.sqrtRatioX96) : '79228162514264337593543950336'
  const liquidity = request.poolLiquidity ? String(request.poolLiquidity) : '0'
  const tickCurrent = requireTickCurrentFromSqrtRatioX96(sqrtRatioX96)

  const v3Pool = new Pool(token0, token1, feeAmount, sqrtRatioX96, liquidity, tickCurrent)
  const v3Position = Position.fromAmounts({
    pool: v3Pool,
    tickLower,
    tickUpper,
    amount0: amount0Raw,
    amount1: amount1Raw,
    useFullPrecision: false,
  })

  const slippageBps = request.slippageTolerance != null ? Math.round(request.slippageTolerance * 100) : DEFAULT_SLIPPAGE_BPS
  const slippage = new Percent(slippageBps, 10000)
  const deadline =
    request.deadline != null
      ? request.deadline
      : deadlineFromNowUnixSec(DEFAULT_LP_DEADLINE_MINUTES)

  const params = NonfungiblePositionManager.addCallParameters(v3Position, {
    tokenId,
    slippageTolerance: slippage,
    deadline,
  })

  const walletAddr = request.walletAddress ?? NATIVE_ADDRESS_FOR_TRADING_API
  const increaseTx: TransactionRequest = {
    from: walletAddr,
    to: npmAddress,
    data: params.calldata,
    value: params.value ?? '0x0',
    chainId,
  }

  const depAmount = request.amount1
    ? (typeof request.amount1 === 'object' ? (request.amount1 as { amount?: string }).amount : String(request.amount1))
    : undefined
  return {
    requestId: (request as { requestId?: string }).requestId ?? generateRequestId(),
    increase: increaseTx,
    dependentAmount: depAmount,
  }
}

export async function decreaseLPPositionV3(
  request: DecreaseLPPositionRequest
): Promise<DecreaseLPPositionResponse> {
  if (request.chainId === undefined || request.chainId === null) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'chainId is required (same as frontend request body)')
  }
  const chainId = Number(request.chainId)
  const npmAddress = getNPMAddress(chainId)
  if (!npmAddress) {
    throw new LPNotImplementedError(
      'CHAIN_NOT_SUPPORTED',
      `V3 LP not supported for chainId ${chainId}. NPM address not configured.`
    )
  }

  const tokenId = request.tokenId
  if (tokenId == null || tokenId < 0) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'tokenId is required for decrease')
  }

  const position = request.position
  if (!position?.pool) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'position.pool is required')
  }
  const pool = position.pool as { token0: string; token1: string; fee?: number }
  const tickLower = position.tickLower ?? 0
  const tickUpper = position.tickUpper ?? 0

  const positionLiquidity = request.positionLiquidity ?? request.poolLiquidity
  if (!positionLiquidity || BigInt(String(positionLiquidity)) === 0n) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'positionLiquidity or poolLiquidity is required')
  }

  const liquidityPct = request.liquidityPercentageToDecrease ?? 1
  if (liquidityPct <= 0 || liquidityPct > 1) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'liquidityPercentageToDecrease must be in (0, 1]')
  }

  const feeAmount = mapFeeToFeeAmount(pool.fee)
  const addr0 = resolvePoolTokenAddress(chainId, pool.token0)
  const addr1 = resolvePoolTokenAddress(chainId, pool.token1)
  const [token0, token1] = await Promise.all([
    createTokenWithDecimals(chainId, addr0, toChecksumAddress(addr0)),
    createTokenWithDecimals(chainId, addr1, toChecksumAddress(addr1)),
  ])

  const sqrtRatioX96 = request.sqrtRatioX96 ? String(request.sqrtRatioX96) : '79228162514264337593543950336'
  const liquidity = request.poolLiquidity ? String(request.poolLiquidity) : '0'
  const tickCurrent = requireTickCurrentFromSqrtRatioX96(sqrtRatioX96)

  const v3Pool = new Pool(token0, token1, feeAmount, sqrtRatioX96, liquidity, tickCurrent)
  const v3Position = new Position({
    pool: v3Pool,
    tickLower,
    tickUpper,
    liquidity: positionLiquidity,
  })

  const slippageBps = request.slippageTolerance != null ? Math.round(request.slippageTolerance * 100) : DEFAULT_SLIPPAGE_BPS
  const slippage = new Percent(slippageBps, 10000)
  const deadline =
    request.deadline != null ? request.deadline : deadlineFromNowUnixSec(DEFAULT_LP_DEADLINE_MINUTES)
  const recipient = request.walletAddress ?? NATIVE_ADDRESS_FOR_TRADING_API

  const expected0 = request.expectedTokenOwed0RawAmount ? String(request.expectedTokenOwed0RawAmount) : '0'
  const expected1 = request.expectedTokenOwed1RawAmount ? String(request.expectedTokenOwed1RawAmount) : '0'

  const params = NonfungiblePositionManager.removeCallParameters(v3Position, {
    tokenId,
    liquidityPercentage: new Percent(Math.round(liquidityPct * 10000), 10000),
    slippageTolerance: slippage,
    deadline,
    burnToken: liquidityPct >= 1,
    collectOptions: {
      expectedCurrencyOwed0: CurrencyAmount.fromRawAmount(token0, expected0),
      expectedCurrencyOwed1: CurrencyAmount.fromRawAmount(token1, expected1),
      recipient,
    },
  })

  const decreaseTx: TransactionRequest = {
    from: recipient,
    to: npmAddress,
    data: params.calldata,
    value: params.value ?? '0x0',
    chainId,
  }

  return {
    requestId: (request as { requestId?: string }).requestId ?? generateRequestId(),
    decrease: decreaseTx,
    poolLiquidity: request.poolLiquidity,
    currentTick: request.currentTick,
    sqrtRatioX96: request.sqrtRatioX96,
  }
}

export async function claimLPFeesV3(request: ClaimLPFeesRequest): Promise<ClaimLPFeesResponse> {
  if (request.chainId === undefined || request.chainId === null) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'chainId is required (same as frontend request body)')
  }
  const chainId = Number(request.chainId)
  const npmAddress = getNPMAddress(chainId)
  if (!npmAddress) {
    throw new LPNotImplementedError(
      'CHAIN_NOT_SUPPORTED',
      `V3 LP not supported for chainId ${chainId}. NPM address not configured.`
    )
  }

  const tokenId = request.tokenId
  if (tokenId == null || tokenId < 0) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'tokenId is required for claim')
  }

  const position = request.position
  if (!position?.pool) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'position.pool is required for claim (to resolve token addresses)')
  }
  const pool = position.pool as { token0: string; token1: string; fee?: number }

  const addr0 = resolvePoolTokenAddress(chainId, pool.token0)
  const addr1 = resolvePoolTokenAddress(chainId, pool.token1)
  const [token0, token1] = await Promise.all([
    createTokenWithDecimals(chainId, addr0, toChecksumAddress(addr0)),
    createTokenWithDecimals(chainId, addr1, toChecksumAddress(addr1)),
  ])

  const expected0 = request.expectedTokenOwed0RawAmount ? String(request.expectedTokenOwed0RawAmount) : '0'
  const expected1 = request.expectedTokenOwed1RawAmount ? String(request.expectedTokenOwed1RawAmount) : '0'
  const recipient = request.walletAddress ?? NATIVE_ADDRESS_FOR_TRADING_API

  const params = NonfungiblePositionManager.collectCallParameters({
    tokenId,
    expectedCurrencyOwed0: CurrencyAmount.fromRawAmount(token0, expected0),
    expectedCurrencyOwed1: CurrencyAmount.fromRawAmount(token1, expected1),
    recipient,
  })

  const claimTx: TransactionRequest = {
    from: recipient,
    to: npmAddress,
    data: params.calldata,
    value: params.value ?? '0x0',
    chainId,
  }

  return {
    requestId: (request as { requestId?: string }).requestId ?? generateRequestId(),
    claim: claimTx,
  }
}
