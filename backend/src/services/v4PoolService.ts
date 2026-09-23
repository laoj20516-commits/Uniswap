/**
 * V4 Pool Service
 *
 * 返回 v4 池子数据：优先 `V4_POOLS_JSON`，再合并 **本地 unifiedDataSource / localPools** 中 `protocolVersion === 'V4'` 的池（与 getLocalPoolsForTokenPairByVersion 一致）。
 */

import { getLocalPoolsForTokenPairByVersion } from '../graphql/services/localDataService.js'
import type { LocalPoolDataSource } from '../types/dataSource.types.js'
import type { PoolToken } from '../types/dataSource.types.js'
import { createChainApolloClient } from '../graphql/client.js'
import { getChainFromChainId } from '../constants/chainAddresses.js'
import { ProtocolVersion } from '../types/graphql.js'
import { GET_V4_POOLS_FOR_TOKEN_PAIR_QUERY } from '../graphql/queries/poolQueries.js'
import { getLogger } from '../utils/logger.js'
import { getQuoteSubgraphQueryTimeoutMs, shouldSkipSubgraphWhenGraphPoolWarm } from './config/quoteSubgraphConfig.js'
import {
  shouldSkipOnChainPoolRefreshForQuote,
  shouldUseSubgraphFirstForQuote,
} from './config/quoteDataSourceConfig.js'
import { getV4ChainConfig, getWrappedNativeAddress } from './quoteService.addresses.js'
import type { V4PoolInfo } from './quoteService.types.js'
import type { TokenInfo } from './quoteService.types.js'
import { DYNAMIC_FEE_FLAG } from '@uniswap/v4-sdk'
import {
  buildTokenListLookupMap,
  getBackendTokenInfoFromMap,
} from './tokenListToBackendAdapter.js'
import { getTokensForQuoteByChain } from './quoteDataService.js'
import { resolveV4TickSpacingFromPoolId, computeV4PoolIdFromPoolKey } from './v4PoolKeyUtils.js'
import { getStateViewFeeDiscoveryTimeoutMs } from './v4PoolStateViewService.js'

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

function parseSubgraphFeeTier(feeTier: string | number | null | undefined): number | null {
  if (feeTier === null || feeTier === undefined) {return null}
  const feeTierValue = typeof feeTier === 'number' ? feeTier : parseFloat(String(feeTier))
  if (!Number.isFinite(feeTierValue)) {return null}
  if (feeTierValue < 1) {
    return Math.round(feeTierValue * 10000)
  }
  return Math.round(feeTierValue)
}

interface SubgraphV4PoolRow {
  id: string
  feeTier?: string | number | null
  hooks?: string | null
  token0: { id: string; symbol?: string | null; name?: string | null; decimals?: string | number | null } | null
  token1: { id: string; symbol?: string | null; name?: string | null; decimals?: string | number | null } | null
}

function subgraphTokenToInfo(
  t: SubgraphV4PoolRow['token0'],
  resolveTokenInfo: (addr: string, sym: string, dec: number) => TokenInfo,
): TokenInfo {
  if (!t?.id) {return toTokenInfo(ZERO, '?', 18)}
  const dec = safeDec(t.decimals ?? undefined)
  return resolveTokenInfo(t.id, t.symbol ?? '', dec)
}

