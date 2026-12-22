/**
 * Classic Routing API / URA CLASSIC config: `protocols[]` 与 Lambda、packages/routing-api E2E 对齐。
 * - 未指定时等价于 v2,v3,mixed（不含 v4），与 `parseClassicProtocolsParam` 默认一致。
 */

export const DEFAULT_CLASSIC_PROTOCOL_TOKENS = ['V2', 'V3', 'MIXED'] as const

export interface ClassicProtocolFlags {
  tokens: string[]
  allowsV4: boolean
  v4Only: boolean
  allowsV2V3Mixed: boolean
}

export function classicProtocolFlagsFromConfigProtocols(protocols: string[] | undefined): ClassicProtocolFlags {
  const raw =
    protocols && protocols.length > 0
      ? protocols.map((p) => String(p).trim().toUpperCase()).filter(Boolean)
      : [...DEFAULT_CLASSIC_PROTOCOL_TOKENS]
  const tokens = raw.length > 0 ? raw : [...DEFAULT_CLASSIC_PROTOCOL_TOKENS]
  const allowsV4 = tokens.includes('V4')
  const allowsV2V3Mixed = tokens.some((p) => p === 'V2' || p === 'V3' || p === 'MIXED')
  const v4Only = tokens.length === 1 && tokens[0] === 'V4'
  return { tokens, allowsV4, v4Only, allowsV2V3Mixed }
}
