/**
 * NFT Filter Utilities
 *
 * Provides type-safe filter types and filter application functions for NFT queries.
 * Centralizes filter logic to reduce code duplication and improve maintainability.
 *
 * @module nftFilters
 */

import type { NftMarketplace } from '../../types/graphql.js'
import type { NFTAssetDataSourceStructure } from '../../types/dataSource.types.js'
import { getLogger } from '../../utils/logger.js'

/**
 * NFT Asset Trait Filter Input
 */
export interface NftAssetTraitFilter {
  name: string
  values: string[]
}

/**
 * NFT Assets Filter Input
 *
 * Matches GraphQL schema NftAssetsFilterInput type
 */
export interface NftAssetsFilter {
  /** Filter by specific token IDs */
  tokenIds?: string[] | null
  /** Filter by traits (name and values) */
  traits?: NftAssetTraitFilter[] | null
  /** Search by name or tokenId */
  tokenSearchQuery?: string | null
  /** Filter by listed/unlisted status */
  listed?: boolean | null
  /** Minimum price filter */
  minPrice?: string | null
  /** Maximum price filter */
  maxPrice?: string | null
  /** Filter by marketplaces */
  marketplaces?: NftMarketplace[] | null
}

/**
 * NFT Balance Asset Filter Input
 */
export interface NftBalanceAssetFilter {
  address: string
  tokenId: string
}

/**
 * NFT Balances Filter Input
 *
 * Matches GraphQL schema NftBalancesFilterInput type
 */
export interface NftBalancesFilter {
  /** Filter by collection addresses */
  addresses?: string[] | null
  /** Filter by specific assets (address and tokenId) */
  assets?: NftBalanceAssetFilter[] | null
  /** Filter out spam tokens */
  filterSpam?: boolean | null
}

/**
 * NFT Activity Filter Input
 *
 * Matches GraphQL schema NftActivityFilterInput type
 */
export interface NftActivityFilter {
  /** Filter by collection address */
  address?: string | null
  /** Filter by token ID */
  tokenId?: string | null
  /** Filter by activity types */
  activityTypes?: string[] | null
}

/**
 * Applies NFT assets filter to an array of NFTs
 *
 * Filters NFTs based on the provided filter criteria.
 * All filter conditions are combined with AND logic.
 *
 * @param nfts - Array of NFTs to filter
 * @param filter - Filter criteria
 * @param context - Optional context for logging
 * @returns Filtered array of NFTs
 *
 * @example
 * ```typescript
 * const filtered = applyNftAssetsFilter(nfts, {
 *   tokenIds: ['1', '2'],
 *   traits: [{ name: 'Color', values: ['Red'] }],
 *   minPrice: '0.1',
 *   maxPrice: '10',
 * })
 * ```
 */
