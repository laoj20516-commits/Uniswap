/**
 * Normalizes EIP-1193 / wagmi chain id payloads (decimal number, `0x` hex string, decimal string, bigint).
 * Returns `null` when input cannot be parsed to a finite integer chain id.
 */
export function parseChainIdInput(input: unknown): number | null {
  if (input === null || input === undefined) {
    return null
  }
  if (typeof input === 'bigint') {
    const n = Number(input)
    return Number.isFinite(n) ? n : null
  }
  if (typeof input === 'number') {
    return Number.isFinite(input) ? input : null
  }
  if (typeof input === 'string') {
    const s = input.trim()
    if (s === '') {
      return null
    }
    if (/^0x[0-9a-f]+$/i.test(s)) {
      return Number.parseInt(s, 16)
    }
    const dec = Number.parseInt(s, 10)
    return Number.isFinite(dec) ? dec : null
  }
  return null
}
