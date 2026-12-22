/**
 * Nft Asset Resolver
 *
 * Resolves NftAsset type with all field resolvers
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { Chain } from '../../types/chain.js'
import type { Currency, Maybe, MediaType } from '../../types/graphql.js'
import { getLogger } from '../../utils/logger.js'
import { cleanUrl } from '../utils/cleanup.js'
import { AddressValidator } from '../utils/validation.js'
import { getTokenProtectionInfo } from '../services/protectionInfoService.js'
import { Currency as CurrencyEnum, GraphQLTypename } from '../../types/graphql.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
/**
 * NftAsset parent type with extended fields
 */
export interface NftAssetParent {
  id?: string
  tokenId?: string
  name?: string
  description?: string
  chain?: Chain
  image?: ResolversParentTypes['Image'] | string | null
  thumbnail?: ResolversParentTypes['Image'] | string | null
  smallImage?: ResolversParentTypes['Image'] | string | null
  originalImage?: ResolversParentTypes['Image'] | string | null
  imageUrl?: string | null | undefined
  thumbnailUrl?: string | null | undefined
  smallImageUrl?: string | null | undefined
  animationUrl?: string
  ownerAddress?: string
  owner?: string
  isSpam?: boolean
  collection?: ResolversParentTypes['NftCollection'] | null
  nftContract?: ResolversParentTypes['NftContract'] | null
  traits?: Array<{
    id?: string
    name?: string
    rarity?: number
    value?: string
  }> | null
  rarities?: Array<{
    id?: string
    score?: number
    rank?: number
    provider?: string
    value?: number | string
  }> | null
  listings?: Array<{
    id?: string
    price?: {
      value?: number
      currency?: string
    }
    marketplace?: string
  }> | null
  [key: string]: unknown
}

/**
 * Generate ID for NftAsset
 */
function generateNftAssetId(parent: NftAssetParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `nftAsset:${timestamp}:${randomString}`
  }

  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  const address = parent.collection?.collectionId || parent.collection?.id || parent.nftContract?.address || 'unknown'
  const tokenId = parent.tokenId || 'unknown'
  const chain = parent.chain || 'unknown'

  return `nftAsset:${chain}:${address.toLowerCase()}:${tokenId}`
}

/**
 * Helper function to resolve Image field from multiple possible formats
 * Supports:
 * - { image: { id, url } } (Image object)
 * - { imageUrl: "..." } (string URL)
 * - { image: "..." } (string format)
 */
function resolveImageField(
  parent: NftAssetParent,
  imageField: ResolversParentTypes['Image'] | string | null | undefined,
  imageUrlField: string | null | undefined,
  fieldName: 'image' | 'thumbnail' | 'smallImage' | 'originalImage',
  assetId?: string
): Maybe<ResolversParentTypes['Image']> {
  const assetIdValue = assetId || parent.id || generateNftAssetId(parent)
  const imageId = `${assetIdValue}_${fieldName}`

  // Check if image is already an Image object with url
  if (imageField && typeof imageField === 'object' && 'url' in imageField && imageField.url) {
    const cleanedUrl = cleanUrl(imageField.url)
    if (!cleanedUrl) {
      return undefined
    }
    return {
      id: imageField.id || imageId,
      url: cleanedUrl,
      __typename: GraphQLTypename.Image,
    } as ResolversParentTypes['Image']
  }

  // Check if image is a string
  if (imageField && typeof imageField === 'string') {
    const cleanedUrl = cleanUrl(imageField)
    if (!cleanedUrl) {
      return undefined
    }
    return {
      id: imageId,
      url: cleanedUrl,
      __typename: GraphQLTypename.Image,
    } as ResolversParentTypes['Image']
  }

  // Check for imageUrl field (from local data source)
  if (imageUrlField) {
    const cleanedUrl = cleanUrl(imageUrlField)
    if (!cleanedUrl) {
      return undefined
    }
    return {
      id: imageId,
      url: cleanedUrl,
      __typename: GraphQLTypename.Image,
    } as ResolversParentTypes['Image']
  }

  return undefined
}

