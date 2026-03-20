/**
 * V4 Pool Service
 *
 * 返回 v4 池子数据，供报价与路由使用。
 * 当前从环境或静态配置读取；后续可接 v4 子图/indexer。
 * token0/token1 优先从 chainified token list 经 tokenListToBackendAdapter 灌入，缺失时用占位（id=地址，symbol/name 默认）。
 */

import { getV4ChainConfig } from './quoteService.addresses.js'
import { getWrappedNativeAddress } from './quoteService.addresses.js'
import type { V4PoolInfo } from './quoteService.types.js'
import type { TokenInfo } from './quoteService.types.js'
import {
  buildTokenListLookupMap,
  getBackendTokenInfoFromMap,
} from './tokenListToBackendAdapter.js'
import { getTokensForQuoteByChain } from './quoteDataService.js'

const NATIVE = '0x0000000000000000000000000000000000000000'

function toTokenInfo(address: string, symbol: string, decimals: number): TokenInfo {
  return {
    id: address.toLowerCase(),
    symbol: symbol || 'UNKNOWN',
    name: symbol || 'Unknown',
    decimals,
  }
}

/**
 * 获取指定链、代币对的 v4 池列表。
 * 若链未配置 v4 或未配置 v4 池数据源则返回 []。
 * 当前实现：若设置了 V4_POOLS_JSON 或链有默认 v4 池则解析返回，否则 []。
 */
export async function getV4PoolsForQuote(
  chainId: number,
  tokenIn: string,
  tokenOut: string
): Promise<V4PoolInfo[]> {
  const config = getV4ChainConfig(chainId)
  if (!config) return []

  const tin = tokenIn.toLowerCase()
  const tout = tokenOut.toLowerCase()
  const weth = await getWrappedNativeAddress(chainId)
  const inAddr = tin === NATIVE || tin === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' ? (weth ?? NATIVE) : tin
  const outAddr = tout === NATIVE || tout === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' ? (weth ?? NATIVE) : tout

  const pools: V4PoolInfo[] = []

  let tokenListMap: Map<string, TokenInfo> | null = null
  try {
    const listTokens = await getTokensForQuoteByChain(chainId)
    if (listTokens.length > 0) tokenListMap = buildTokenListLookupMap(listTokens)
  } catch {
    // chainified list 未加载或失败时继续，仅用占位 token0/token1
  }

  const resolveTokenInfo = (address: string, fallbackSymbol: string, fallbackDecimals: number): TokenInfo => {
    if (tokenListMap) {
      const fromList = getBackendTokenInfoFromMap(chainId, address, tokenListMap)
      if (fromList) return fromList
    }
    return toTokenInfo(address, fallbackSymbol, fallbackDecimals)
  }

  const envPools = process.env.V4_POOLS_JSON
  if (envPools) {
    try {
      const arr = JSON.parse(envPools) as Array<{
        chainId?: number
        currency0: string
        currency1: string
        fee: number
        tickSpacing: number
        hooks?: string
        sqrtPriceX96?: string
        liquidity?: string
        tickCurrent?: string
      }>
      for (const p of arr) {
        if (p.chainId !== undefined && p.chainId !== chainId) continue
        const c0 = p.currency0.toLowerCase()
        const c1 = p.currency1.toLowerCase()
        const match =
          (inAddr === c0 && outAddr === c1) || (inAddr === c1 && outAddr === c0)
        if (!match) continue
        pools.push({
          currency0: p.currency0,
          currency1: p.currency1,
          fee: p.fee,
          tickSpacing: p.tickSpacing,
          hooks: p.hooks ?? '0x0000000000000000000000000000000000000000',
          sqrtPriceX96: p.sqrtPriceX96,
          liquidity: p.liquidity,
          tickCurrent: p.tickCurrent,
          token0: resolveTokenInfo(p.currency0, '', 18),
          token1: resolveTokenInfo(p.currency1, '', 18),
        })
      }
    } catch {
      // ignore invalid JSON
    }
  }

  return pools
}
