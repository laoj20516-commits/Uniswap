/**
 * Stable fixture filenames for PoolsService: `GetPair.<hash>.json` etc.
 * Address strings: `utilities/src/addresses` `getValidAddress` (lowercase wire form).
 * Node script `scripts/connectRestPoolsFixtureHash.mjs` mirrors that normalization (see comment there).
 */

import { getValidAddress } from 'utilities/src/addresses'

function fnv1a32(input: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

/** Normalize valid EVM address strings via `getValidAddress` (lowercase); recurse into objects/arrays. */
export function normalizeAddressesDeep(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value
  }
  if (typeof value === 'string') {
    const normalized = getValidAddress(value, false, false, false)
    if (normalized !== null) {
      return normalized
    }
    return value
  }
  if (Array.isArray(value)) {
    return value.map(normalizeAddressesDeep)
  }
  if (typeof value === 'object') {
    const o = value as Record<string, unknown>
    const keys = Object.keys(o).sort()
    const out: Record<string, unknown> = {}
    for (const k of keys) {
      out[k] = normalizeAddressesDeep(o[k])
    }
    return out
  }
  return value
}

export function stableStringifyNormalizedJson(value: unknown): string {
  return JSON.stringify(normalizeAddressesDeep(value))
}

/** 16 hex chars — dual FNV-1a on serialized payload (sync, RN-safe). */
export function poolsFixtureId(wireJson: Record<string, unknown>): string {
  const s = stableStringifyNormalizedJson(wireJson)
  const a = fnv1a32(s)
  const b = fnv1a32(`${s}|poolsFixture`)
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0')
}

/**
 * @param rpcMethod - Unary RPC name, e.g. `GetPair`, `ListPools` (last segment of `/v2/.../GetPair`).
 */
export function poolsUnaryFixtureBasename(rpcMethod: string, wireJson: Record<string, unknown>): string {
  return `${rpcMethod}.${poolsFixtureId(wireJson)}.json`
}
