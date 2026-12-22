/**
 * Normalize Uniswap V4 pool id to bytes32 (`0x` + 64 hex).
 * localPools / subgraph often omit leading zero nibbles (62 hex → 64 chars total).
 */
export function normalizeV4PoolIdBytes32Loose(poolId: string): string | null {
  const trimmed = poolId.trim().toLowerCase()
  const hex = trimmed.startsWith('0x') ? trimmed.slice(2) : trimmed
  if (!/^[0-9a-f]+$/.test(hex) || hex.length === 0 || hex.length > 64) {
    return null
  }
  return `0x${hex.padStart(64, '0')}`
}
