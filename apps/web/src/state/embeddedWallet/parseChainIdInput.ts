/**
 * Normalizes EIP-1193 / wagmi chain id payloads (decimal number, `0x` hex string, decimal string, bigint).
 * Returns `null` when input cannot be parsed to a finite integer chain id.
 */
function isValidParsedChainId(n: number): boolean {
  return Number.isSafeInteger(n) && n >= 0
}

export function parseChainIdInput(input: unknown): number | null {
  if (input === null || input === undefined) {
    return null
  }
  if (typeof input === 'bigint') {
    if (input < 0n || input > BigInt(Number.MAX_SAFE_INTEGER)) {
      return null
    }
    const n = Number(input)
    return isValidParsedChainId(n) ? n : null
  }
  if (typeof input === 'number') {
    return isValidParsedChainId(input) ? input : null
  }
  if (typeof input === 'string') {
    const s = input.trim()
    if (s === '') {
      return null
    }
    if (/^0x[0-9a-f]+$/i.test(s)) {
      const n = Number.parseInt(s, 16)
      return isValidParsedChainId(n) ? n : null
    }
    if (!/^\d+$/.test(s)) {
      return null
    }
    const dec = Number.parseInt(s, 10)
    return isValidParsedChainId(dec) ? dec : null
  }
  return null
}
