import { logger } from 'utilities/src/logger/logger'
import api from 'utils/api'

/**
 * 获取多链聚合器行情报价，自动切换 mock/真实接口。
 * @param params { chain: 'evm'|'solana'|'tron'|'aptos', aggregator: string, ... } 其余参数透传
 * @returns 聚合器行情报价
 */
export async function fetchAggregatorQuote(params: Record<string, unknown>) {
  const { chain, aggregator, ...rest } = params
  // 优先用真实聚合器接口，若失败自动 fallback 到 mock
  try {
    const res = await api.get(`/api/aggregator/${chain}/${aggregator}/quote`, { params: rest })
    if (res.data && !res.data.error) {
      return res.data
    }
    throw new Error(res.data?.error || 'Aggregator error')
  } catch (err: unknown) {
    // fallback 到 mockTradingApi
    try {
      const mockRes = await api.get(`/api/proxy/${chain}/quote`, {
        params: { aggregator, ...rest },
      })
      if (mockRes.data && !mockRes.data.error) {
        return mockRes.data
      }
      throw new Error(mockRes.data?.error || 'Mock aggregator error')
    } catch (mockErr: unknown) {
      // eslint-disable-next-line no-console
      logger.debug('fetchAggregatorQuote', 'fetchAggregatorQuote', 'all failed:', {
        err: err instanceof Error ? err.message : 'Unknown error',
        mockErr: mockErr instanceof Error ? mockErr.message : 'Unknown error',
      })
      throw mockErr
    }
  }
}
