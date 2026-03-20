/**
 * Cache ID formats used by backend for NftBalance (Query.nftBalances vs Portfolio.nftBalances).
 * Shared by wallet useNFT and web useWebNFT for readFragment lookup.
 */
export function getNftBalanceCacheIds(
  owner: string,
  contractAddress: string,
  tokenId: string
): [string, string] {
  const o = owner.toLowerCase()
  const a = contractAddress.toLowerCase()
  const t = String(tokenId)
  return [
    `NftBalance:nftBalance:${o}:${a}:${t}`,
    `NftBalance:nft_balance_${a}:${t}_${o}`,
  ]
}
