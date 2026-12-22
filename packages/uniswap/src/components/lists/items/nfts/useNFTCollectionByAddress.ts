import { useMemo } from 'react'
import {
  NFTCollectionOption,
  OnchainItemListOptionType,
} from 'uniswap/src/components/lists/items/types'
import {
  CollectionQuery,
  useCollectionQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { fromGraphQLChain } from 'uniswap/src/features/chains/utils'

type CollectionNode = NonNullable<
  NonNullable<NonNullable<CollectionQuery['nftCollections']>['edges']>[number]
>['node']

function nodeToOption(
  node: CollectionNode,
  chainId: UniverseChainId,
  address: Address,
): NFTCollectionOption {
  return {
    type: OnchainItemListOptionType.NFTCollection,
    chainId,
    address,
    name: node?.name ?? '',
    imageUrl: node?.image?.url ?? null,
    isVerified: Boolean(node?.isVerified),
  }
}

/** WEB-6283: Fetch NFT collection details by chainId+address. Single result. */
export function useNFTCollectionByAddress(
  chainId: UniverseChainId,
  address: Address,
  skip = false,
): { data: NFTCollectionOption | null; loading: boolean } {
  const addresses = useMemo(() => (skip ? [] : [address]), [address, skip])
  const { data, loading } = useCollectionQuery({
    variables: { addresses },
    skip: skip || addresses.length === 0,
  })

  const option = useMemo(() => {
    const edges = data?.nftCollections?.edges ?? []
    for (const { node } of edges) {
      const contract = node?.nftContracts?.find(
        (c) =>
          c?.address?.toLowerCase() === address.toLowerCase() &&
          fromGraphQLChain(c.chain) === chainId,
      )
      if (contract) {
        return nodeToOption(node, chainId, address)
      }
    }
    return null
  }, [data, chainId, address])

  return { data: option, loading }
}

/** WEB-6283: Batch hydrate minimal NFT search results (chainId+address) to full NFTCollectionOption[]. */
export function useNFTCollectionsByAddresses(
  results: Array<{ chainId: UniverseChainId; address: Address }>,
): { options: NFTCollectionOption[]; loading: boolean } {
  const addresses = useMemo(() => results.map((r) => r.address), [results])
  const { data, loading } = useCollectionQuery({
    variables: { addresses },
    skip: results.length === 0,
  })

  const options = useMemo(() => {
    const edges = data?.nftCollections?.edges ?? []
    const optionMap = new Map<string, NFTCollectionOption>()
    for (const { node } of edges) {
      const contracts = node?.nftContracts ?? []
      for (const contract of contracts) {
        if (!contract?.address) {
          continue
        }
        const chainId = fromGraphQLChain(contract.chain)
        if (chainId == null) {
          continue
        }
        const key = `${chainId}:${contract.address.toLowerCase()}`
        if (!optionMap.has(key)) {
          optionMap.set(key, nodeToOption(node, chainId, contract.address as Address))
        }
      }
    }
    return results.map((r): NFTCollectionOption => {
      const key = `${r.chainId}:${r.address.toLowerCase()}`
      return (
        optionMap.get(key) ?? {
          type: OnchainItemListOptionType.NFTCollection,
          chainId: r.chainId,
          address: r.address,
          name: '',
          imageUrl: null,
          isVerified: false,
        }
      )
    })
  }, [data, results])

  return { options, loading }
}