/**
 * Resolve NftAsset.image field
 */
function resolveNftAssetImage(parent: NftAssetParent): Maybe<ResolversParentTypes['Image']> {
  return resolveImageField(parent, parent.image, parent.imageUrl, 'image', parent.id)
}

/**
 * Resolve NftAsset.thumbnail field
 */
function resolveNftAssetThumbnail(parent: NftAssetParent): Maybe<ResolversParentTypes['Image']> {
  return resolveImageField(parent, parent.thumbnail, parent.thumbnailUrl, 'thumbnail', parent.id)
}

/**
 * Resolve NftAsset.smallImage field
 */
function resolveNftAssetSmallImage(parent: NftAssetParent): Maybe<ResolversParentTypes['Image']> {
  return resolveImageField(parent, parent.smallImage, parent.smallImageUrl, 'smallImage', parent.id)
}

/**
 * Resolve NftAsset.originalImage field
 */
function resolveNftAssetOriginalImage(parent: NftAssetParent): Maybe<ResolversParentTypes['Image']> {
  // originalImage typically uses the same source as image
  return resolveImageField(parent, parent.originalImage || parent.image, parent.imageUrl, 'originalImage', parent.id)
}

/**
 * Resolve NftAsset.traits field
 */
function resolveNftAssetTraits(parent: NftAssetParent): Maybe<ResolversParentTypes['NftAssetTrait'][]> {
  if (!parent.traits || !Array.isArray(parent.traits) || parent.traits.length === 0) {
    return undefined
  }

  const assetId = parent.id || generateNftAssetId(parent)
  return parent.traits.map((trait, index) => {
    return {
      id: trait.id || `nftAssetTrait:${assetId}:${trait.name || index}:${trait.value || ''}`,
      name: trait.name || undefined,
      rarity: trait.rarity !== undefined && !isNaN(trait.rarity) ? trait.rarity : undefined,
      value: trait.value || undefined,
      __typename: GraphQLTypename.NftAssetTrait,
    } as ResolversParentTypes['NftAssetTrait']
  })
}

/**
 * Resolve NftAsset.rarities field
 */
function resolveNftAssetRarities(parent: NftAssetParent): Maybe<ResolversParentTypes['NftAssetRarity'][]> {
  if (!parent.rarities || !Array.isArray(parent.rarities) || parent.rarities.length === 0) {
    return undefined
  }

  const assetId = parent.id || generateNftAssetId(parent)
  return parent.rarities.map((rarity, index) => {
    return {
      id: rarity.id || `nftAssetRarity:${assetId}:${rarity.provider || index}`,
      score: rarity.score !== undefined && !isNaN(rarity.score) ? rarity.score : undefined,
      rank: rarity.rank !== undefined && !isNaN(rarity.rank) ? rarity.rank : undefined,
      provider: rarity.provider ? (rarity.provider.toUpperCase() as any) : undefined,
      __typename: GraphQLTypename.NftAssetRarity,
    } as ResolversParentTypes['NftAssetRarity']
  })
}

/**
 * Resolve NftAsset.listings field (NftOrderConnection)
 * This is a query field that requires arguments
 */
