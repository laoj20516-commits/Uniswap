/**
 * NFT Index Utilities
 *
 * Provides indexing utilities for efficient NFT queries, especially for
 * large datasets. Creates indexes by collection, owner, and other common
 * query patterns.
 *
 * @module nftIndex
 */

import type { NFTAssetDataSourceStructure } from '../../types/dataSource.types.js'
import type { Chain } from '../../types/chain.js'

/**
 * NFT index structure for fast lookups
 */
export interface NftIndex {
  /** Index by collection address -> NFTs */
  byCollection: Map<string, NFTAssetDataSourceStructure[]>
  /** Index by owner address -> NFTs */
  byOwner: Map<string, NFTAssetDataSourceStructure[]>
  /** Index by tokenId -> NFT */
  byTokenId: Map<string, NFTAssetDataSourceStructure>
  /** Index by chain -> NFTs */
  byChain: Map<Chain, NFTAssetDataSourceStructure[]>
  /** All NFTs in the index */
  all: NFTAssetDataSourceStructure[]
}

/**
 * Creates an index from NFT data for fast queries
 *
 * Builds multiple indexes (by collection, owner, tokenId, chain) to enable
 * fast lookups without scanning the entire dataset.
 *
 * @param nfts - Array of NFT data structures
 * @returns Index structure with multiple lookup maps
 *
 * @example
 * ```typescript
 * const index = createNftIndex(allNfts)
 * const collectionNfts = index.byCollection.get(collectionAddress) || []
 * ```
 */
export function createNftIndex(nfts: NFTAssetDataSourceStructure[]): NftIndex {
  const index: NftIndex = {
    byCollection: new Map(),
    byOwner: new Map(),
    byTokenId: new Map(),
    byChain: new Map(),
    all: nfts,
  }

  for (const nft of nfts) {
    // Index by collection
    const collectionId = nft.collection?.id || nft.collectionAddress || ''
    if (collectionId) {
      const collectionKey = collectionId.toLowerCase()
      if (!index.byCollection.has(collectionKey)) {
        index.byCollection.set(collectionKey, [])
      }
      index.byCollection.get(collectionKey)!.push(nft)
    }

    // Index by owner
    const owner = (nft.ownerAddress || nft.owner) as string | undefined
    if (owner && typeof owner === 'string') {
      const ownerKey = owner.toLowerCase()
      if (!index.byOwner.has(ownerKey)) {
        index.byOwner.set(ownerKey, [])
      }
      index.byOwner.get(ownerKey)!.push(nft)
    }

    // Index by tokenId
    if (nft.tokenId) {
      const tokenKey = `${nft.collection?.id || nft.collectionAddress || ''}:${nft.tokenId}`.toLowerCase()
      index.byTokenId.set(tokenKey, nft)
    }

    // Index by chain
    if (nft.chain) {
      if (!index.byChain.has(nft.chain)) {
        index.byChain.set(nft.chain, [])
      }
      index.byChain.get(nft.chain)!.push(nft)
    }
  }

  return index
}

/**
 * Gets NFTs for a collection from index
 *
 * @param index - NFT index
 * @param collectionAddress - Collection address to query
 * @returns Array of NFTs in the collection
 */
export function getNftsByCollection(
  index: NftIndex,
  collectionAddress: string
): NFTAssetDataSourceStructure[] {
  const key = collectionAddress.toLowerCase()
  return index.byCollection.get(key) || []
}

/**
 * Gets NFTs for an owner from index
 *
 * @param index - NFT index
 * @param ownerAddress - Owner address to query
 * @returns Array of NFTs owned by the address
 */
export function getNftsByOwner(index: NftIndex, ownerAddress: string): NFTAssetDataSourceStructure[] {
  const key = ownerAddress.toLowerCase()
  return index.byOwner.get(key) || []
}

/**
 * Gets NFT by tokenId from index
 *
 * @param index - NFT index
 * @param collectionAddress - Collection address
 * @param tokenId - Token ID
 * @returns NFT if found, undefined otherwise
 */
export function getNftByTokenId(
  index: NftIndex,
  collectionAddress: string,
  tokenId: string
): NFTAssetDataSourceStructure | undefined {
  const key = `${collectionAddress}:${tokenId}`.toLowerCase()
  return index.byTokenId.get(key)
}

/**
 * Gets NFTs for a chain from index
 *
 * @param index - NFT index
 * @param chain - Chain to query
 * @returns Array of NFTs on the chain
 */
export function getNftsByChain(index: NftIndex, chain: Chain): NFTAssetDataSourceStructure[] {
  return index.byChain.get(chain) || []
}

