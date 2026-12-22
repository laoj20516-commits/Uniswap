import { config } from '../config/env.js'
import { getLogger } from '../utils/logger.js'
import {
  getQuoteRequestDeadlineMs,
  shouldUseLocalGenerateQuoteWithoutSor,
} from './config/quoteDataSourceConfig.js'
import { parseServiceEnvBool } from './config/parseServiceEnvBool.js'

export type UnifiedRoutingQuoteProvider = 'local' | 'proxy-official' | 'alpha-router'

let loggedOfficialProxySkippedWithoutKey = false

function configuredUnifiedRoutingQuoteProvider(): UnifiedRoutingQuoteProvider {
  const raw = (process.env.UNIFIED_ROUTING_QUOTE_PROVIDER || config.unifiedRoutingQuote.provider || 'alpha-router')
    .trim()
    .toLowerCase()
  if (raw === 'proxy-official' || raw === 'proxy') {return 'proxy-official'}
  if (raw === 'alpha-router' || raw === 'alpha' || raw === 'sor') {return 'alpha-router'}
  return 'local'
}

/**
 * Official gateway hop is opt-in. This fork’s production path is the local Trading API
 * (CLASSIC + UniswapX DUTCH_V2/V3 + indicative) — same contracts as upstream, served locally.
 * Set UNIFIED_ROUTING_FORCE_OFFICIAL_PROXY=true to compare against the live gateway.
 */
export function shouldAttemptOfficialQuoteProxy(): boolean {
  if (configuredUnifiedRoutingQuoteProvider() !== 'proxy-official') {
    return false
  }
  return parseServiceEnvBool('UNIFIED_ROUTING_FORCE_OFFICIAL_PROXY', false)
}

/**
 * POST /api/quote 与 Trading API 实际使用的 provider（已解析无 key 时的本地链）。
 */
export function getUnifiedRoutingQuoteProvider(): UnifiedRoutingQuoteProvider {
  const configured = configuredUnifiedRoutingQuoteProvider()
  if (configured === 'proxy-official' && !shouldAttemptOfficialQuoteProxy()) {
    const resolved: UnifiedRoutingQuoteProvider = shouldUseLocalGenerateQuoteWithoutSor()
      ? 'local'
      : 'alpha-router'
    if (!loggedOfficialProxySkippedWithoutKey) {
      loggedOfficialProxySkippedWithoutKey = true
      getLogger().info(
        'unifiedRoutingQuoteMode',
        'getUnifiedRoutingQuoteProvider',
        resolved === 'local'
          ? 'Official proxy not enabled; using local generateQuote closed loop (subgraph-first, SOR escalate if empty)'
          : 'Official proxy not enabled; using alpha-router → local fallback chain',
        {
          configuredProvider: configured,
          resolvedProvider: resolved,
          hint: 'Set UNIFIED_ROUTING_FORCE_OFFICIAL_PROXY=true to compare against the live Trading API gateway',
        },
      )
    }
    return resolved
  }
  if (configured === 'alpha-router' && shouldUseLocalGenerateQuoteWithoutSor()) {
    return 'local'
  }
  return configured
}

export function getOfficialUnifiedRoutingQuoteUrl(): string {
  return (
    process.env.UNIFIED_ROUTING_OFFICIAL_QUOTE_URL?.trim() ||
    config.unifiedRoutingQuote.officialQuoteUrl
  )
}

export function getUnifiedRoutingQuoteProxyTimeoutMs(): number {
  const n = Number(process.env.UNIFIED_ROUTING_QUOTE_PROXY_TIMEOUT_MS ?? config.unifiedRoutingQuote.proxyTimeoutMs)
  // Default previously 45s — that outlives frontend Trading API axios (10s) and
  // QUOTE_REQUEST_DEADLINE_MS. Cap to quote SLA so official passthrough cannot 504 the handler.
  const configured = Number.isFinite(n) && n >= 1000 ? n : getQuoteRequestDeadlineMs()
  return Math.min(configured, getQuoteRequestDeadlineMs())
}