export function applyNftAssetsFilter(
  nfts: NFTAssetDataSourceStructure[],
  filter: NftAssetsFilter | null | undefined,
  context?: { operation?: string; [key: string]: unknown }
): NFTAssetDataSourceStructure[] {
  if (!filter) {
    return nfts
  }

  let filtered = nfts

  // Filter by tokenIds
  if (filter.tokenIds && filter.tokenIds.length > 0) {
    filtered = filtered.filter((nft) => {
      const tokenId = nft.tokenId || ''
      return filter.tokenIds!.includes(tokenId)
    })
  }

  // Filter by traits (NftAssetTraitInput with name and values)
  if (filter.traits && filter.traits.length > 0) {
    filtered = filtered.filter((nft) => {
      const nftTraits = nft.traits || []
      return filter.traits!.some((filterTrait) =>
        nftTraits.some((nftTrait) =>
          nftTrait.name === filterTrait.name && nftTrait.value && filterTrait.values.includes(nftTrait.value)
        )
      )
    })
  }

  // Filter by tokenSearchQuery (search in name and tokenId)
  if (filter.tokenSearchQuery) {
    const queryLower = filter.tokenSearchQuery.toLowerCase().trim()
    if (queryLower.length > 0) {
      filtered = filtered.filter((nft) => {
        const name = (nft.name || '').toLowerCase()
        const tokenId = (nft.tokenId || '').toLowerCase()
        return name.includes(queryLower) || tokenId.includes(queryLower)
      })
    }
  }

  // Filter by listed status
  if (filter.listed !== undefined && filter.listed !== null) {
    filtered = filtered.filter((nft) => {
      const hasListings = nft.listings && Array.isArray(nft.listings) && nft.listings.length > 0
      return filter.listed ? hasListings : !hasListings
    })
  }

  // Filter by price range (minPrice and maxPrice)
  if (filter.minPrice || filter.maxPrice) {
    const minPrice = filter.minPrice ? parseFloat(filter.minPrice) : 0
    const maxPrice = filter.maxPrice ? parseFloat(filter.maxPrice) : Number.MAX_SAFE_INTEGER

    if (!isNaN(minPrice) && !isNaN(maxPrice) && minPrice <= maxPrice) {
      filtered = filtered.filter((nft) => {
        const listingPrice = nft.listings?.[0]?.price?.value || 0
        return listingPrice >= minPrice && listingPrice <= maxPrice
      })
    } else {
      if (context?.operation) {
        getLogger().warn(`${context.operation}: Invalid price range filter`, {
          ...context,
          minPrice: filter.minPrice,
          maxPrice: filter.maxPrice,
        })
      }
    }
  }

  // Filter by marketplaces
  if (filter.marketplaces && filter.marketplaces.length > 0) {
    filtered = filtered.filter((nft) => {
      const nftMarketplace = nft.listings?.[0]?.marketplace || nft.marketplace
      return nftMarketplace && filter.marketplaces!.includes(nftMarketplace as NftMarketplace)
    })
  }

  // Log filtering results if context provided
  if (context?.operation && nfts.length !== filtered.length) {
    getLogger().debug(`${context.operation}: Applied assets filter`, {
      ...context,
      originalCount: nfts.length,
      filteredCount: filtered.length,
      filterApplied: {
        tokenIds: filter.tokenIds?.length || 0,
        traits: filter.traits?.length || 0,
        tokenSearchQuery: filter.tokenSearchQuery || undefined,
        listed: filter.listed ?? undefined,
        minPrice: filter.minPrice || undefined,
        maxPrice: filter.maxPrice || undefined,
        marketplaces: filter.marketplaces?.length || 0,
      },
    })
  }

  return filtered
}

/**
 * Applies NFT balances filter to an array of balance objects
 *
 * Filters balances based on the provided filter criteria.
 * All filter conditions are combined with AND logic.
 *
 * @param balances - Array of balance objects with ownedAsset property
 * @param filter - Filter criteria
 * @param context - Optional context for logging
 * @returns Filtered array of balances
 *
 * @example
 * ```typescript
 * const filtered = applyNftBalancesFilter(balances, {
 *   addresses: ['0x...'],
 *   filterSpam: true,
 * })
 * ```
 */
export function applyNftBalancesFilter<T extends { ownedAsset: { collection?: { collectionId?: string; nftContracts?: Array<{ address?: string }> }; isSpam?: boolean; tokenId?: string } }>(
  balances: T[],
  filter: NftBalancesFilter | null | undefined,
  context?: { operation?: string; [key: string]: unknown }
): T[] {
  if (!filter) {
    return balances
  }

  let filtered = balances

  // Filter by collection addresses
  if (filter.addresses && filter.addresses.length > 0) {
    const lowerAddresses = filter.addresses.map((addr: string) => addr.toLowerCase())
    filtered = filtered.filter((balance) => {
      const collectionAddress =
        balance.ownedAsset.collection?.collectionId ||
        balance.ownedAsset.collection?.nftContracts?.[0]?.address ||
        ''
      return lowerAddresses.includes(collectionAddress.toLowerCase())
    })
  }

  // Filter by specific assets (NftBalanceAssetInput with address and tokenId)
  if (filter.assets && filter.assets.length > 0) {
    filtered = filtered.filter((balance) => {
      const assetAddress =
        balance.ownedAsset.collection?.collectionId ||
        balance.ownedAsset.collection?.nftContracts?.[0]?.address ||
        ''
      const assetTokenId = balance.ownedAsset.tokenId || ''
      return filter.assets!.some((asset) =>
        asset.address.toLowerCase() === assetAddress.toLowerCase() && asset.tokenId === assetTokenId
      )
    })
  }

  // Filter spam tokens if requested
  if (filter.filterSpam === true) {
    const beforeSpamFilter = filtered.length
    filtered = filtered.filter((balance) => {
      const isSpam = balance.ownedAsset.isSpam || false
      return !isSpam
    })
    if (context?.operation && beforeSpamFilter > filtered.length) {
      getLogger().debug(`${context.operation}: Filtered out ${beforeSpamFilter - filtered.length} spam tokens`, {
        ...context,
        beforeCount: beforeSpamFilter,
        afterCount: filtered.length,
      })
    }
  }

  // Log filtering results if context provided
  if (context?.operation && balances.length !== filtered.length) {
    getLogger().debug(`${context.operation}: Applied balances filter`, {
      ...context,
      originalCount: balances.length,
      filteredCount: filtered.length,
      filterApplied: {
        addresses: filter.addresses?.length || 0,
        assets: filter.assets?.length || 0,
        filterSpam: filter.filterSpam || false,
      },
    })
  }

  return filtered
}

