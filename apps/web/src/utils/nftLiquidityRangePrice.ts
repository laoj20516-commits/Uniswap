import type { Currency } from '@uniswap/sdk-core'
import { tickToDecimalStringLikeNftDescriptor } from '@laotl5342/v3-sdk'

/** Mirrors `TokenRatioSortOrder` in `v3-periphery/contracts/libraries/TokenRatioSortOrder.sol`. */
export const TokenRatioSortOrder = {
  NUMERATOR_MOST: 300,
  NUMERATOR_MORE: 200,
  NUMERATOR: 100,
  DENOMINATOR_MOST: -300,
  DENOMINATOR_MORE: -200,
  DENOMINATOR: -100,
} as const

/** Ethereum mainnet — matches `NonfungibleTokenPositionDescriptor` literals (compare lowercase). */
const MAINNET_USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const MAINNET_USDT = '0xdac17f958d2ee523a2206206994597c13d831ec7'
const MAINNET_DAI = '0x6b175474e89094c44da98b954eedeac495271d0f'
const MAINNET_TBTC = '0x8daebade922df735c38c80c7ebd708af50815faa'
const MAINNET_WBTC = '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599'

function poolTokenAddressLower(currency: Currency): string {
  return currency.wrapped.address.toLowerCase()
}

/**
 * Mirrors `NonfungibleTokenPositionDescriptor.tokenRatioPriority` (periphery).
 * @param tokenAddressLower — checksummed or lowercase 0x-prefixed address
 * @param weth9AddressLower — wrapped native for the current chain (matches contract `WETH9` immutable)
 */
export function tokenRatioPriority(
  tokenAddressLower: string,
  chainId: number,
  weth9AddressLower: string,
): number {
  const t = tokenAddressLower.toLowerCase()
  const weth = weth9AddressLower.toLowerCase()
  if (t === weth) {
    return TokenRatioSortOrder.DENOMINATOR
  }
  if (chainId === 1) {
    if (t === MAINNET_USDC) {
      return TokenRatioSortOrder.NUMERATOR_MOST
    }
    if (t === MAINNET_USDT) {
      return TokenRatioSortOrder.NUMERATOR_MORE
    }
    if (t === MAINNET_DAI) {
      return TokenRatioSortOrder.NUMERATOR
    }
    if (t === MAINNET_TBTC) {
      return TokenRatioSortOrder.DENOMINATOR_MORE
    }
    if (t === MAINNET_WBTC) {
      return TokenRatioSortOrder.DENOMINATOR_MOST
    }
  }
  return 0
}

/**
 * Mirrors `NonfungibleTokenPositionDescriptor.flipRatio(token0, token1, chainId)`.
 * Pool `token0` / `token1` are the sorted pair (same as `priceOrdering.base` / `quote` from position UI).
 */
export function computeDescriptorFlipRatio(
  poolToken0: Currency,
  poolToken1: Currency,
  chainId: number,
  weth9AddressLower: string,
): boolean {
  const p0 = tokenRatioPriority(poolTokenAddressLower(poolToken0), chainId, weth9AddressLower)
  const p1 = tokenRatioPriority(poolTokenAddressLower(poolToken1), chainId, weth9AddressLower)
  return p0 > p1
}

/**
 * `NFTDescriptor.tickToDecimalString` `flipRatio` combines:
 * - on-chain **descriptor** orientation (`computeDescriptorFlipRatio`), and
 * - UI **pricesInverted** (user toggle swaps base/quote vs token0/token1 display).
 *
 * Same boolean XOR as matching “invert sqrt” when toggling display on top of NFT defaults:
 * `effective = contractFlip !== pricesInverted`.
 */
export function computeEffectiveNftTickFlipRatio(
  chainId: number | undefined,
  poolToken0: Currency | undefined,
  poolToken1: Currency | undefined,
  weth9AddressLower: string | undefined,
  pricesInverted: boolean,
): boolean {
  if (
    chainId == null ||
    poolToken0 == null ||
    poolToken1 == null ||
    weth9AddressLower == null ||
    weth9AddressLower === ''
  ) {
    return pricesInverted
  }
  const contractFlip = computeDescriptorFlipRatio(poolToken0, poolToken1, chainId, weth9AddressLower)
  return contractFlip !== pricesInverted
}

/** Parse subgraph / API tick strings to int ticks (int24 range). */
export function parsePositionTick(tick: string | undefined): number | undefined {
  if (tick === undefined || tick === '') {
    return undefined
  }
  const n = Number(tick)
  if (!Number.isFinite(n)) {
    return undefined
  }
  return Math.trunc(n)
}

/**
 * Liquidity range bound string aligned with `NFTDescriptor.tickToDecimalString`
 * (5 significant figures; pass `effectiveTickFlipRatio` from {@link computeEffectiveNftTickFlipRatio}).
 */
export function formatLiquidityRangeBoundPriceNft(options: {
  tick: number
  tickSpacing: number
  base: Currency
  quote: Currency
  effectiveTickFlipRatio: boolean
}): string {
  const { tick, tickSpacing, base, quote, effectiveTickFlipRatio } = options
  return tickToDecimalStringLikeNftDescriptor(
    tick,
    tickSpacing,
    base.decimals,
    quote.decimals,
    effectiveTickFlipRatio,
  )
}
