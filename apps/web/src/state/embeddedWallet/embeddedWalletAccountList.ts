/**
 * Primary address first, then linked; filters non-hex strings; de-duplicates by lowercase.
 */
export function buildEmbeddedWalletAccountAddresses(
  walletAddress: string | null,
  linkedWalletAddresses: string[] | null | undefined,
): string[] {
  const linked = linkedWalletAddresses ?? []
  const ordered = [walletAddress, ...linked].filter(
    (x): x is string => typeof x === 'string' && x.startsWith('0x'),
  )
  const seen = new Set<string>()
  const out: string[] = []
  for (const a of ordered) {
    const k = a.toLowerCase()
    if (!seen.has(k)) {
      seen.add(k)
      out.push(a)
    }
  }
  return out
}
