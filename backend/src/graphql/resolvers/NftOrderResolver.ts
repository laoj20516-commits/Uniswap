/**
 * Nft Order Resolver
 *
 * Resolves NftOrder type fields
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'

export const NftOrderResolvers = {
  NftOrder: {
    /**
     * Resolve NftOrder.id field
     */
    id: (parent: ResolversParentTypes['NftOrder'] & { id?: string }) => (parent?.id ?? '') as unknown as ResolversParentTypes['NftOrder']['id'],

    /**
     * Resolve NftOrder.address field
     */
    address: (parent: ResolversParentTypes['NftOrder'] & { address?: string }) => (parent?.address ?? '') as unknown as ResolversParentTypes['NftOrder']['address'],

    /**
     * Resolve NftOrder.tokenId field
     */
    tokenId: (parent: ResolversParentTypes['NftOrder'] & { tokenId?: string | null }) => parent?.tokenId ?? null as unknown as ResolversParentTypes['NftOrder']['tokenId'],

    /**
     * Resolve NftOrder.type field
     */
    type: (parent: ResolversParentTypes['NftOrder']) => parent?.type as unknown as ResolversParentTypes['NftOrder']['type'],

    /**
     * Resolve NftOrder.marketplace field
     */
    marketplace: (parent: ResolversParentTypes['NftOrder']) => parent?.marketplace as unknown as ResolversParentTypes['NftOrder']['marketplace'],

    /**
     * Resolve NftOrder.marketplaceUrl field
     */
    marketplaceUrl: (parent: ResolversParentTypes['NftOrder'] & { marketplaceUrl?: string | null | undefined }) => (parent?.marketplaceUrl ?? '') as unknown as ResolversParentTypes['NftOrder']['marketplaceUrl'],

    /**
     * Resolve NftOrder.price field
     * Note: Amount resolver is handled by TokenResolvers.Amount
     */
    price: (parent: ResolversParentTypes['NftOrder'] & { price?: ResolversParentTypes['TimestampedAmount'] | null | undefined }) => parent?.price ?? undefined as unknown as ResolversParentTypes['NftOrder']['price'],

    /**
     * Resolve NftOrder.quantity field
     */
    quantity: (parent: ResolversParentTypes['NftOrder'] & { quantity?: number | null | undefined }) => (parent?.quantity ?? 0) as unknown as ResolversParentTypes['NftOrder']['quantity'],

    /**
     * Resolve NftOrder.orderHash field
     */
    orderHash: (parent: ResolversParentTypes['NftOrder'] & { orderHash?: string | null | undefined }) => parent?.orderHash ?? null as unknown as ResolversParentTypes['NftOrder']['orderHash'],

    /**
     * Resolve NftOrder.status field
     */
    status: (parent: ResolversParentTypes['NftOrder']) => parent?.status as unknown as ResolversParentTypes['NftOrder']['status'],

    /**
     * Resolve NftOrder.createdAt field
     */
    createdAt: (parent: ResolversParentTypes['NftOrder'] & { createdAt?: number | null | undefined }) => (parent?.createdAt ?? 0) as unknown as ResolversParentTypes['NftOrder']['createdAt'],

    /**
     * Resolve NftOrder.startAt field
     */
    startAt: (parent: ResolversParentTypes['NftOrder'] & { startAt?: number | null | undefined }) => (parent?.startAt ?? 0) as unknown as ResolversParentTypes['NftOrder']['startAt'],

    /**
     * Resolve NftOrder.endAt field
     */
    endAt: (parent: ResolversParentTypes['NftOrder'] & { endAt?: number | null | undefined }) => parent?.endAt ?? null as unknown as ResolversParentTypes['NftOrder']['endAt'],

    /**
     * Resolve NftOrder.maker field
     */
    maker: (parent: ResolversParentTypes['NftOrder'] & { maker?: string | null | undefined }) => (parent?.maker ?? '') as unknown as ResolversParentTypes['NftOrder']['maker'],

    /**
     * Resolve NftOrder.taker field
     */
    taker: (parent: ResolversParentTypes['NftOrder'] & { taker?: string | null | undefined }) => parent?.taker ?? null as unknown as ResolversParentTypes['NftOrder']['taker'],

    /**
     * Resolve NftOrder.auctionType field
     */
    auctionType: (parent: ResolversParentTypes['NftOrder'] & { auctionType?: string | null | undefined }) => parent?.auctionType ?? null as unknown as ResolversParentTypes['NftOrder']['auctionType'],

    /**
     * Resolve NftOrder.protocolParameters field
     * ✅ AWSJSON scalar resolver will automatically handle serialization
     * This resolver just ensures the field is accessible
     */
    protocolParameters: (parent: ResolversParentTypes['NftOrder'] & { protocolParameters?: Record<string, unknown> | null | undefined }) => {
      // AWSJSON scalar resolver will handle serialization automatically
      // Just return the value as-is, it can be object, array, or null
      return (parent?.protocolParameters ?? null) as unknown as ResolversParentTypes['NftOrder']['protocolParameters']
    },

    /**
     * Resolve NftOrder.poolPrices field
     */
    poolPrices: (parent: ResolversParentTypes['NftOrder'] & { poolPrices?: Array<string> | null | undefined }) => {
      const prices = parent?.poolPrices
      if (Array.isArray(prices)) {
        return prices.filter((p): p is string => typeof p === 'string') as unknown as ResolversParentTypes['NftOrder']['poolPrices']
      }
      return [] as unknown as ResolversParentTypes['NftOrder']['poolPrices']
    },
  },
}

