/**
 * Pools ConnectRPC ProtocolVersion normalization.
 *
 * Connect / protobuf JSON often sends enum *names* (`PROTOCOL_VERSION_V4`) while
 * `@uniswap/client-pools` `ProtocolVersion` is numeric (V4 = 3). Services that use
 * `.includes(ProtocolVersion.V4)` must coerce first or V4 branches never run.
 */

import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'

/**
 * Normalize one protocol version to the numeric pools.v1.ProtocolVersion enum.
 * Accepts numbers, short labels (`V4`), proto names (`PROTOCOL_VERSION_V4`), and digit strings.
 */
export function normalizePoolsProtocolVersion(raw: unknown): ProtocolVersion | undefined {
  if (raw === undefined || raw === null || raw === '') {
    return undefined
  }
  if (typeof raw === 'number') {
    if (raw === ProtocolVersion.V2) {
      return ProtocolVersion.V2
    }
    if (raw === ProtocolVersion.V3) {
      return ProtocolVersion.V3
    }
    if (raw === ProtocolVersion.V4) {
      return ProtocolVersion.V4
    }
    if (raw === ProtocolVersion.UNSPECIFIED) {
      return ProtocolVersion.UNSPECIFIED
    }
    return undefined
  }
  if (typeof raw === 'string') {
    const u = raw.trim().toUpperCase()
    if (u === 'PROTOCOL_VERSION_V2' || u === 'V2' || u === '1') {
      return ProtocolVersion.V2
    }
    if (u === 'PROTOCOL_VERSION_V3' || u === 'V3' || u === '2') {
      return ProtocolVersion.V3
    }
    if (u === 'PROTOCOL_VERSION_V4' || u === 'V4' || u === '3') {
      return ProtocolVersion.V4
    }
    if (u === 'PROTOCOL_VERSION_UNSPECIFIED' || u === 'UNSPECIFIED' || u === '0') {
      return ProtocolVersion.UNSPECIFIED
    }
    return undefined
  }
  return undefined
}

/**
 * Normalize a repeated protocolVersions field; drops unrecognized entries.
 * Empty input → empty array (callers treat empty as “all versions”).
 */
export function normalizePoolsProtocolVersions(raw: unknown): ProtocolVersion[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return []
  }
  const out: ProtocolVersion[] = []
  for (const item of raw) {
    const v = normalizePoolsProtocolVersion(item)
    if (v !== undefined && v !== ProtocolVersion.UNSPECIFIED) {
      out.push(v)
    }
  }
  return out
}
