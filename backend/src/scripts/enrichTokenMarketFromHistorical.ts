/**
 * 从 historicalPrice.json 为 tokens 补全 market.price / 52w / 及缺失的涨跌幅（与 enrichLocalTokensMarketFromSources 规则对齐）
 */
import { getChainId } from '../graphql/client.js'
import { Chain } from '../types/chain.js'
import { Currency, GraphQLTypename } from '../types/graphql.js'
import type { HistoricalPriceDataPointStructure, LocalTokenDataSource } from '../types/dataSource.types.js'
import { needsFillPercentField, pctChangeBetweenPrices } from './exploreTokenMarketPercentMath.js'

export function enrichTokenMarketFromHistoricalPrice(
  tokens: LocalTokenDataSource[],
  historicalPrice: Record<string, Record<string, Array<HistoricalPriceDataPointStructure>>> | null | undefined
): number {
  if (!historicalPrice || typeof historicalPrice !== 'object' || Array.isArray(historicalPrice)) {return 0}
  const tokenByKey = new Map<string, LocalTokenDataSource>()
  for (const t of tokens) {
    const cid = t.chainId ?? (t.chain != null ? getChainId(t.chain as Chain) : null)
    const addr = t.address?.toLowerCase() ?? ''
    if (cid != null && addr) {tokenByKey.set(`${cid}:${addr}`, t)}
  }
  let enriched = 0

  for (const [chainIdStr, byAddress] of Object.entries(historicalPrice)) {
    if (!byAddress || typeof byAddress !== 'object' || Array.isArray(byAddress)) {continue}
    for (const [addr, points] of Object.entries(byAddress)) {
      if (!Array.isArray(points) || points.length === 0) {continue}
      const key = `${chainIdStr}:${addr.toLowerCase()}`
      const token = tokenByKey.get(key)
      if (!token) {continue}
      const withPrice = points.filter((p) => p != null && typeof (p as { price?: unknown }).price === 'number')
      if (withPrice.length === 0) {continue}
      const sorted = [...withPrice].sort(
        (a, b) => (a as HistoricalPriceDataPointStructure).timestamp - (b as HistoricalPriceDataPointStructure).timestamp
      ) as HistoricalPriceDataPointStructure[]
      const prices = sorted.map((p) => p.price)
      const low = Math.min(...prices)
      const high = Math.max(...prices)
      const lastP = sorted[sorted.length - 1]
      const latest = lastP.price
      const tokenId = token.id ?? `${token.chainId}:${token.address?.toLowerCase() ?? ''}`
      if (!token.market) {token.market = { __typename: GraphQLTypename.TokenMarket }}
      const m = token.market as Record<string, unknown>
      m.price = {
        id: `${tokenId}:price`,
        value: latest,
        currency: Currency.Usd,
        __typename: 'Amount',
      }
      m.priceHigh52W = {
        id: `${tokenId}:priceHigh52W`,
        value: high,
        currency: Currency.Usd,
        __typename: 'Amount',
      }
      m.priceLow52W = {
        id: `${tokenId}:priceLow52W`,
        value: low,
        currency: Currency.Usd,
        __typename: 'Amount',
      }

      const latestTs = lastP.timestamp
      if (Number.isFinite(latestTs) && latest > 0) {
        const targetTs = latestTs - 86400
        let ref24: number | null = null
        for (let i = sorted.length - 2; i >= 0; i--) {
          if (sorted[i].timestamp <= targetTs && sorted[i].price > 0) {
            ref24 = sorted[i].price
            break
          }
        }
        const pct24 = ref24 != null ? pctChangeBetweenPrices(latest, ref24) : null
        if (pct24 != null && needsFillPercentField(m, 'pricePercentChange24H')) {
          m.pricePercentChange24H = {
            id: `${tokenId}:pricePercentChange24H`,
            value: pct24,
            currency: Currency.Usd,
            __typename: 'Amount',
          }
        }
        if (pct24 != null && needsFillPercentField(m, 'pricePercentChange')) {
          m.pricePercentChange = {
            id: `${tokenId}:pricePercentChange`,
            value: pct24,
            currency: Currency.Usd,
            __typename: 'Amount',
          }
        }

        if (sorted.length >= 2) {
          const prev = sorted[sorted.length - 2]
          const dt = lastP.timestamp - prev.timestamp
          if (dt > 0 && dt <= 7200 && prev.price > 0) {
            const pct1h = pctChangeBetweenPrices(latest, prev.price)
            if (pct1h != null && needsFillPercentField(m, 'pricePercentChange1Hour')) {
              m.pricePercentChange1Hour = {
                id: `${tokenId}:pricePercentChange1Hour`,
                value: pct1h,
                currency: Currency.Usd,
                __typename: 'Amount',
              }
            }
            if (pct1h != null && (token.priceChange1h == null || !Number.isFinite(token.priceChange1h))) {
              token.priceChange1h = pct1h
            }
          }
        }
      }

      enriched++
    }
  }
  return enriched
}