/**
 * Applies NFT activity filter to an array of activity objects
 *
 * Filters activities based on the provided filter criteria.
 * All filter conditions are combined with AND logic.
 *
 * @param activities - Array of activity objects
 * @param filter - Filter criteria
 * @param context - Optional context for logging
 * @returns Filtered array of activities
 *
 * @example
 * ```typescript
 * const filtered = applyNftActivityFilter(activities, {
 *   address: '0x...',
 *   activityTypes: ['SALE', 'TRANSFER'],
 * })
 * ```
 */
export function applyNftActivityFilter<T extends { address?: string; tokenId?: string; type?: string }>(
  activities: T[],
  filter: NftActivityFilter | null | undefined,
  context?: { operation?: string; [key: string]: unknown }
): T[] {
  if (!filter) {
    return activities
  }

  let filtered = activities

  // Filter by address
  if (filter.address) {
    filtered = filtered.filter((activity) => {
      return activity.address?.toLowerCase() === filter.address!.toLowerCase()
    })
  }

  // Filter by tokenId
  if (filter.tokenId) {
    filtered = filtered.filter((activity) => {
      return activity.tokenId === filter.tokenId
    })
  }

  // Filter by activity types
  if (filter.activityTypes && filter.activityTypes.length > 0) {
    filtered = filtered.filter((activity) => {
      return activity.type && filter.activityTypes!.includes(activity.type)
    })
  }

  // Log filtering results if context provided
  if (context?.operation && activities.length !== filtered.length) {
    getLogger().debug(`${context.operation}: Applied activity filter`, {
      ...context,
      originalCount: activities.length,
      filteredCount: filtered.length,
      filterApplied: {
        address: filter.address || undefined,
        tokenId: filter.tokenId || undefined,
        activityTypes: filter.activityTypes?.length || 0,
      },
    })
  }

  return filtered
}

/**
 * Validates NFT filter input
 *
 * Performs basic validation on filter inputs to catch common errors early.
 *
 * @param filter - Filter to validate
 * @param filterType - Type of filter ('assets', 'balances', 'activity')
 * @returns Validation result with isValid flag and error message if invalid
 *
 * @example
 * ```typescript
 * const validation = validateNftFilter(filter, 'assets')
 * if (!validation.isValid) {
 *   getLogger().warn('Invalid filter', { error: validation.error })
 * }
 * ```
 */
export function validateNftFilter(
  filter: NftAssetsFilter | NftBalancesFilter | NftActivityFilter | null | undefined,
  filterType: 'assets' | 'balances' | 'activity'
): { isValid: boolean; error?: string } {
  if (!filter) {
    return { isValid: true }
  }

  // Validate price range for assets filter
  if (filterType === 'assets' && 'minPrice' in filter && 'maxPrice' in filter) {
    const minPrice = filter.minPrice ? parseFloat(filter.minPrice) : null
    const maxPrice = filter.maxPrice ? parseFloat(filter.maxPrice) : null

    if (minPrice !== null && maxPrice !== null) {
      if (isNaN(minPrice) || isNaN(maxPrice)) {
        return { isValid: false, error: 'Invalid price values: minPrice and maxPrice must be valid numbers' }
      }
      if (minPrice > maxPrice) {
        return { isValid: false, error: 'Invalid price range: minPrice must be less than or equal to maxPrice' }
      }
    }
  }

  // Validate trait filter for assets
  if (filterType === 'assets' && 'traits' in filter && filter.traits) {
    for (const trait of filter.traits) {
      if (!trait.name || trait.name.trim().length === 0) {
        return { isValid: false, error: 'Trait filter must have a non-empty name' }
      }
      if (!trait.values || trait.values.length === 0) {
        return { isValid: false, error: 'Trait filter must have at least one value' }
      }
    }
  }

  return { isValid: true }
}