function subgraphV4PoolToInfo(
  pool: SubgraphV4PoolRow,
  _chainId: number,
  resolveTokenInfo: (addr: string, sym: string, dec: number) => TokenInfo,
): V4PoolInfo | null {
  if (!pool.token0?.id || !pool.token1?.id) {return null}
  const fee = parseSubgraphFeeTier(pool.feeTier)
  if (fee == null || fee < 0) {return null}
  const [currency0, currency1] = sortV4CurrencyPair(pool.token0.id, pool.token1.id)
  const hookPrimary = normalizeV4HooksForPoolKey(pool.hooks)
  const hookCandidates = Array.from(new Set([hookPrimary, ZERO]))
  let hooks = hookPrimary
  let tickSpacing = resolveV4TickSpacingFromPoolId({
    currency0,
    currency1,
    fee,
    hooks,
    poolId: pool.id,
  })
  if (pool.id.startsWith('0x')) {
    let matched = false
    for (const h of hookCandidates) {
      const ts = resolveV4TickSpacingFromPoolId({
        currency0,
        currency1,
        fee,
        hooks: h,
        poolId: pool.id,
      })
      const id = computeV4PoolIdFromPoolKey({ currency0, currency1, fee, tickSpacing: ts, hooks: h })
      if (id.toLowerCase() === pool.id.toLowerCase()) {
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
  const n0 = normalizeV4CurrencyAddress(pool.token0.id)
  const n1 = normalizeV4CurrencyAddress(pool.token1.id)
  const tokForC0 = n0 < n1 ? pool.token0 : pool.token1
  const tokForC1 = n0 < n1 ? pool.token1 : pool.token0
  return {
    poolId: pool.id,
    currency0,
    currency1,
    fee,
    tickSpacing,
    hooks,
    token0: subgraphTokenToInfo(tokForC0, resolveTokenInfo),
    token1: subgraphTokenToInfo(tokForC1, resolveTokenInfo),
  }
}

async function fetchV4PoolsFromSubgraph(
  chainId: number,
  tokenIn: string,
  tokenOut: string,
  resolveTokenInfo: (addr: string, sym: string, dec: number) => TokenInfo,
): Promise<V4PoolInfo[]> {
  const chain = getChainFromChainId(chainId)
  if (!chain) {return []}
  const lowerTokenIn = tokenIn.toLowerCase()
  const lowerTokenOut = tokenOut.toLowerCase()
  try {
    const client = createChainApolloClient(chain, ProtocolVersion.V4, {
      queryTimeout: getQuoteSubgraphQueryTimeoutMs(),
    })
    const result = await client.query<{ pools?: SubgraphV4PoolRow[] }>({
      query: GET_V4_POOLS_FOR_TOKEN_PAIR_QUERY,
      variables: { token0: lowerTokenIn, token1: lowerTokenOut },
      fetchPolicy: 'network-only',
      errorPolicy: 'all',
    })
    const rows = result.data?.pools ?? []
    if (rows.length === 0) {return []}
    const pools: V4PoolInfo[] = []
    for (const row of rows) {
      const info = subgraphV4PoolToInfo(row, chainId, resolveTokenInfo)
      if (info) {pools.push(info)}
    }
    getLogger().debug('v4PoolService', 'fetchV4PoolsFromSubgraph', 'Fetched V4 pools from subgraph', {
      chainId,
      tokenIn: lowerTokenIn,
      tokenOut: lowerTokenOut,
      count: pools.length,
    })
    return pools
  } catch (error) {
    getLogger().debug('v4PoolService', 'fetchV4PoolsFromSubgraph', 'V4 subgraph query failed', {
      chainId,
      tokenIn: lowerTokenIn,
      tokenOut: lowerTokenOut,
      error: error instanceof Error ? error.message : String(error),
    })
    return []
  }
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
  // Do not invent ZERO hooks for DYNAMIC_FEE pools (v4-sdk invariant; dust quotes).
  if ((fee & DYNAMIC_FEE_FLAG) === DYNAMIC_FEE_FLAG && hookPrimary === ZERO) {
    return null
  }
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
  // Local JSON sometimes truncates poolId (e.g. 62 hex vs 64); always prefer canonical id for StateView.
  const rawPoolId = pool.poolId?.startsWith('0x') && pool.poolId.length === 66 ? pool.poolId : computedId
  const liq =
    pool.liquidity != null
      ? typeof pool.liquidity === 'string'
        ? pool.liquidity
        : String(pool.liquidity)
      : undefined
  const tickCurrent = pool.tick != null ? String(pool.tick) : undefined
  // Align with generateLocalPoolsData / listPools: persist subgraph sqrtPrice on local rows.
  const sqrtRaw =
    pool.sqrtPrice != null && String(pool.sqrtPrice).trim() !== ''
      ? String(pool.sqrtPrice).trim()
      : undefined
  const tokForC0 = n0 < n1 ? pool.token0 : pool.token1
  const tokForC1 = n0 < n1 ? pool.token1 : pool.token0
  return {
    poolId: rawPoolId,
    currency0,
    currency1,
    fee,
    tickSpacing,
    hooks,
    sqrtPriceX96: sqrtRaw,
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
    // Same v4-sdk invariant as multihop: DYNAMIC_FEE_FLAG requires non-zero hooks.
    const hooksNorm = (p.hooks || ZERO).toLowerCase()
    if ((Number(p.fee) & DYNAMIC_FEE_FLAG) === DYNAMIC_FEE_FLAG && hooksNorm === ZERO) {
      return
    }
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

  let skipV4Subgraph = false
  if (shouldUseSubgraphFirstForQuote() && shouldSkipSubgraphWhenGraphPoolWarm()) {
    try {
      const { isPairCoveredByWarmGraphPool } = await import('./quoteService.multihop.js')
      if (await isPairCoveredByWarmGraphPool(chainId, inAddr, outAddr)) {
        skipV4Subgraph = true
        getLogger().debug('v4PoolService', 'getV4PoolsForQuote', 'Skipping V4 subgraph — warm graphPool covers pair', {
          chainId,
          tokenIn: inAddr,
          tokenOut: outAddr,
        })
      }
    } catch {
      /* fall through to subgraph */
    }
  }

  const enrichPoolsFromStateView = async (toEnrich: V4PoolInfo[]): Promise<V4PoolInfo[]> => {
    if (toEnrich.length === 0) {
      return toEnrich
    }
    // Tier C / Anvil: skip on-chain refresh — do not fan out StateView eth_call (multi-URL
    // failover × 8s blew past frontend Trading API 10s axios SLA; see tradingApi.integration hang).
    if (shouldSkipOnChainPoolRefreshForQuote()) {
      getLogger().debug('v4PoolService', 'getV4PoolsForQuote', 'Skipping StateView enrich (on-chain pool refresh disabled)', {
        chainId,
        poolCount: toEnrich.length,
      })
      return toEnrich
    }
    const { fetchV4PoolStateFromStateView } = await import('./v4PoolStateViewService.js')
    await Promise.all(
      toEnrich.map(async (pool) => {
        const poolId = pool.poolId
        if (!poolId) {
          return
        }
        try {
          const state = await fetchV4PoolStateFromStateView(chainId, poolId)
          if (!state) {
            return
          }
          // Always prefer StateView over local/subgraph sqrt — offline human-price-derived
          // sqrtPrice ignores decimal asymmetry (e.g. WETH/USDT) and inflates hop amounts.
          if (state.slot0.sqrtPriceX96) {
            pool.sqrtPriceX96 = state.slot0.sqrtPriceX96
          }
          if (state.liquidity) {
            pool.liquidity = state.liquidity
          }
          if (state.slot0.tick != null) {
            pool.tickCurrent = String(state.slot0.tick)
          }
        } catch (err) {
          getLogger().debug('v4PoolService', 'getV4PoolsForQuote', 'StateView enrich skipped', {
            chainId,
            poolId,
            error: err instanceof Error ? err.message : String(err),
          })
        }
      }),
    )
    return toEnrich
  }

  if (shouldUseSubgraphFirstForQuote() && !skipV4Subgraph) {
    try {
      const subgraphPools = await fetchV4PoolsFromSubgraph(chainId, inAddr, outAddr, resolveTokenInfo)
      for (const p of subgraphPools) {
        pushPool(p)
      }
      if (pools.length > 0) {
        getLogger().debug('v4PoolService', 'getV4PoolsForQuote', 'Using subgraph V4 pools for quote', {
          chainId,
          tokenIn: inAddr,
          tokenOut: outAddr,
          count: pools.length,
        })
        return enrichPoolsFromStateView(pools)
      }
    } catch (err) {
      getLogger().debug('v4PoolService', 'getV4PoolsForQuote', 'V4 subgraph empty or failed, falling back to local', {
        chainId,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  // Warm graph already covers this pair: skip expensive StateView fee-tier discovery.
  // Local V4 rows (+ optional env) still apply; connectivity for multihop comes from graphPool.
  if (skipV4Subgraph) {
    const envPoolsWarm = process.env.V4_POOLS_JSON
    if (envPoolsWarm) {
      try {
        const arr = JSON.parse(envPoolsWarm) as Array<{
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
      /* ignore */
    }
    return enrichPoolsFromStateView(pools)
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

  // Subgraph indexer often lags/fails for long-tail V4 pairs (e.g. USDC↔apxUSD). ListPools already
  // probes StateView by fee; quote path must do the same so V4Quoter can run without V4_POOLS_JSON.
  // Parallel + fail-fast timeout: serial 4×8s blew past frontend quote SLA and leaked RPC sockets.
  if (pools.length === 0) {
    const { fetchV4PoolFromStateViewForListPools } = await import('./listPoolsService.v4StateView.js')
    const discoveryTimeoutMs = getStateViewFeeDiscoveryTimeoutMs()
    const feeCandidates = [100, 500, 3000, 10000]
    const probeResults = await Promise.all(
      feeCandidates.map(async (fee) => {
        try {
          const onChain = await fetchV4PoolFromStateViewForListPools({
            chainId,
            token0: inAddr,
            token1: outAddr,
            fee,
            timeoutMs: discoveryTimeoutMs,
          })
          return { fee, onChain }
        } catch (err) {
          getLogger().debug('v4PoolService', 'getV4PoolsForQuote', 'StateView fee probe failed', {
            chainId,
            fee,
            error: err instanceof Error ? err.message : String(err),
          })
          return { fee, onChain: null }
        }
      }),
    )
    for (const { fee, onChain } of probeResults) {
      if (!onChain) {
        continue
      }
      const currency0 = String(onChain.token0 ?? '').toLowerCase()
      const currency1 = String(onChain.token1 ?? '').toLowerCase()
      if (!currency0 || !currency1) {
        continue
      }
      const hooksAddr =
        onChain.hooks && typeof onChain.hooks === 'object' && 'address' in onChain.hooks
          ? String((onChain.hooks as { address?: string }).address ?? ZERO)
          : ZERO
      pushPool({
        poolId: onChain.poolId ? String(onChain.poolId).toLowerCase() : undefined,
        currency0,
        currency1,
        fee: Number(onChain.fee) || fee,
        tickSpacing: Number(onChain.tickSpacing) || 1,
        hooks: hooksAddr || ZERO,
        sqrtPriceX96: onChain.sqrtPriceX96 ? String(onChain.sqrtPriceX96) : undefined,
        liquidity: onChain.liquidity ? String(onChain.liquidity) : undefined,
        tickCurrent: onChain.tick != null ? String(onChain.tick) : undefined,
        token0: resolveTokenInfo(currency0, '', 18),
        token1: resolveTokenInfo(currency1, '', 18),
      })
    }
    if (pools.length > 0) {
      getLogger().info('v4PoolService', 'getV4PoolsForQuote', 'Discovered V4 pools via StateView after subgraph/local empty', {
        chainId,
        tokenIn: inAddr,
        tokenOut: outAddr,
        count: pools.length,
      })
    }
  }

  return enrichPoolsFromStateView(pools)
}
