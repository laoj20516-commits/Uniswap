/**
 * Stable fixture filenames for PoolsService: `GetPair.<hash>.json` etc.
 * Address strings: `utilities/src/addresses` `getValidAddress` (lowercase wire form).
 * Node script `packages/uniswap/scripts/connectRestPoolsFixtureHash.mjs` mirrors this (keep algorithms aligned).
 */

import { getValidAddress } from 'utilities/src/addresses'

const UINT32_MOD = 0x1_0000_0000

function toUint32(n: number): number {
  const m = n % UINT32_MOD
  return m < 0 ? m + UINT32_MOD : m
}

/** XOR on low 32 bits without `^` (satisfies `no-bitwise`; matches uint32 `a ^ b`). */
function uint32Xor(a: number, b: number): number {
  const ua = toUint32(a)
  const ub = toUint32(b)
  let out = 0
  for (let i = 0; i < 32; i++) {
    const mask = 2 ** i
    const abit = Math.floor(ua / mask) % 2
    const bbit = Math.floor(ub / mask) % 2
    if (abit !== bbit) {
      out += mask
    }
  }
  return out
}

/** `Math.imul(a,b)` as unsigned 32-bit (same as `(Math.imul(a,b) >>> 0)` without `>>>`). */
function imulUint32ToUnsigned(a: number, b: number): number {
  return toUint32(Math.imul(a, b))
}

/** FNV-1a 32-bit over UTF-16 code units (same wire as `connectRestPoolsFixtureHash.mjs`). */
function fnv1a32(input: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h = uint32Xor(h, input.charCodeAt(i))
    h = imulUint32ToUnsigned(h, 0x01000193)
  }
  return h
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
export function poolsUnaryFixtureBasename(
  rpcMethod: string,
  wireJson: Record<string, unknown>,
): string {
  return `${rpcMethod}.${poolsFixtureId(wireJson)}.json`
}
