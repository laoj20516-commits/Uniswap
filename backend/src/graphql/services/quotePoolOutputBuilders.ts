import { safeToNumber } from '../../services/math-helpers/index.js'
import type { PoolInfo, V2PairFromSubgraph } from '../../services/quoteService.types.js'
import { UNKNOWN_TOKEN_SYMBOL } from '../utils/validation.js'
import { applyApiNativeDisplayForWrappedNative, resolveTokenDisplayInfo } from './tokenDisplayResolver.js'

type QuotePoolTokenInput = {
  id: string
  symbol?: string | null
  name?: string | null
  decimals?: string | number | null
  priceUSD?: string | number | null
}

type BuildPoolInfoInput = {
  id: string
  chainId: number
  poolAddress?: string
  token0: QuotePoolTokenInput
  token1: QuotePoolTokenInput
  feeTier?: string | number | null
  liquidity: string
  sqrtPrice: string
  tick: string
  token0Price: string
  token1Price: string
  totalValueLockedUSD: string
}

type BuildV2PairOutputInput = {
  id: string
  chainId: number
  token0: QuotePoolTokenInput
  token1: QuotePoolTokenInput
  reserve0: string
  reserve1: string
  reserveUSD?: string
  totalSupply?: string
}

export function normalizeQuoteFeeTier(feeTier: string | number | null | undefined): string {
  if (!feeTier) {return '3000'}
  const num = typeof feeTier === 'number' ? feeTier : parseFloat(String(feeTier))
  if (isNaN(num) || !isFinite(num)) {return '3000'}
  if (num < 1) {
    const result = num * 10000
    return isNaN(result) || !isFinite(result) ? '3000' : String(Math.round(result))
  }
  return String(Math.round(num))
}

function buildQuotePoolTokenInfo(input: QuotePoolTokenInput, chainId: number): PoolInfo['token0'] {
  const display = resolveTokenDisplayInfo(input.id, input.symbol, input.name, chainId)
  const api = applyApiNativeDisplayForWrappedNative(chainId, input.id, display)
  return {
    id: api.id,
    symbol: api.symbol || UNKNOWN_TOKEN_SYMBOL,
    name: api.name || 'Unknown Token',
    decimals: safeToNumber(input.decimals, 18),
    priceUSD: input.priceUSD !== undefined && input.priceUSD !== null ? String(input.priceUSD) : '0',
  }
}

function buildQuoteV2PairTokenInfo(
  input: QuotePoolTokenInput,
  chainId: number
): V2PairFromSubgraph['token0'] {
  const display = resolveTokenDisplayInfo(input.id, input.symbol, input.name, chainId)
  const api = applyApiNativeDisplayForWrappedNative(chainId, input.id, display)
  return {
    id: api.id,
    symbol: api.symbol || UNKNOWN_TOKEN_SYMBOL,
    name: api.name || 'Unknown Token',
    decimals: String(safeToNumber(input.decimals, 18)),
  }
}

export function buildQuotePoolInfo(input: BuildPoolInfoInput): PoolInfo {
  return {
    id: input.id,
    ...(input.poolAddress ? { poolAddress: input.poolAddress } : {}),
    token0: buildQuotePoolTokenInfo(input.token0, input.chainId),
    token1: buildQuotePoolTokenInfo(input.token1, input.chainId),
    feeTier: normalizeQuoteFeeTier(input.feeTier),
    liquidity: input.liquidity,
    sqrtPrice: input.sqrtPrice,
    tick: input.tick,
    token0Price: input.token0Price,
    token1Price: input.token1Price,
    totalValueLockedUSD: input.totalValueLockedUSD,
  }
}

export function buildQuoteV2PairOutput(input: BuildV2PairOutputInput): V2PairFromSubgraph {
  return {
    id: input.id,
    reserve0: input.reserve0,
    reserve1: input.reserve1,
    ...(input.reserveUSD !== undefined ? { reserveUSD: input.reserveUSD } : {}),
    ...(input.totalSupply !== undefined ? { totalSupply: input.totalSupply } : {}),
    token0: buildQuoteV2PairTokenInfo(input.token0, input.chainId),
    token1: buildQuoteV2PairTokenInfo(input.token1, input.chainId),
  }
}
