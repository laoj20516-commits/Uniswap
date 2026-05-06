/**
 * Mirrors `packages/uniswap/src/data/rest/fixtures/connectRestPoolsFixtureHash.ts` + utilities `getValidAddress(..., false, false, false)`.
 * @see packages/utilities/src/addresses/index.ts — keep string normalization aligned with `getValidAddress` (no checksum, no log).
 */

const HEX_ADDRESS_REGEX = /^0x[0-9a-fA-F]{40}$/

function ensureLeading0x(input) {
  return input.startsWith('0x') || input.startsWith('0X') ? input : `0x${input}`
}

function isSolanaAddress(address) {
  const trimmed = address.trim()
  if (trimmed.startsWith('0x') || trimmed.startsWith('0X')) {
    return false
  }
  if (trimmed.length >= 32 && trimmed.length <= 44) {
    const base58Pattern = /^[1-9A-HJ-NP-Za-km-z]+$/
    if (base58Pattern.test(trimmed)) {
      return true
    }
  }
  return false
}

/** Same contract as `getValidAddress(s, false, false, false)` in utilities. */
function getValidAddressWireLower(s) {
  try {
    if (!s) {
      return null
    }
    const trimmed = s.trim()
    if (isSolanaAddress(trimmed)) {
      return null
    }
    const with0x = ensureLeading0x(trimmed)
    if (!HEX_ADDRESS_REGEX.test(with0x)) {
      throw new Error('Address has an invalid format')
    }
    return with0x.toLowerCase()
  } catch {
    return null
  }
}

const UINT32_MOD = 0x1_0000_0000

function toUint32(n) {
  const m = n % UINT32_MOD
  return m < 0 ? m + UINT32_MOD : m
}

/** XOR on low 32 bits without `^` (same as TS `connectRestPoolsFixtureHash.ts`). */
function uint32Xor(a, b) {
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

function imulUint32ToUnsigned(a, b) {
  return toUint32(Math.imul(a, b))
}

function fnv1a32(input) {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h = uint32Xor(h, input.charCodeAt(i))
    h = imulUint32ToUnsigned(h, 0x01000193)
  }
  return h
}

export function normalizeAddressesDeep(value) {
  if (value === null || value === undefined) {
    return value
  }
  if (typeof value === 'string') {
    const n = getValidAddressWireLower(value)
    return n ?? value
  }
  if (Array.isArray(value)) {
    return value.map(normalizeAddressesDeep)
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort()
    const out = {}
    for (const k of keys) {
      out[k] = normalizeAddressesDeep(value[k])
    }
    return out
  }
  return value
}

export function stableStringifyNormalizedJson(value) {
  return JSON.stringify(normalizeAddressesDeep(value))
}

export function poolsFixtureId(wireJson) {
  const s = stableStringifyNormalizedJson(wireJson)
  const a = fnv1a32(s)
  const b = fnv1a32(`${s}|poolsFixture`)
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0')
}

export function poolsUnaryFixtureBasename(rpcMethod, wireJson) {
  return `${rpcMethod}.${poolsFixtureId(wireJson)}.json`
}
