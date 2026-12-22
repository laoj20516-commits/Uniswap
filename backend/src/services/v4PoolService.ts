/**
 * V4 Pool Service
 *
 * 返回 v4 池子数据：优先 `V4_POOLS_JSON`，再合并 **本地 unifiedDataSource / localPools** 中 `protocolVersion === 'V4'` 的池（与 getLocalPoolsForTokenPairByVersion 一致）。
 */

import { getLocalPoolsForTokenPairByVersion } from '../graphql/services/localDataService.js'
import type { LocalPoolDataSource } from '../types/dataSource.types.js'
import type { PoolToken } from '../types/dataSource.types.js'
import { getV4ChainConfig, getWrappedNativeAddress } from './quoteService.addresses.js'
import type { V4PoolInfo } from './quoteService.types.js'
import type { TokenInfo } from './quoteService.types.js'
import {
  buildTokenListLookupMap,
  getBackendTokenInfoFromMap,
} from './tokenListToBackendAdapter.js'
import { getTokensForQuoteByChain } from './quoteDataService.js'
import { resolveV4TickSpacingFromPoolId, computeV4PoolIdFromPoolKey } from './v4PoolKeyUtils.js'

const ZERO = '0x0000000000000000000000000000000000000000'
const EEE = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'

/** GraphQL/unified 偶发把 32 字节值塞进 hook.address；PoolKey.hooks 须为 20 字节地址，取低位 20 字节。 */
export function normalizeV4HooksForPoolKey(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') {return ZERO}
  const t = raw.trim().toLowerCase()
  if (!t.startsWith('0x')) {return ZERO}
  const hex = t.slice(2)
  if (hex.length === 40) {return `0x${hex}`}
  if (hex.length >= 40) {return `0x${hex.slice(-40)}`}
  return ZERO
}

function toTokenInfo(address: string, symbol: string, decimals: number): TokenInfo {
  return {
    id: address.toLowerCase(),
    symbol: symbol || 'UNKNOWN',
    name: symbol || 'Unknown',
    decimals,
  }
}

function poolTokenAddress(token: PoolToken | undefined): string | null {
  if (!token) {return null}
  const a = token.address?.trim()
  if (a) {return a.toLowerCase()}
  const id = token.id?.trim()
  if (id && id.includes(':')) {
    const p = id.split(':')[1]?.trim()
    if (p) {return p.toLowerCase()}
  }
  if (id && /^0x[a-fA-F0-9]{40}$/.test(id)) {return id.toLowerCase()}
  return null
}

function normalizeV4CurrencyAddress(addr: string): string {
  const l = addr.trim().toLowerCase()
  if (l === EEE || l === ZERO) {return ZERO}
  return l
}

function sortV4CurrencyPair(a: string, b: string): [string, string] {
  const na = normalizeV4CurrencyAddress(a)
  const nb = normalizeV4CurrencyAddress(b)
  const ai = BigInt(na)
  const bi = BigInt(nb)
  return ai < bi ? [na, nb] : [nb, na]
}

function poolTokenToInfo(t: PoolToken, _chainId: number, resolveTokenInfo: (addr: string, sym: string, dec: number) => TokenInfo): TokenInfo {
  const addr = poolTokenAddress(t)
  if (!addr) {return toTokenInfo(ZERO, t.symbol ?? '?', safeDec(t.decimals))}
  return resolveTokenInfo(addr, t.symbol ?? '', safeDec(t.decimals))
}

function safeDec(d: number | string | undefined): number {
  const n = typeof d === 'string' ? parseInt(d, 10) : typeof d === 'number' ? d : 18
  return Number.isFinite(n) && n >= 0 && n <= 255 ? n : 18
}

