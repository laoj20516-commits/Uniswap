/**
 * Classic Routing API / URA CLASSIC config: `protocols[]` 与 Lambda、packages/routing-api E2E 对齐。
 * - 未指定时等价于 v2,v3,mixed（不含 v4），与 `parseClassicProtocolsParam` 默认一致。
 * - 档 C / QUOTE_USE_SUBGRAPH_FIRST：默认含 V4，与 app.uniswap.org 生产路由一致（RLUSD 等仅 V4 池可报价）。
 */

import { Protocol } from '@laotl5342/router-sdk'
import { shouldUseSubgraphFirstForQuote } from './config/quoteDataSourceConfig.js'

export const DEFAULT_CLASSIC_PROTOCOL_TOKENS = ['V2', 'V3', 'MIXED'] as const

export const PRODUCTION_ALIGNED_CLASSIC_PROTOCOL_TOKENS = ['V2', 'V3', 'V4', 'MIXED'] as const

function defaultClassicProtocolTokens(): string[] {
  if (shouldUseSubgraphFirstForQuote()) {
    return [...PRODUCTION_ALIGNED_CLASSIC_PROTOCOL_TOKENS]
  }
  return [...DEFAULT_CLASSIC_PROTOCOL_TOKENS]
}

export interface ClassicProtocolFlags {
  tokens: string[]
  allowsV4: boolean
  v4Only: boolean
  allowsV2V3Mixed: boolean
}

export function classicProtocolFlagsFromConfigProtocols(protocols: string[] | undefined): ClassicProtocolFlags {
  const defaults = defaultClassicProtocolTokens()
  const raw =
    protocols && protocols.length > 0
      ? protocols.map((p) => String(p).trim().toUpperCase()).filter(Boolean)
      : defaults
  const tokens = raw.length > 0 ? raw : defaults
  const allowsV4 = tokens.includes('V4')
  const allowsV2V3Mixed = tokens.some((p) => p === 'V2' || p === 'V3' || p === 'MIXED')
  const v4Only = tokens.length === 1 && tokens[0] === 'V4'
  return { tokens, allowsV4, v4Only, allowsV2V3Mixed }
}

/** Map CLASSIC config protocol strings to SOR {@link Protocol} enum (AlphaRouter rejects unknown strings). */
export function mapClassicConfigProtocolsToSorProtocols(
  protocols: string[] | Protocol[] | undefined,
): Protocol[] {
  const raw =
    protocols && protocols.length > 0
      ? protocols.map((p) => String(p).trim().toUpperCase()).filter(Boolean)
      : defaultClassicProtocolTokens()
  const out: Protocol[] = []
  for (const token of raw) {
    if (token === 'V2') {out.push(Protocol.V2)}
    else if (token === 'V3') {out.push(Protocol.V3)}
    else if (token === 'V4') {out.push(Protocol.V4)}
    else if (token === 'MIXED') {out.push(Protocol.MIXED)}
  }
  if (out.length > 0) {
    return out
  }
  for (const token of defaultClassicProtocolTokens()) {
    if (token === 'V2') {out.push(Protocol.V2)}
    else if (token === 'V3') {out.push(Protocol.V3)}
    else if (token === 'V4') {out.push(Protocol.V4)}
    else if (token === 'MIXED') {out.push(Protocol.MIXED)}
  }
  return out.length > 0 ? out : [Protocol.V2, Protocol.V3, Protocol.MIXED]
}