async function resolveNftAssetListings(
  parent: NftAssetParent,
  args: {
    chain?: Chain
    asc?: boolean
    first?: number
    last?: number
    after?: string
    before?: string
  }
): Promise<Maybe<ResolversParentTypes['NftOrderConnection']>> {
  // If no listings data in parent, return empty connection
  if (!parent.listings || !Array.isArray(parent.listings) || parent.listings.length === 0) {
    return {
      pageInfo: {
        hasPreviousPage: false,
        hasNextPage: false,
        startCursor: undefined,
        endCursor: undefined,
        __typename: GraphQLTypename.PageInfo,
      } as ResolversParentTypes['PageInfo'],
      edges: [],
      __typename: GraphQLTypename.NftOrderConnection,
    } as ResolversParentTypes['NftOrderConnection']
  }

  // Transform listings to NftOrder format
  const orders = parent.listings.map((listing, index) => {
    const orderId = listing.id || `nftOrder:${parent.id || generateNftAssetId(parent)}:${index}`
    return {
      id: orderId,
      address: parent.collection?.collectionId || parent.collection?.id || parent.nftContract?.address || '',
      tokenId: parent.tokenId || '',
      type: 'LISTING' as any, // NftOrderType enum
      marketplace: listing.marketplace ? (listing.marketplace.toUpperCase() as any) : 'OPENSEA' as any,
      marketplaceUrl: undefined,
      price: listing.price
        ? {
            id: `price_${parent.id}_${index}`,
            value: listing.price.value || 0,
            currency: (listing.price.currency as Currency) || CurrencyEnum.Eth,
            __typename: GraphQLTypename.TimestampedAmount,
          } as ResolversParentTypes['TimestampedAmount']
        : undefined,
      quantity: 1,
      createdAt: 0,
      maker: '',
      startAt: 0,
      status: 'ACTIVE' as any, // NftOrderStatus enum
      __typename: GraphQLTypename.NftOrder,
    } as unknown as ResolversParentTypes['NftOrder']
  })

  // Apply pagination
  const limit = args.first || args.last || orders.length
  const startIndex = args.after ? parseInt(args.after, 10) : 0
  const endIndex = startIndex + limit
  const paginatedOrders = args.asc !== false ? orders.slice(startIndex, endIndex) : orders.slice(-endIndex, -startIndex || undefined)

  const edges = paginatedOrders.map((order, index) => {
    return {
      cursor: `${startIndex + index}`,
      node: order,
      __typename: GraphQLTypename.NftOrderEdge,
    } as ResolversParentTypes['NftOrderEdge']
  })

  return {
    pageInfo: {
      hasPreviousPage: startIndex > 0,
      hasNextPage: endIndex < orders.length,
      startCursor: startIndex > 0 ? String(startIndex - limit) : undefined,
      endCursor: endIndex < orders.length ? String(endIndex) : undefined,
      __typename: GraphQLTypename.PageInfo,
    } as ResolversParentTypes['PageInfo'],
    edges,
    __typename: GraphQLTypename.NftOrderConnection,
  } as ResolversParentTypes['NftOrderConnection']
}

/**
 * Resolve NftAsset.protectionInfo field
 */
async function resolveNftAssetProtectionInfo(
  parent: NftAssetParent
): Promise<Maybe<ResolversParentTypes['ProtectionInfo']>> {
  try {
    if (!parent.chain || !parent.nftContract?.address) {
      return undefined
    }

    const chain = AddressValidator.validateChain(parent.chain, 'chain')
    const address = parent.nftContract.address

    const protectionData = await getTokenProtectionInfo(chain, address, {
      symbol: undefined,
      name: parent.name || undefined,
    })

    return protectionData || undefined
  } catch (error) {
    getLogger().debug('NftAsset.protectionInfo: Error fetching protection info', {
      assetId: parent.id,
      error: error instanceof Error ? error.message : String(error),
    })
    return undefined
  }
}

/**
 * Resolve NftAsset.chain field
 */
function resolveNftAssetChain(parent: NftAssetParent): Maybe<Chain> {
  if (parent.chain) {
    try {
      return AddressValidator.validateChain(parent.chain, 'chain') as Chain
    } catch {
      return undefined
    }
  }
  // Try to get chain from nftContract first, then from collection if it has chainId
  return parent.nftContract?.chain || undefined
}

/**
 * Resolve NftAsset.mediaType field
 */
