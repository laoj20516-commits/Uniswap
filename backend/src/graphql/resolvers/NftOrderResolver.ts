/**
 * Nft Order Resolver
 *
 * Resolves NftOrder type fields.
 * Upstream schema + types-and-hooks: optional fields are `Maybe<T> = T | undefined`.
 * Absent values return undefined (not null / not `as unknown` casts).
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'

export const NftOrderResolvers = {
  NftOrder: {
    id: (parent: ResolversParentTypes['NftOrder']): ResolversParentTypes['NftOrder']['id'] =>
      parent.id,

    address: (
      parent: ResolversParentTypes['NftOrder'],
    ): ResolversParentTypes['NftOrder']['address'] => parent.address,

    tokenId: (
      parent: ResolversParentTypes['NftOrder'],
    ): ResolversParentTypes['NftOrder']['tokenId'] => parent.tokenId ?? undefined,

    type: (parent: ResolversParentTypes['NftOrder']): ResolversParentTypes['NftOrder']['type'] =>
      parent.type,

    marketplace: (
      parent: ResolversParentTypes['NftOrder'],
    ): ResolversParentTypes['NftOrder']['marketplace'] => parent.marketplace,

    marketplaceUrl: (
      parent: ResolversParentTypes['NftOrder'],
    ): ResolversParentTypes['NftOrder']['marketplaceUrl'] => parent.marketplaceUrl,

    /**
     * Note: Amount resolver is handled by TokenResolvers.Amount
     */
    price: (parent: ResolversParentTypes['NftOrder']): ResolversParentTypes['NftOrder']['price'] =>
      parent.price,

    quantity: (
      parent: ResolversParentTypes['NftOrder'],
    ): ResolversParentTypes['NftOrder']['quantity'] => parent.quantity,

    orderHash: (
      parent: ResolversParentTypes['NftOrder'],
    ): ResolversParentTypes['NftOrder']['orderHash'] => parent.orderHash ?? undefined,

    status: (
      parent: ResolversParentTypes['NftOrder'],
    ): ResolversParentTypes['NftOrder']['status'] => parent.status,

    createdAt: (
      parent: ResolversParentTypes['NftOrder'],
    ): ResolversParentTypes['NftOrder']['createdAt'] => parent.createdAt,

    startAt: (
      parent: ResolversParentTypes['NftOrder'],
    ): ResolversParentTypes['NftOrder']['startAt'] => parent.startAt,

    endAt: (parent: ResolversParentTypes['NftOrder']): ResolversParentTypes['NftOrder']['endAt'] =>
      parent.endAt ?? undefined,

    maker: (parent: ResolversParentTypes['NftOrder']): ResolversParentTypes['NftOrder']['maker'] =>
      parent.maker,

    taker: (parent: ResolversParentTypes['NftOrder']): ResolversParentTypes['NftOrder']['taker'] =>
      parent.taker ?? undefined,

    auctionType: (
      parent: ResolversParentTypes['NftOrder'],
    ): ResolversParentTypes['NftOrder']['auctionType'] => parent.auctionType ?? undefined,

    /**
     * AWSJSON scalar resolver handles serialization; return value as-is.
     */
    protocolParameters: (
      parent: ResolversParentTypes['NftOrder'],
    ): ResolversParentTypes['NftOrder']['protocolParameters'] =>
      parent.protocolParameters ?? undefined,

    poolPrices: (
      parent: ResolversParentTypes['NftOrder'],
    ): ResolversParentTypes['NftOrder']['poolPrices'] => parent.poolPrices ?? undefined,
  },
}
