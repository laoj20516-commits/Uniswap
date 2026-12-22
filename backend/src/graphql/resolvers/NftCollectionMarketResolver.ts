/**
 * Nft Collection Market Resolver
 *
 * Resolves NftCollectionMarket type fields
 */

import { getLogger } from '../../utils/logger.js'
import type { HistoryDuration } from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'

/**
 * Helper function to create async amount resolver with error handling
 */
function createAsyncAmountResolver(
  fieldName: string,
  getAsyncFn: (parent: ResolversParentTypes['NftCollectionMarket']) => ((duration: HistoryDuration) => Promise<ResolversParentTypes['TimestampedAmount'] | null>) | undefined
) {
  return async (
    parent: ResolversParentTypes['NftCollectionMarket'],
    args: { duration: HistoryDuration }
  ): Promise<ResolversParentTypes['TimestampedAmount'] | null> => {
    try {
      const asyncFn = getAsyncFn(parent)
      if (asyncFn && typeof asyncFn === 'function') {
        return await asyncFn(args.duration)
      }
      return null
    } catch (error) {
      getLogger().error(`NftCollectionMarket.${fieldName} failed`, {
        marketId: parent.id,
        duration: args.duration,
        error: error instanceof Error ? error.message : String(error),
      })
      return null
    }
  }
}

export const NftCollectionMarketResolvers = {
  NftCollectionMarket: {
    /**
     * Resolve NftCollectionMarket.volume field
     */
    volume: createAsyncAmountResolver('volume', (parent) => (parent as { volume?: (duration: HistoryDuration) => Promise<ResolversParentTypes['TimestampedAmount'] | null> }).volume),

    /**
     * Resolve NftCollectionMarket.volumePercentChange field
     */
    volumePercentChange: createAsyncAmountResolver('volumePercentChange', (parent) => (parent as { volumePercentChange?: (duration: HistoryDuration) => Promise<ResolversParentTypes['TimestampedAmount'] | null> }).volumePercentChange),

    /**
     * Resolve NftCollectionMarket.floorPricePercentChange field
     */
    floorPricePercentChange: createAsyncAmountResolver('floorPricePercentChange', (parent) => (parent as { floorPricePercentChange?: (duration: HistoryDuration) => Promise<ResolversParentTypes['TimestampedAmount'] | null> }).floorPricePercentChange),

    /**
     * Resolve NftCollectionMarket.sales field
     */
    sales: createAsyncAmountResolver('sales', (parent) => (parent as { sales?: (duration: HistoryDuration) => Promise<ResolversParentTypes['TimestampedAmount'] | null> }).sales),
  },
}

