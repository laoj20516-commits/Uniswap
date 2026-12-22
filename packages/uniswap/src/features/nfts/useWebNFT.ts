import { useApolloClient } from '@apollo/client'
import { useMemo } from 'react'
import {
  NftBalanceLookupFragmentDoc,
  useNftBalanceQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { GqlResult } from 'uniswap/src/data/types'
import { getNftBalanceCacheIds } from 'uniswap/src/features/nfts/nftBalanceCache'
import { GQLNftAsset } from 'uniswap/src/features/nfts/types'

/**
 * Web-side hook: fetch a single NFT by owner + contract + tokenId.
 * Uses readFragment(NftBalanceLookup) first for cache; falls back to NftBalance query.
 */
export function useWebNFT(
  owner: string | undefined,
  contractAddress: string | undefined,
  tokenId: string | undefined,
): GqlResult<GQLNftAsset | undefined> {
  const client = useApolloClient()

  const cacheIds = useMemo((): [string, string] | null => {
    if (!owner || !contractAddress || !tokenId) {
      return null
    }
    return getNftBalanceCacheIds(owner, contractAddress, tokenId)
  }, [owner, contractAddress, tokenId])

  const cached = useMemo((): { ownedAsset?: GQLNftAsset } | null => {
    if (!client || !cacheIds) {
      return null
    }
    for (const id of cacheIds) {
      try {
        const data = client.cache.readFragment<{ id: string; ownedAsset?: GQLNftAsset }>({
          fragment: NftBalanceLookupFragmentDoc,
          fragmentName: 'NftBalanceLookup',
          id,
        })
        if (data?.ownedAsset) {
          return data
        }
      } catch {
        continue
      }
    }
    return null
  }, [client, cacheIds])

  const skipQuery = !owner || !contractAddress || !tokenId || !!cached?.ownedAsset

  const { data, loading, refetch } = useNftBalanceQuery({
    variables: {
      ownerAddress: owner ?? '',
      filter: { assets: [{ address: contractAddress ?? '', tokenId: tokenId ?? '' }] },
      first: 1,
    },
    skip: skipQuery,
  })

  const nftFromQuery = useMemo(() => {
    if (cached?.ownedAsset) {
      return cached.ownedAsset
    }
    const node = data?.nftBalances?.edges?.[0]?.node
    const asset = node?.ownedAsset
    if (!asset) {
      return undefined
    }
    if (
      (asset as { nftContract?: { address?: string } }).nftContract?.address === contractAddress &&
      (asset as { tokenId?: string }).tokenId === tokenId
    ) {
      return asset as GQLNftAsset
    }
    return undefined
  }, [cached, data, contractAddress, tokenId])

  const refetchFn = useMemo(() => {
    if (cached?.ownedAsset) {
      return (): void => {
        client.refetchQueries({ include: ['NftBalance', 'Nfts'] }).catch(() => {})
      }
    }
    return refetch
  }, [client, cached?.ownedAsset, refetch])

  return {
    data: nftFromQuery,
    loading: skipQuery ? false : loading,
    refetch: refetchFn,
  }
}
