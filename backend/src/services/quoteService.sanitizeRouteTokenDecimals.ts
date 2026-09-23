/**
 * 统一修正 URA Classic route 中 token decimals（单一实现，供 quoteService / routeUtils / AlphaRouter 复用）。
 *
 * - 原生占位（0x0000 / DEFAULT_NATIVE / 链原生地址）：避免 decimals=0 导致限价 executionPrice 异常。
 * - 已知代币（稳定币 + WBTC 等）：与 packages/uniswap tokens.ts 一致，见 getKnownTokenDecimalsByChain。
 * - 写出 wire 时使用官方 routing-api 形态：`TokenInRoute.decimals` 为 string。
 */
import {
  formatTokenInRouteDecimals,
  parseTokenInRouteDecimals,
  type TokenInRouteDecimals,
  type TokenInRouteDecimalsInput,
} from '@uniswap/trading-api-route-types'
import {
  DEFAULT_NATIVE_ADDRESS,
  getChainFromChainId,
  getKnownTokenDecimalsByChain,
  NATIVE_ADDRESS_FOR_TRADING_API,
} from '../constants/chainAddresses.js'
import { DEFAULT_ERC20_DECIMALS } from '../constants/tokenKeys.js'
import { isNativeTokenAddress } from '../graphql/utils/validation.js'
import type { V2PoolInRoute, V3PoolInRoute, V4PoolInRoute } from './quoteService.types.js'

const NATIVE_PLACEHOLDER_LOWER = NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()
const DEFAULT_NATIVE_LOWER = DEFAULT_NATIVE_ADDRESS.toLowerCase()

function normalizeRouteTokenDecimalsRaw(raw: TokenInRouteDecimalsInput | unknown): number {
  try {
    return parseTokenInRouteDecimals(raw as TokenInRouteDecimalsInput)
  } catch {
    return 0
  }
}

function fixRouteTokenDecimals(token: {
  address: string
  symbol: string
  decimals: TokenInRouteDecimals
  chainId: number
}): string {
  const addr = (token.address ?? '').trim()
  const currentDec = normalizeRouteTokenDecimalsRaw(token.decimals)
  const cid =
    typeof token.chainId === 'number' && Number.isFinite(token.chainId)
      ? token.chainId
      : Number(token.chainId)
  const chain = Number.isFinite(cid) ? getChainFromChainId(cid) : null

  let fixed: number
  if (!addr) {
    fixed = currentDec > 0 ? currentDec : DEFAULT_ERC20_DECIMALS
  } else if (chain && isNativeTokenAddress(token.address, chain)) {
    fixed = currentDec > 0 ? currentDec : 18
  } else {
    const addrLower = addr.toLowerCase()
    if (addrLower === NATIVE_PLACEHOLDER_LOWER || addrLower === DEFAULT_NATIVE_LOWER) {
      fixed = currentDec > 0 ? currentDec : 18
    } else {
      const expectedKnown =
        chain && token.address ? getKnownTokenDecimalsByChain(chain, token.address) : undefined
      if (expectedKnown != null) {
        fixed = currentDec === 0 || currentDec !== expectedKnown ? expectedKnown : currentDec
      } else if (currentDec > 0) {
        fixed = currentDec
      } else {
        fixed = DEFAULT_ERC20_DECIMALS
      }
    }
  }
  return formatTokenInRouteDecimals(fixed)
}

export function sanitizeRouteTokenDecimals(
  route: Array<(V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[]>,
): Array<(V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[]> {
  return route.map((hop) =>
    hop.map((h) => {
      if (h.type === 'v3-pool') {
        return {
          ...h,
          tokenIn: { ...h.tokenIn, decimals: fixRouteTokenDecimals(h.tokenIn) },
          tokenOut: { ...h.tokenOut, decimals: fixRouteTokenDecimals(h.tokenOut) },
        }
      }
      if (h.type === 'v2-pool') {
        const v2 = h as V2PoolInRoute
        return {
          ...v2,
          tokenIn: { ...v2.tokenIn, decimals: fixRouteTokenDecimals(v2.tokenIn) },
          tokenOut: { ...v2.tokenOut, decimals: fixRouteTokenDecimals(v2.tokenOut) },
          reserve0: {
            ...v2.reserve0,
            token: { ...v2.reserve0.token, decimals: fixRouteTokenDecimals(v2.reserve0.token) },
          },
          reserve1: {
            ...v2.reserve1,
            token: { ...v2.reserve1.token, decimals: fixRouteTokenDecimals(v2.reserve1.token) },
          },
        }
      }
      if (h.type === 'v4-pool') {
        return {
          ...h,
          tokenIn: { ...h.tokenIn, decimals: fixRouteTokenDecimals(h.tokenIn) },
          tokenOut: { ...h.tokenOut, decimals: fixRouteTokenDecimals(h.tokenOut) },
        }
      }
      return h
    }),
  )
}
