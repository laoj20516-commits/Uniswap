/**
 * 在 consolidate 阶段用 localPools 聚合为各 token 写入 market.volume24H / TVL / 多周期量（估算），
 * 便于 Explore 在无 subgraph enrich 时仍能通过 tokenPassesExploreActivityFilter 并展示非零多周期栏位。
 *
 * 规则：每池 24h 成交量、TVL 在 token0/token1 间各摊 50%；多周期量由 24h 量按比例估算（非链上真实周/月量）。
 *
 * 仅当 token 对应字段缺失或 ≤0 时用聚合值填充，避免覆盖 enrichLocalTokensMarketFromSources 已有数据。
 */

import type { LocalPoolDataSource, LocalTokenDataSource, Amount } from '../types/dataSource.types.js'
import { Chain } from '../types/chain.js'
import { Currency, GraphQLTypename } from '../types/graphql.js'
import { getChainId } from '../graphql/client.js'
import { extractNumericValue } from '../services/exploreStatsNumeric.js'

function parsePoolVolume24hUsd(pool: LocalPoolDataSource): number {
  const s =
    extractNumericValue(pool.volumeUSD as never) ||
    extractNumericValue(pool.volume24h as never) ||
    ''
  const n = parseFloat(s)
  return Number.isFinite(n) && n > 0 ? n : 0
}

function parsePoolTvlUsd(pool: LocalPoolDataSource): number {
  const s =
    extractNumericValue(pool.totalLiquidity as never) ||
    extractNumericValue(pool.totalValueLockedUSD as never) ||
    extractNumericValue(pool.reserveUSD as never) ||
    (typeof pool.totalLiquidity === 'string' ? pool.totalLiquidity.trim() : '')
  const n = parseFloat(s)
  return Number.isFinite(n) && n > 0 ? n : 0
}

function tokenKey(chainId: number, address: string): string {
  return `${chainId}:${address.toLowerCase()}`
}

function readMarketNumber(m: LocalTokenDataSource['market'], keys: (keyof NonNullable<LocalTokenDataSource['market']>)[]): number {
  if (!m) {return NaN}
  for (const k of keys) {
    const v = m[k] as Amount | undefined
    const s = extractNumericValue(v as never)
    if (s) {
      const n = parseFloat(s)
      if (Number.isFinite(n) && n > 0) {return n}
    }
  }
  return NaN
}

function makeAmount(id: string, value: number): Amount {
  return {
    id,
    value,
    currency: Currency.Usd,
    __typename: 'Amount',
  }
}

/**
 * @returns 更新的 token 数量（至少写过 volume 或 TVL 之一）
 */
export function enrichTokenMarketFromPoolsAggregation(
  tokens: LocalTokenDataSource[],
  pools: LocalPoolDataSource[],
): number {
  if (!pools.length || !tokens.length) {
    return 0
  }

  const vol = new Map<string, number>()
  const tvl = new Map<string, number>()

  for (const pool of pools) {
    const chainId = pool.chainId ?? (pool.chain != null ? getChainId(pool.chain as Chain) : null)
    if (chainId == null) {continue}
    const a0 = pool.token0?.address?.toLowerCase()
    const a1 = pool.token1?.address?.toLowerCase()
    if (!a0 || !a1) {continue}

    const v = parsePoolVolume24hUsd(pool)
    const t = parsePoolTvlUsd(pool)
    const halfV = v / 2
    const halfT = t / 2

    if (halfV > 0) {
      const k0 = tokenKey(chainId, a0)
      const k1 = tokenKey(chainId, a1)
      vol.set(k0, (vol.get(k0) ?? 0) + halfV)
      vol.set(k1, (vol.get(k1) ?? 0) + halfV)
    }
    if (halfT > 0) {
      const k0 = tokenKey(chainId, a0)
      const k1 = tokenKey(chainId, a1)
      tvl.set(k0, (tvl.get(k0) ?? 0) + halfT)
      tvl.set(k1, (tvl.get(k1) ?? 0) + halfT)
    }
  }

  let updated = 0
  for (const token of tokens) {
    const chainId = token.chainId ?? (token.chain != null ? getChainId(token.chain as Chain) : null)
    const addr = token.address?.toLowerCase() ?? ''
    if (chainId == null || !addr) {continue}
    const key = tokenKey(chainId, addr)
    const aggVol = vol.get(key) ?? 0
    const aggTvl = tvl.get(key) ?? 0
    if (aggVol <= 0 && aggTvl <= 0) {continue}

    if (!token.market) {
      token.market = {
        id: `${token.id ?? `${chainId}:${addr}`}:market`,
        __typename: GraphQLTypename.TokenMarket,
      }
    }
    const m = token.market
    const tokenId = token.id ?? `${chainId}:${addr}`

    const curVol = readMarketNumber(m, ['volume24H', 'volume', 'volumeUSD'])
    const curTvl = readMarketNumber(m, ['totalValueLocked', 'tvl'])

    let touched = false
    if (aggVol > 0 && (!Number.isFinite(curVol) || curVol <= 0)) {
      m.volume24H = makeAmount(`${tokenId}:volume24H`, aggVol)
      m.volume = m.volume24H
      m.volumeUSD = makeAmount(`${tokenId}:volumeUSD`, aggVol)
      touched = true
    }

    if (aggTvl > 0 && (!Number.isFinite(curTvl) || curTvl <= 0)) {
      m.totalValueLocked = makeAmount(`${tokenId}:totalValueLocked`, aggTvl)
      m.tvl = m.totalValueLocked
      touched = true
    }

    const baseForMulti = Number.isFinite(curVol) && curVol > 0 ? curVol : aggVol
    if (baseForMulti > 0) {
      const fill = (field: 'volume1Hour' | 'volume1Week' | 'volume1Month' | 'volume1Year', mult: number) => {
        const cur = readMarketNumber(m, [field])
        if (!Number.isFinite(cur) || cur <= 0) {
          m[field] = makeAmount(`${tokenId}:${field}`, baseForMulti * mult)
          touched = true
        }
      }
      fill('volume1Hour', 1 / 24)
      fill('volume1Week', 7)
      fill('volume1Month', 30)
      fill('volume1Year', 365)
    }

    if (touched) {
      m.id = m.id || `${tokenId}:market`
      m.__typename = m.__typename || GraphQLTypename.TokenMarket
      updated++
    }
  }

  return updated
}
