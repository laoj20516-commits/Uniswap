/**
 * Resolve V2/V3 pool/pair contract address (42-char) from a pool reference id.
 * Aligns quote refresh, poolService transforms, and GraphQL cleanup on one path.
 */
import { getPoolIdToAddressMap } from '../graphql/services/localDataService.js'

/** Normalize 64/66-char pool id to 66-char (0x + 64 hex). */
export function normalizePoolId64(poolId: string): string | null {
  const t = poolId.trim().toLowerCase()
  if (/^0x[a-f0-9]{64}$/.test(t)) {
    return t
  }
  if (/^0x[a-f0-9]{62}$/.test(t)) {
    return `0x00${t.slice(2)}`
  }
  return null
}

function extractPoolIdPart(poolRef: string): string {
  const trimmed = poolRef.trim()
  if (!trimmed) {
    return ''
  }
  if (trimmed.includes(':')) {
    return trimmed.split(':').slice(1).join(':').trim()
  }
  return trimmed
}

/**
 * bytes32(left-padded address) form: 0x + 24 zero bytes + 20-byte contract address.
 * V4 PoolManager ids are 64-char but not left-padded — do not treat those as contract addresses.
 */
export function isBytes32LeftPaddedAddressPoolId(poolId64: string): boolean {
  return /^0x0{24}[a-f0-9]{40}$/.test(poolId64.trim().toLowerCase())
}

/**
 * Resolve a V2 pair or V3 pool contract address for on-chain reads / quote refresh.
 * Returns null for V4-style 64-char pool ids (no standalone 42-char pool contract).
 */
export function resolveV2V3PoolContractAddress(chainId: number, poolRef: string): string | null {
  const part = extractPoolIdPart(poolRef)
  if (!part.startsWith('0x')) {
    return null
  }
  const lower = part.toLowerCase()
  if (/^0x[a-f0-9]{40}$/.test(lower)) {
    return lower
  }
  const id64 = normalizePoolId64(part)
  if (!id64) {
    return null
  }
  if (!isBytes32LeftPaddedAddressPoolId(id64)) {
    return null
  }
  const map = getPoolIdToAddressMap(chainId)
  return map[id64] ?? null
}
