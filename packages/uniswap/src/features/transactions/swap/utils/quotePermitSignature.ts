/**
 * Local Trading API extension: `/v1/quote` may include `permitSignature` when a
 * connect-flow Permit2 signature was stored and matches the returned `permitData`.
 */

export function getQuotePermitSignature(quote: object | null | undefined): string | undefined {
  if (!quote || typeof quote !== 'object') {
    return undefined
  }
  if (!('permitSignature' in quote)) {
    return undefined
  }
  const signature = quote.permitSignature
  return typeof signature === 'string' && signature.startsWith('0x') && signature.length > 2
    ? signature
    : undefined
}
