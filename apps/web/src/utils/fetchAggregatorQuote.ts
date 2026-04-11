import { getLogger } from 'utilities/src/logger/logger'
import api from 'utils/api'

/**
 * 获取多链聚合器行情报价，自动切换 真实聚合器/Trading API 接口。
 * @param params { chain: 'evm'|'solana'|'tron'|'aptos', aggregator: string, ... } 其余参数透传
 * @returns 聚合器行情报价
 */
export async function fetchAggregatorQuote(params: Record<string, unknown>) {
  const { chain, aggregator, ...rest } = params
  // 优先用真实聚合器接口，若失败自动 fallback 到 Trading API
  try {
    const res = await api.get(`/api/aggregator/${chain}/${aggregator}/quote`, { params: rest })
    if (res.data && !res.data.error) {
      return res.data
    }
    throw new Error(res.data?.error || 'Aggregator error')
  } catch (err: unknown) {
    // fallback 到 Trading API
    try {
      const tradingRes = await api.get(`/api/trading/v1/quote`, {
        params: { aggregator, ...rest },
      })
      if (tradingRes.data && !tradingRes.data.error) {
        return tradingRes.data
      }
      throw new Error(tradingRes.data?.error || 'Trading API error')
    } catch (tradingErr: unknown) {
      getLogger().debug('fetchAggregatorQuote', 'fetchAggregatorQuote', 'all failed:', {
        err: err instanceof Error ? err.message : 'Unknown error',
        tradingErr: tradingErr instanceof Error ? tradingErr.message : 'Unknown error',
      })
      throw tradingErr
    }
  }
}
