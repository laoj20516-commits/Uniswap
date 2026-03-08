/**
 * Convert native tokens in a quote route to wrapped native token (WETH/WMATIC etc.) for Trading API response.
 *
 * 与前端完全一致（packages/uniswap/src/features/transactions/swap/utils/tradingApi.ts）：
 * - 前端 parseTokenApi(token) 在 token.address === NATIVE_ADDRESS_FOR_TRADING_API (0x0000...) 时抛
 *   "Cannot parse native currency as an erc20 Token"，V2/V3 的 parseV2PairApi/parseV3PoolApi 均走 parseTokenApi。
 * - 因此后端 CLASSIC 响应的 route 中不得返回 0x0000... 或 DEFAULT_NATIVE_ADDRESS，必须统一替换为该链 WETH 的
 *   address/symbol/decimals，以便前端按 ERC20 解析。V4 前端虽可接受 0x0000...，为统一格式此处也转为 WETH。
 *
 * 数据源：native 判断用 AddressValidator.isNative（即 isNativeTokenAddress，与 validation/currencyForPools 一致），
 * wrapped 信息用 chainAddresses.getWrappedNativeTokenInfoForRoute(chainId)。
 */

import { getChainFromChainId, getWrappedNativeTokenInfoForRoute } from '../constants/chainAddresses.js'
import { currencyFromChainIdAndAddress, isNativeCurrency } from '../graphql/utils/currencyResolver.js'

/**
 * Route 中 token 的最小形状（仅本函数读写字段）。
 * 与前端 TokenInRoute 一致；不要求索引签名，以便 V2PoolInRoute/V3PoolInRoute 可直接传入。
 */
interface TokenInRouteMinimal {
  address?: string
  chainId?: number
  symbol?: string
  decimals?: number
  buyFeeBps?: string
  sellFeeBps?: string
}

/**
 * Route 中 pool 的最小形状（仅本函数读写字段）；不要求索引签名，与 quoteService V2PoolInRoute/V3PoolInRoute 兼容。
 */
interface PoolLikeMinimal {
  tokenIn?: TokenInRouteMinimal
  tokenOut?: TokenInRouteMinimal
  reserve0?: { token?: TokenInRouteMinimal; quotient?: string }
  reserve1?: { token?: TokenInRouteMinimal; quotient?: string }
}

/**
 * 将 route 中的原生代币替换为包装代币的完整信息（address、symbol、decimals），以便前端 parseTokenApi 按 ERC20 解析。
 * 保留 token 上其他字段（如 buyFeeBps、sellFeeBps）不变。
 *
 * @param route - 二维数组，每项为一段 path 的 pool 列表（V2/V3 形状，与 quoteService.types V2PoolInRoute/V3PoolInRoute 一致）
 * @param chainId - 链 ID（同链 quote 时整条 route 共用）
 * @returns 新 route，原生 token 已替换为 wrapped 信息
 */
export function convertNativeAddressesInRoute<T extends PoolLikeMinimal>(
  route: Array<Array<T>>,
  chainId: number
): Array<Array<T>> {
  try {
    const chain = getChainFromChainId(chainId)
    if (!chain) return route

    const toWrappedToken = (token: TokenInRouteMinimal | undefined): TokenInRouteMinimal | undefined => {
      // ✅ 必须有 chainId 才能解析；address 可为空（null/'' 由 currencyFromChainIdAndAddress 视为原生）
      if (!token || token.chainId == null) return token
      const tokenChainId = token.chainId
      const tokenChain = getChainFromChainId(tokenChainId)
      const currency = tokenChain ? currencyFromChainIdAndAddress(tokenChainId, token.address ?? undefined) : null
      if (!tokenChain || currency === null || !isNativeCurrency(currency)) return token
      const wrapped = getWrappedNativeTokenInfoForRoute(tokenChainId)
      return {
        ...token,
        address: wrapped.address,
        symbol: wrapped.symbol,
        decimals: wrapped.decimals,
      }
    }

    return route.map((path) =>
      path.map((pool) => {
        const converted = { ...pool } as T

        // ✅ 处理所有 token（含 address 为空的原生 token）
        if (pool.tokenIn) {
          ;(converted as PoolLikeMinimal).tokenIn = toWrappedToken(pool.tokenIn) ?? pool.tokenIn
        }
        if (pool.tokenOut) {
          ;(converted as PoolLikeMinimal).tokenOut = toWrappedToken(pool.tokenOut) ?? pool.tokenOut
        }
        if (pool.reserve0?.token) {
          const r0 = pool.reserve0.token
          const wrapped = toWrappedToken(r0)
          ;(converted as PoolLikeMinimal).reserve0 = {
            ...pool.reserve0,
            token: wrapped ?? r0,
          }
        }
        if (pool.reserve1?.token) {
          const r1 = pool.reserve1.token
          const wrapped = toWrappedToken(r1)
          ;(converted as PoolLikeMinimal).reserve1 = {
            ...pool.reserve1,
            token: wrapped ?? r1,
          }
        }

        return converted
      })
    )
  } catch {
    return route
  }
}
