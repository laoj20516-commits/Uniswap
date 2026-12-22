import { config } from '../config/env.js'

export type UnifiedRoutingQuoteProvider = 'local' | 'proxy-official' | 'alpha-router'

/**
 * POST /api/quote 后端实现模式（UNIFIED_ROUTING_QUOTE_PROVIDER；未设时 config 默认为 alpha-router）
 * - alpha-router：@uniswap/smart-order-router AlphaRouter（主路径；仅 CLASSIC，其它回退 local）
 * - local：内置 generateQuote（子图/本地池，兜底）
 * - proxy-official：转发官方 URA；403/5xx 等可回退 local（见 index.ts）
 */
export function getUnifiedRoutingQuoteProvider(): UnifiedRoutingQuoteProvider {
  const raw = (process.env.UNIFIED_ROUTING_QUOTE_PROVIDER || config.unifiedRoutingQuote.provider || 'local')
    .trim()
    .toLowerCase()
  if (raw === 'proxy-official' || raw === 'proxy') {return 'proxy-official'}
  if (raw === 'alpha-router' || raw === 'alpha' || raw === 'sor') {return 'alpha-router'}
  return 'local'
}

export function getOfficialUnifiedRoutingQuoteUrl(): string {
  return (
    process.env.UNIFIED_ROUTING_OFFICIAL_QUOTE_URL?.trim() ||
    config.unifiedRoutingQuote.officialQuoteUrl
  )
}

export function getUnifiedRoutingQuoteProxyTimeoutMs(): number {
  const n = Number(process.env.UNIFIED_ROUTING_QUOTE_PROXY_TIMEOUT_MS ?? config.unifiedRoutingQuote.proxyTimeoutMs)
  return Number.isFinite(n) && n >= 1000 ? n : 45_000
}
