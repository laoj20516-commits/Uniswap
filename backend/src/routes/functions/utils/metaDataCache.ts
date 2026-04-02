/**
 * @deprecated 实现已迁至 `graphql/services/metaWebDataCache.ts`，此处仅 re-export 以保持向后兼容。
 */
export {
  CACHE_NAME,
  buildMetaRequestUrl,
  getCachedTokenMeta,
  setCachedTokenMeta,
  getCachedPoolMeta,
  setCachedPoolMeta,
  getCachedTokenMetaDefaultBase,
  setCachedTokenMetaDefaultBase,
  getCachedPoolMetaDefaultBase,
  setCachedPoolMetaDefaultBase,
} from '../../../graphql/services/metaWebDataCache.js'