function localV4PoolToInfo(
  pool: LocalPoolDataSource,
  chainId: number,
  resolveTokenInfo: (addr: string, sym: string, dec: number) => TokenInfo,
): V4PoolInfo | null {
  if ((pool.protocolVersion ?? '').toUpperCase() !== 'V4') {return null}
  const t0a = poolTokenAddress(pool.token0)
  const t1a = poolTokenAddress(pool.token1)
  if (!t0a || !t1a) {return null}
  const n0 = normalizeV4CurrencyAddress(t0a)
  const n1 = normalizeV4CurrencyAddress(t1a)
  const [currency0, currency1] = sortV4CurrencyPair(t0a, t1a)
  const feeRaw = pool.feeTier
  const fee = typeof feeRaw === 'number' ? feeRaw : parseInt(String(feeRaw ?? '0'), 10)
  if (!Number.isFinite(fee) || fee < 0) {return null}
  const hookPrimary = normalizeV4HooksForPoolKey(pool.hook?.address)
  const hookCandidates = Array.from(new Set([hookPrimary, ZERO]))
  let hooks = hookPrimary
  let tickSpacing = resolveV4TickSpacingFromPoolId({
    currency0,
    currency1,
    fee,
    hooks,
    poolId: pool.poolId,
  })
  if (pool.poolId?.startsWith('0x')) {
    let matched = false
    for (const h of hookCandidates) {
      const ts = resolveV4TickSpacingFromPoolId({
        currency0,
        currency1,
        fee,
        hooks: h,
        poolId: pool.poolId,
      })
      const id = computeV4PoolIdFromPoolKey({ currency0, currency1, fee, tickSpacing: ts, hooks: h })
      if (id.toLowerCase() === pool.poolId.toLowerCase()) {
        hooks = h
        tickSpacing = ts
        matched = true
        break
      }
    }
    if (!matched) {
      hooks = hookPrimary
      tickSpacing = resolveV4TickSpacingFromPoolId({
        currency0,
        currency1,
        fee,
        hooks,
        poolId: null,
      })
    }
  }
  const computedId = computeV4PoolIdFromPoolKey({ currency0, currency1, fee, tickSpacing, hooks })
  const liq =
    pool.liquidity != null
      ? typeof pool.liquidity === 'string'
        ? pool.liquidity
        : String(pool.liquidity)
      : undefined
  const tickCurrent = pool.tick != null ? String(pool.tick) : undefined
  const tokForC0 = n0 < n1 ? pool.token0 : pool.token1
  const tokForC1 = n0 < n1 ? pool.token1 : pool.token0
  return {
    poolId: pool.poolId ?? computedId,
    currency0,
    currency1,
    fee,
    tickSpacing,
    hooks,
    sqrtPriceX96: undefined,
    liquidity: liq,
    tickCurrent,
    token0: poolTokenToInfo(tokForC0, chainId, resolveTokenInfo),
    token1: poolTokenToInfo(tokForC1, chainId, resolveTokenInfo),
  }
}

/**
 * 获取指定链、代币对的 v4 池列表。
 */
export async function getV4PoolsForQuote(chainId: number, tokenIn: string, tokenOut: string): Promise<V4PoolInfo[]> {
  const config = getV4ChainConfig(chainId)
  if (!config) {return []}

  const tin = tokenIn.toLowerCase()
  const tout = tokenOut.toLowerCase()
  const weth = await getWrappedNativeAddress(chainId)
  const inAddr =
    tin === ZERO || tin === EEE ? (weth ?? ZERO) : tin
  const outAddr =
    tout === ZERO || tout === EEE ? (weth ?? ZERO) : tout

  const pools: V4PoolInfo[] = []
  const seen = new Set<string>()

  const pushPool = (p: V4PoolInfo) => {
    const key = `${p.currency0}|${p.currency1}|${p.fee}|${p.tickSpacing}|${p.hooks}`.toLowerCase()
    if (seen.has(key)) {return}
    seen.add(key)
    pools.push(p)
  }

  let tokenListMap: Map<string, TokenInfo> | null = null
  try {
    const listTokens = await getTokensForQuoteByChain(chainId)
    if (listTokens.length > 0) {tokenListMap = buildTokenListLookupMap(listTokens)}
  } catch {
    /* ignore */
  }

  const resolveTokenInfo = (address: string, fallbackSymbol: string, fallbackDecimals: number): TokenInfo => {
    if (tokenListMap) {
      const fromList = getBackendTokenInfoFromMap(chainId, address, tokenListMap)
      if (fromList) {return fromList}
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
        if (p.chainId !== undefined && p.chainId !== chainId) {continue}
        const c0 = p.currency0.toLowerCase()
        const c1 = p.currency1.toLowerCase()
        const match = (inAddr === c0 && outAddr === c1) || (inAddr === c1 && outAddr === c0)
        if (!match) {continue}
        pushPool({
          currency0: p.currency0,
          currency1: p.currency1,
          fee: p.fee,
          tickSpacing: p.tickSpacing,
          hooks: p.hooks ?? ZERO,
          sqrtPriceX96: p.sqrtPriceX96,
          liquidity: p.liquidity,
          tickCurrent: p.tickCurrent,
          token0: resolveTokenInfo(p.currency0, '', 18),
          token1: resolveTokenInfo(p.currency1, '', 18),
        })
      }
    } catch {
      /* ignore */
    }
  }

  try {
    const localRows = getLocalPoolsForTokenPairByVersion(chainId, inAddr, outAddr, 'V4')
    for (const row of localRows) {
      const info = localV4PoolToInfo(row, chainId, resolveTokenInfo)
      if (info) {pushPool(info)}
    }
  } catch {
    /* ignore local read errors */
  }

  return pools
}
