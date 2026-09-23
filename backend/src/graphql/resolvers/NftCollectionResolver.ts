/**
 * Nft Collection Resolver
 *
 * Resolves NftCollection type fields
 */

import type { GraphQLResolveInfo } from 'graphql'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
import type { HistoryDuration } from '../../types/graphql.js'
import type {
  NftCollectionAssetsArgs,
  NftCollectionMarketsArgs,
  QueryNftAssetsArgs,
} from '../../types/graphql.queries.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getLogger } from '../../utils/logger.js'
import type { GraphQLContext } from '../server.js'
import { cleanUrl } from '../utils/cleanup.js'
import { createEmptyConnection } from '../utils/pagination.js'

/**
 * Root Query parent for nested field resolvers that reuse Query.* handlers.
 * Upstream ResolversParentTypes['Query'] is `{}` — never pass null via `as unknown`.
 */
const QUERY_ROOT_PARENT: ResolversParentTypes['Query'] = {}

/**
 * Helper function to create error context for logging
 */
function createErrorContext(
  operation: string,
  params: Record<string, unknown>,
): Record<string, unknown> {
  return {
    operation,
    ...params,
    timestamp: new Date().toISOString(),
  }
}

/**
 * Helper function to resolve image field from multiple possible formats
 * Supports:
 * - { image: { id, url } } (from external APIs)
 * - { imageUrl: "..." } (from local data source)
 * - { image: "..." } (string format)
 * Upstream Maybe<Image> = Image | undefined
 */
function resolveImageField(
  parent: { id?: string; collectionId?: string },
  image: ResolversParentTypes['Image'] | string | null | undefined,
  imageUrlField: string | null | undefined,
  fieldName: 'image' | 'bannerImage',
  collectionId?: string,
): ResolversParentTypes['NftCollection']['image'] {
  const collectionIdValue = parent.id || parent.collectionId || collectionId
  const imageId =
    fieldName === 'image' ? `${collectionIdValue}_image` : `${collectionIdValue}_banner`

  // Check if image is already an object with url
  if (
    image &&
    typeof image === 'object' &&
    'url' in image &&
    image.url !== null &&
    image.url !== undefined
  ) {
    const cleanedUrl = cleanUrl(image.url)
    if (!cleanedUrl) {
      getLogger().debug(`NftCollection.${fieldName}: Invalid ${fieldName} URL`, {
        collectionId: collectionIdValue,
        url: image.url,
      })
      return undefined
    }
    return {
      id: image.id || imageId,
      url: cleanedUrl,
    }
  }

  // Check if image is a string
  if (image && typeof image === 'string') {
    const cleanedUrl = cleanUrl(image)
    if (!cleanedUrl) {
      return undefined
    }
    return {
      id: imageId,
      url: cleanedUrl,
    }
  }

  // Check for imageUrl field (from local data source)
  if (imageUrlField) {
    const cleanedUrl = cleanUrl(imageUrlField)
    if (!cleanedUrl) {
      getLogger().debug(`NftCollection.${fieldName}: Invalid ${fieldName}Url`, {
        collectionId: collectionIdValue,
        [`${fieldName}Url`]: imageUrlField,
      })
      return undefined
    }
    return {
      id: imageId,
      url: cleanedUrl,
    }
  }

  return undefined
}

