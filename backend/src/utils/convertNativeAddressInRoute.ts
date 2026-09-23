/**
 * Normalise native tokens in a quote route to the chain's **wrapped** native (WETH/WPOL/…) for Trading API response.
 *
 * 与前端约定一致（packages/uniswap + @laotl5342/v2-sdk、v3-sdk、router-sdk）：
 * - 请求：前端 getTokenAddressForApi(native) 使用 NATIVE_ADDRESS_FOR_TRADING_API (0x0000)。
 * - 响应：route 池子内 native 必须用 **wrapped** 地址（WETH/WPOL/WBNB/…），因 V2/V3 Route 构造函数要求
 *   pools[0].involvesToken(route.input.wrapped)；若返回 0xeeee，前端解析为 Token(0xeeee)，池子不包含 WETH，触发 Invariant failed: INPUT。
 * 因此 route 中池子的 tokenIn/tokenOut、reserve0/reserve1.token 如是原生，统一替换为该链 wrapped 的 address/symbol/decimals。
 * 数据源：先用 currencyFromChainIdAndAddress 解析 sdk Currency，再用 isNativeCurrency 判断并取 currency.wrapped 回写。
 *
 * Token shape matches official `@uniswap/trading-api-route-types` `TokenInRoute` (`decimals: string`).
 */

import { formatTokenInRouteDecimals, type TokenInRoute } from '@uniswap/trading-api-route-types'
import { getChainFromChainId } from '../constants/chainAddresses.js'
import { currencyFromChainIdAndAddress, isNativeCurrency } from '../graphql/utils/currencyResolver.js'

/**
 * Minimal token fields this helper reads/writes — official wire `decimals: string`.
 */
interface TokenInRouteMinimal {
  address?: string
  chainId?: number
  symbol?: string
  decimals?: TokenInRoute['decimals']
  buyFeeBps?: string
  sellFeeBps?: string
}

/**
 * Route pool minimal shape; V2/V3/V4 `TradingApiRoutePool` is assignable.
 */
interface PoolLikeMinimal {
  tokenIn?: TokenInRouteMinimal
  tokenOut?: TokenInRouteMinimal
  reserve0?: { token?: TokenInRouteMinimal; quotient?: string }
  reserve1?: { token?: TokenInRouteMinimal; quotient?: string }
}

/**
 * 将 route 池子中的原生代币统一为该链的 **wrapped** 代币（WETH/WPOL/…），以满足前端 V2/V3 Route 的 invariant。
 * 保留 token 上其他字段（如 buyFeeBps、sellFeeBps）不变。
 * Wrapped `decimals` are written as official wire strings.
 *
 * @param route - 二维数组，每项为一段 path 的 pool 列表（V2/V3 形状，与 quoteService V2PoolInRoute/V3PoolInRoute 一致）
 * @param chainId - 链 ID（同链 quote 时整条 route 共用）
 * @returns 新 route，池子内原生 token 已替换为该链 wrapped 地址与 symbol/decimals
 */
export function convertNativeAddressesInRoute<T extends PoolLikeMinimal>(
  route: Array<Array<T>>,
  chainId: number
): Array<Array<T>> {
  try {
    const chain = getChainFromChainId(chainId)
    if (!chain) {return route}

    const toWrappedNativeInRoute = (token: TokenInRouteMinimal | undefined): TokenInRouteMinimal | undefined => {
      if (!token || token.chainId == null) {return token}
      const tokenChainId = token.chainId
      const tokenChain = getChainFromChainId(tokenChainId)
      const currency = tokenChain ? currencyFromChainIdAndAddress(tokenChainId, token.address ?? undefined) : null
      if (!tokenChain || currency === null || !isNativeCurrency(currency)) {return token}
      const wrapped = currency.wrapped
      return {
        ...token,
        address: wrapped.address,
        symbol: wrapped.symbol,
        decimals: formatTokenInRouteDecimals(wrapped.decimals),
      }
    }

    return route.map((path) =>
      path.map((pool) => {
        const converted = { ...pool } as T

        if (pool.tokenIn) {
          (converted as PoolLikeMinimal).tokenIn = toWrappedNativeInRoute(pool.tokenIn) ?? pool.tokenIn
        }
        if (pool.tokenOut) {
          (converted as PoolLikeMinimal).tokenOut = toWrappedNativeInRoute(pool.tokenOut) ?? pool.tokenOut
        }
        if (pool.reserve0?.token) {
          const r0 = pool.reserve0.token
          const out = toWrappedNativeInRoute(r0)
          ;(converted as PoolLikeMinimal).reserve0 = {
            ...pool.reserve0,
            token: out ?? r0,
          }
        }
        if (pool.reserve1?.token) {
          const r1 = pool.reserve1.token
          const out = toWrappedNativeInRoute(r1)
          ;(converted as PoolLikeMinimal).reserve1 = {
            ...pool.reserve1,
            token: out ?? r1,
          }
        }

        return converted
      })
    )
  } catch {
    return route
  }
}