function resolveNftAssetMediaType(parent: NftAssetParent): Maybe<MediaType> {
  // Determine media type from animationUrl or imageUrl
  if (parent.animationUrl) {
    const url = parent.animationUrl.toLowerCase()
    if (url.includes('.mp4') || url.includes('.webm') || url.includes('.mov')) {
      return 'VIDEO' as MediaType
    }
    if (url.includes('.mp3') || url.includes('.wav') || url.includes('.ogg')) {
      return 'AUDIO' as MediaType
    }
  }

  if (parent.imageUrl || parent.image) {
    return 'IMAGE' as MediaType
  }

  return undefined
}

export const NftAssetResolvers = {
  NftAsset: {
    /**
     * Resolve NftAsset.id field
     */
    id: (parent: ResolversParentTypes['NftAsset']) =>
      generateNftAssetId(parent as NftAssetParent),

    /**
     * Resolve NftAsset.image field
     */
    image: (parent: ResolversParentTypes['NftAsset']) =>
      resolveNftAssetImage(parent as NftAssetParent),

    /**
     * Resolve NftAsset.thumbnail field
     */
    thumbnail: (parent: ResolversParentTypes['NftAsset']) =>
      resolveNftAssetThumbnail(parent as NftAssetParent),

    /**
     * Resolve NftAsset.smallImage field
     */
    smallImage: (parent: ResolversParentTypes['NftAsset']) =>
      resolveNftAssetSmallImage(parent as NftAssetParent),

    /**
     * Resolve NftAsset.originalImage field
     */
    originalImage: (parent: ResolversParentTypes['NftAsset']) =>
      resolveNftAssetOriginalImage(parent as NftAssetParent),

    /**
     * Resolve NftAsset.traits field
     */
    traits: (parent: ResolversParentTypes['NftAsset']) =>
      resolveNftAssetTraits(parent as NftAssetParent),

    /**
     * Resolve NftAsset.rarities field
     */
    rarities: (parent: ResolversParentTypes['NftAsset']) =>
      resolveNftAssetRarities(parent as NftAssetParent),

    /**
     * Resolve NftAsset.listings field (query field with arguments)
     */
    listings: async (
      parent: ResolversParentTypes['NftAsset'],
      args: {
        chain?: Chain
        asc?: boolean
        first?: number
        last?: number
        after?: string
        before?: string
      }
    ) => resolveNftAssetListings(parent as NftAssetParent, args),

    /**
     * Resolve NftAsset.protectionInfo field
     */
    protectionInfo: async (parent: ResolversParentTypes['NftAsset']) =>
      resolveNftAssetProtectionInfo(parent as NftAssetParent),

    /**
     * Resolve NftAsset.chain field
     */
    chain: (parent: ResolversParentTypes['NftAsset']) =>
      resolveNftAssetChain(parent as NftAssetParent),

    /**
     * Resolve NftAsset.mediaType field
     */
    mediaType: (parent: ResolversParentTypes['NftAsset']) =>
      resolveNftAssetMediaType(parent as NftAssetParent),

    /**
     * Resolve NftAsset.ownerAddresses (ERC-1155: multiple; ERC-721: single).
     * Derives from ownerAddress when not already set.
     */
    ownerAddresses: (parent: ResolversParentTypes['NftAsset'] & { ownerAddress?: string; owner?: string; ownerAddresses?: string[] }) =>
      (parent.ownerAddresses != null ? parent.ownerAddresses : (parent.ownerAddress || parent.owner) ? [parent.ownerAddress || (parent as { owner?: string }).owner || ''] : []) as string[],

    /**
     * Resolve NftAsset.owners (address + quantity for ERC-1155).
     * Derives from ownerAddress when not already set.
     */
    owners: (parent: ResolversParentTypes['NftAsset'] & { ownerAddress?: string; owner?: string; owners?: Array<{ address: string; quantity: number }> }) =>
      (parent.owners != null ? parent.owners : (parent.ownerAddress || (parent as { owner?: string }).owner) ? [{ address: parent.ownerAddress || (parent as { owner?: string }).owner || '', quantity: 1 }] : []) as Array<{ address: string; quantity: number }>,
  },
}
