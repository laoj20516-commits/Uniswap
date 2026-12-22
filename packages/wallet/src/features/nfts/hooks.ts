import { useApolloClient } from '@apollo/client'
import { useMemo } from 'react'
import { useSelector } from 'react-redux'
import { PollingInterval } from 'uniswap/src/constants/misc'
import {
  NftBalanceLookupFragmentDoc,
  useNftsQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { GqlResult } from 'uniswap/src/data/types'
import { getNftBalanceCacheIds } from 'uniswap/src/features/nfts/nftBalanceCache'
import { GQLNftAsset } from 'uniswap/src/features/nfts/types'
import { selectNftsVisibility } from 'uniswap/src/features/visibility/selectors'
import { EMPTY_NFT_ITEM, HIDDEN_NFTS_ROW } from 'wallet/src/features/nfts/constants'
import { NFTItem } from 'wallet/src/features/nfts/types'
import { getIsNftHidden } from 'wallet/src/features/nfts/utils'

export function useNFT(
  owner?: Address,
  address?: Address,
  tokenId?: string,
): GqlResult<GQLNftAsset> {
  const client = useApolloClient()

  const cacheIds = useMemo((): [string, string] | null => {
    if (!owner || !address || !tokenId) {
      return null
    }
    return getNftBalanceCacheIds(owner, address, tokenId)
  }, [owner, address, tokenId])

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

  const skipQuery = !owner || !!cached?.ownedAsset

  const { data, loading, refetch } = useNftsQuery({
    variables: { ownerAddress: owner ?? '' },
    pollInterval: PollingInterval.Slow,
    skip: skipQuery,
  })

  const nftFromQuery = useMemo(() => {
    if (cached?.ownedAsset) {
      return cached.ownedAsset
    }
    const conn = data?.portfolios?.[0]?.nftBalances
    const edges =
      conn && 'edges' in conn
        ? (
            conn as {
              edges: Array<{
                node?: { ownedAsset?: { nftContract?: { address?: string }; tokenId?: string } }
              }>
            }
          ).edges
        : []
    const node = edges.find(
      (edge: {
        node?: { ownedAsset?: { nftContract?: { address?: string }; tokenId?: string } }
      }) =>
        edge?.node?.ownedAsset?.nftContract?.address === address &&
        edge?.node?.ownedAsset?.tokenId === tokenId,
    )?.node
    return (node?.ownedAsset ?? undefined) as GQLNftAsset | undefined
  }, [cached, data, address, tokenId])

  const refetchFn = useMemo((): (() => void) | typeof refetch => {
    if (cached?.ownedAsset) {
      return (): void => {
        client.refetchQueries({ include: ['Nfts'] }).catch(() => undefined)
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

// Apply to NFTs fetched from API hidden filter, which is stored in Redux
export function useGroupNftsByVisibility(
  nftDataItems: Array<NFTItem> | undefined,
  showHidden: boolean,
  allPagesFetched: boolean,
): {
  nfts: Array<NFTItem | string>
  numHidden: number
  numShown: number
} {
  const nftVisibility = useSelector(selectNftsVisibility)
  return useMemo(() => {
    const { shown, hidden } = (nftDataItems ?? []).reduce<{
      shown: NFTItem[]
      hidden: NFTItem[]
    }>(
      (acc, item) => {
        const isNftHidden = getIsNftHidden({
          contractAddress: item.contractAddress,
          tokenId: item.tokenId,
          isSpam: item.isSpam,
          nftVisibility,
        })
        if (isNftHidden) {
          acc.hidden.push(item)
        } else {
          acc.shown.push(item)
        }
        return acc
      },
      { shown: [], hidden: [] },
    )
    return {
      nfts: [
        ...shown,
        ...((hidden.length &&
          allPagesFetched && [
            // to fill the gap for odd number of shown elements in 2 columns layout
            ...(shown.length % 2 ? [EMPTY_NFT_ITEM] : []),
            HIDDEN_NFTS_ROW,
          ]) ||
          []),
        ...((showHidden && allPagesFetched && hidden) || []),
      ],
      numHidden: hidden.length,
      numShown: shown.length,
    }
  }, [nftDataItems, nftVisibility, showHidden, allPagesFetched])
}