export const NftCollectionResolvers = {
  NftCollection: {
    /**
     * Resolve NftCollection.id field
     */
    id: (
      parent: ResolversParentTypes['NftCollection'],
    ): ResolversParentTypes['NftCollection']['id'] =>
      parent.id || parent.collectionId || `nft_collection_${getCurrentTimestamp()}`,

    /**
     * Resolve NftCollection.image field
     * Supports multiple data formats:
     * - { image: { id, url } } (from external APIs)
     * - { imageUrl: "..." } (from local data source)
     * - { image: "..." } (string format)
     */
    image: (
      parent: ResolversParentTypes['NftCollection'] & {
        image?: ResolversParentTypes['Image'] | string | null
        imageUrl?: string
      },
    ): ResolversParentTypes['NftCollection']['image'] =>
      resolveImageField(parent, parent.image, parent.imageUrl, 'image'),

    /**
     * Resolve NftCollection.bannerImage field
     * Supports multiple data formats:
     * - { bannerImage: { id, url } } (from external APIs)
     * - { bannerImageUrl: "..." } (from local data source)
     * - { bannerImage: "..." } (string format)
     */
    bannerImage: (
      parent: ResolversParentTypes['NftCollection'] & {
        bannerImage?: ResolversParentTypes['Image'] | string | null
        bannerImageUrl?: string
      },
    ): ResolversParentTypes['NftCollection']['bannerImage'] =>
      resolveImageField(parent, parent.bannerImage, parent.bannerImageUrl, 'bannerImage'),

    /**
     * Resolve NftCollection.markets field
     * Fetches market data from nftService
     */
    markets: async (
      parent: ResolversParentTypes['NftCollection'] & {
        markets: Array<
          ResolversParentTypes['NftCollectionMarket'] & {
            id?: string
            nftContracts?: Array<ResolversParentTypes['NftContract']>
            floorPrice?: ResolversParentTypes['TimestampedAmount'] | null
            owners?: number | null
            totalVolume?: ResolversParentTypes['TimestampedAmount'] | null
            volume?: (
              duration: HistoryDuration,
            ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
            volumePercentChange?: (
              duration: HistoryDuration,
            ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
            floorPricePercentChange?: (
              duration: HistoryDuration,
            ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
            sales?: (
              duration: HistoryDuration,
            ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
            listings?: ResolversParentTypes['TimestampedAmount'] | null
            percentUniqueOwners?: ResolversParentTypes['TimestampedAmount'] | null
            percentListed?: ResolversParentTypes['TimestampedAmount'] | null
          }
        >
      },
      { currencies }: NftCollectionMarketsArgs,
    ): Promise<
      Array<
        ResolversParentTypes['NftCollectionMarket'] & {
          id?: string
          nftContracts?: Array<ResolversParentTypes['NftContract']>
          floorPrice?: ResolversParentTypes['TimestampedAmount'] | null
          owners?: number | null
          totalVolume?: ResolversParentTypes['TimestampedAmount'] | null
          volume?: (
            duration: HistoryDuration,
          ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
          volumePercentChange?: (
            duration: HistoryDuration,
          ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
          floorPricePercentChange?: (
            duration: HistoryDuration,
          ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
          sales?: (
            duration: HistoryDuration,
          ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
          listings?: ResolversParentTypes['TimestampedAmount'] | null
          percentUniqueOwners?: ResolversParentTypes['TimestampedAmount'] | null
          percentListed?: ResolversParentTypes['TimestampedAmount'] | null
        }
      >
    > => {
      const context = createErrorContext('NftCollection.markets', {
        collectionId: parent.id || parent.collectionId,
        currencies: currencies.join(',') || '',
      })

      try {
        const { getNftCollectionMarket } = await import('../services/nftService.js')
        const marketsData = await getNftCollectionMarket(
          parent.id || parent.collectionId,
          currencies,
        )

        // Transform market data to ensure TimestampedAmount types have id property
        // ✅ 验证并清理数据，确保没有 NaN/Infinity 值
        /**
         * 辅助函数：验证并清理 TimestampedAmount 对象
         * 确保 value 不是 NaN/Infinity，并且对于非负值字段（如 price, volume），值不能为负数
         */
        const validateTimestampedAmount = (
          amount: (ResolversParentTypes['TimestampedAmount'] & { id?: string }) | null | undefined,
          fieldName: string,
          allowNegative: boolean = false,
          marketId?: string,
        ): (ResolversParentTypes['TimestampedAmount'] & { id?: string }) | null => {
          if (!amount || amount.value === null || amount.value === undefined) {
            return null
          }

          const value =
            typeof amount.value === 'number' ? amount.value : parseFloat(String(amount.value || 0))

          // 验证 value 不是 NaN 或 Infinity
          if (isNaN(value) || !isFinite(value)) {
            getLogger().warn(
              `NftCollection.markets: Invalid ${fieldName}.value (NaN/Infinity), filtering out`,
              {
                ...context,
                marketId,
                originalValue: amount.value,
              },
            )
            return null
          }

          // 对于非负值字段，验证值不能为负数
          if (!allowNegative && value < 0) {
            getLogger().warn(
              `NftCollection.markets: Invalid ${fieldName}.value (negative), filtering out`,
              {
                ...context,
                marketId,
                originalValue: amount.value,
              },
            )
            return null
          }

          // 如果值被转换了，返回更新后的对象
          if (value !== amount.value) {
            return {
              ...amount,
              value,
            }
          }

          return amount
        }

        const markets = marketsData.map((market) => {
          // ✅ 验证所有 TimestampedAmount 字段
          const validatedFloorPrice = validateTimestampedAmount(
            market.floorPrice,
            'floorPrice',
            false,
            market.id,
          )
          const validatedTotalVolume = validateTimestampedAmount(
            market.totalVolume,
            'totalVolume',
            false,
            market.id,
          )
          const validatedListings = validateTimestampedAmount(
            market.listings,
            'listings',
            false,
            market.id,
          )
          const validatedPercentUniqueOwners = validateTimestampedAmount(
            market.percentUniqueOwners,
            'percentUniqueOwners',
            false,
            market.id,
          )
          const validatedPercentListed = validateTimestampedAmount(
            market.percentListed,
            'percentListed',
            false,
            market.id,
          )

          // ✅ 辅助函数：验证异步函数返回的 TimestampedAmount
          const createValidatedAsyncAmount = (
            asyncFn:
              | ((
                  duration: HistoryDuration,
                ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>)
              | undefined,
            fieldName: string,
            allowNegative: boolean = false,
          ) => {
            if (!asyncFn || typeof asyncFn !== 'function') {
              return async (
                _duration: HistoryDuration,
              ): Promise<ResolversParentTypes['TimestampedAmount'] | null> => null
            }
            return async (
              duration: HistoryDuration,
            ): Promise<ResolversParentTypes['TimestampedAmount'] | null> => {
              try {
                const result = await asyncFn(duration)
                if (!result) {
                  return null
                }

                const validated = validateTimestampedAmount(
                  result,
                  fieldName,
                  allowNegative,
                  market.id,
                )
                if (!validated) {
                  return null
                }

                return {
                  id: `${fieldName}_${market.id}_${duration}_${validated.currency}_${validated.timestamp}`,
                  timestamp: validated.timestamp,
                  value: validated.value, // Now guaranteed to be a valid number
                  currency: validated.currency,
                }
              } catch (error) {
                getLogger().warn(`NftCollection.markets: Error in ${fieldName} async function`, {
                  ...context,
                  marketId: market.id,
                  duration,
                  error: error instanceof Error ? error.message : String(error),
                })
                return null
              }
            }
          }

          return {
            ...market,
            floorPrice: validatedFloorPrice ?? undefined,
            totalVolume: validatedTotalVolume ?? undefined,
            volume: createValidatedAsyncAmount(market.volume, 'volume', false),
            volumePercentChange: createValidatedAsyncAmount(
              market.volumePercentChange,
              'volumePercentChange',
              true,
            ), // 百分比变化可以是负数
            floorPricePercentChange: createValidatedAsyncAmount(
              market.floorPricePercentChange,
              'floorPricePercentChange',
              true,
            ), // 百分比变化可以是负数
            sales: createValidatedAsyncAmount(market.sales, 'sales', false),
            listings: validatedListings ?? undefined,
            percentUniqueOwners: validatedPercentUniqueOwners ?? undefined,
            percentListed: validatedPercentListed ?? undefined,
          }
        })

        getLogger().debug('NftCollection.markets: Fetched market data', {
          ...context,
          marketCount: markets.length,
        })

        return markets as Array<
          ResolversParentTypes['NftCollectionMarket'] & {
            id?: string
            nftContracts?: Array<ResolversParentTypes['NftContract']>
            floorPrice?: ResolversParentTypes['TimestampedAmount'] | null
            owners?: number | null
            totalVolume?: ResolversParentTypes['TimestampedAmount'] | null
            volume?: (
              duration: HistoryDuration,
            ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
            volumePercentChange?: (
              duration: HistoryDuration,
            ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
            floorPricePercentChange?: (
              duration: HistoryDuration,
            ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
            sales?: (
              duration: HistoryDuration,
            ) => Promise<ResolversParentTypes['TimestampedAmount'] | null>
            listings?: ResolversParentTypes['TimestampedAmount'] | null
            percentUniqueOwners?: ResolversParentTypes['TimestampedAmount'] | null
            percentListed?: ResolversParentTypes['TimestampedAmount'] | null
          }
        >
      } catch (error) {
        getLogger().error('NftCollection.markets failed', {
          ...context,
          error: error instanceof Error ? error.message : String(error),
        })
        return []
      }
    },

    /**
     * Resolve NftCollection.assets: paginated, sortable assets in this collection.
     * Reuses Query.nftAssets with the collection contract address.
     * Query root parent is `{}` (ResolversParentTypes['Query']), not a null stub.
     */
    assets: async (
      parent: ResolversParentTypes['NftCollection'] & {
        nftContracts?: Array<{ address?: string | null } | null> | null
        collectionId?: string
      },
      args: NftCollectionAssetsArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['NftAssetConnection']> => {
      const address = parent.nftContracts?.[0]?.address || parent.collectionId || undefined
      if (!address || !info) {
        return createEmptyConnection<
          ResolversParentTypes['NftAsset']
        >() as ResolversParentTypes['NftAssetConnection']
      }

      const nftAssetsArgs: QueryNftAssetsArgs = {
        ...args,
        address,
      }

      try {
        const { QueryResolvers } = await import('./QueryResolver.js')
        return await QueryResolvers.Query.nftAssets(QUERY_ROOT_PARENT, nftAssetsArgs, context, info)
      } catch (err) {
        getLogger().debug('NftCollection.assets: delegate to nftAssets failed', {
          collectionId: parent.collectionId ?? parent.id,
          address,
          error: err instanceof Error ? err.message : String(err),
        })
        return createEmptyConnection<
          ResolversParentTypes['NftAsset']
        >() as ResolversParentTypes['NftAssetConnection']
      }
    },
  },
}
