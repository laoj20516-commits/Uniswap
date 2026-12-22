/**
 * Local permissioned-token registry aligned with backend `permissionedTokens.registry.json`
 * and UniswapX `PERMISSIONED_TOKENS`.
 */
export type PermissionedTokenRecord = {
  chainId: number
  address: string
  symbol: string
  usesProxy?: boolean
  adapterAddress?: string
  kycUrl?: string
}

export const LOCAL_PERMISSIONED_TOKENS: readonly PermissionedTokenRecord[] = [
  {
    chainId: 1,
    address: '0x7712c34205737192402172409a8F7ccef8aA2AEc',
    symbol: 'BUIDL',
    usesProxy: true,
    kycUrl: 'https://www.securitize.io/blackrock/BUIDL',
  },
]

export function findPermissionedToken(
  chainId: number | undefined,
  tokenAddress: string | undefined,
): PermissionedTokenRecord | undefined {
  if (chainId === undefined || !tokenAddress) {
    return undefined
  }
  const needle = tokenAddress.toLowerCase()
  return LOCAL_PERMISSIONED_TOKENS.find(
    (token) => token.chainId === chainId && token.address.toLowerCase() === needle,
  )
}

export function listPermissionedTokenAddressesForChain(chainId: number | undefined): string[] {
  if (chainId === undefined) {
    return []
  }
  return LOCAL_PERMISSIONED_TOKENS.filter((token) => token.chainId === chainId).map(
    (token) => token.address,
  )
}

export function isKnownPermissionedTokenAddress(
  chainId: number | undefined,
  tokenAddress: string | undefined,
): boolean {
  return findPermissionedToken(chainId, tokenAddress) !== undefined
}
