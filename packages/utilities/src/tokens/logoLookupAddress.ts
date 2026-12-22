/**
 * Tokens whose logo is not yet in Uniswap/assets at the on-chain address (e.g. upgraded USDC).
 * Logo resolution uses the alias address only — not for routing or balances.
 */
export const TOKEN_LOGO_LOOKUP_ADDRESS_ALIASES: Readonly<Record<string, string>> = {
  /** Circle native USDC (Ethereum) — assets repo still hosts legacy USDC logo path */
  '0x4c9edd5852cd905f086c759e8383e09bff1e68b3': '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
}

export function resolveTokenLogoLookupAddress(addressLower: string): string {
  const key = addressLower.toLowerCase()
  return TOKEN_LOGO_LOOKUP_ADDRESS_ALIASES[key] ?? key
}
