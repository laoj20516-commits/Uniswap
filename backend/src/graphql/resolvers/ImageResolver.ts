/**
 * Image Resolver
 *
 * Resolves Image type with id, url, and dimensions fields
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { Image as ImageDataSourceType } from '../../types/dataSource.types.js'
import type { Maybe } from '../../types/graphql.js'
import { GraphQLTypename } from '../../types/graphql.js'
import { getCached, setCached } from '../utils/graphQLcache.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { CACHE_TTL } from '../utils/CacheTTL.js'
import type { GraphQLContext } from '../server.js'
import type { GraphQLResolveInfo } from 'graphql'
import { generateTimestamp } from '../../services/time-helpers/index.js'
/**
 * Image parent type
 */
export interface ImageParent {
  id?: string
  url?: string
  dimensions?: {
    width?: number
    height?: number
  }
}

/**
 * Generate a unique ID for an image from its URL
 * Creates a deterministic ID based on the URL structure
 *
 * @param url - Image URL
 * @returns Generated image ID
 */
function generateImageIdFromUrl(url: string): string {
  try {
    const urlObj = new URL(url)
    // Use hostname and pathname to create a unique ID
    const pathPart = urlObj.pathname.replace(/\//g, '_').replace(/^_|_$/g, '')
    return `image_${urlObj.hostname.replace(/\./g, '_')}_${pathPart || 'root'}`
  } catch {
    // Fallback for invalid URLs: sanitize and use as ID
    const sanitized = url.replace(/[^a-zA-Z0-9]/g, '_').replace(/_+/g, '_')
    return `image_${sanitized || 'unknown'}`
  }
}

/**
 * Resolve Image ID field
 * Returns existing ID if present, otherwise generates one from URL
 * ✅ 数据优先级：父对象 id > 父对象 url (从缓存) > 父对象 url (生成) > 随机 ID
 *
 * @param parent - Image parent object
 * @returns Image ID string
 */
function resolveImageId(parent: ImageParent | undefined | null): string {
  if (parent && typeof parent === 'object') {
    // ✅ 优先级 1: 使用父对象中的 id（如果已存在）
    if ('id' in parent && typeof parent.id === 'string' && parent.id) {
      return parent.id
    }

    // ✅ 优先级 2: 如果 parent 有 url，尝试从缓存获取完整的 Image 对象
    if ('url' in parent && typeof parent.url === 'string' && parent.url) {
      const originalUrl = parent.url as ImageDataSourceType['url']
      const imageCacheKey = CacheKeys.image({ originalUrl })
      const cachedImage = getCached<ResolversParentTypes['Image']>(imageCacheKey)
      if (cachedImage && cachedImage.id) {
        return cachedImage.id
      }

      // ✅ 优先级 3: 从 URL 生成 ID
      return generateImageIdFromUrl(parent.url)
    }
  }
  // Fallback: generate timestamp-based ID
  const timestamp = Number(generateTimestamp('unix'))
  const randomString = Math.random().toString(36).substring(2, 9)
  return `image:${timestamp}:${randomString}`
}

/**
 * Resolve Image URL field
 * Returns proxied URL (required field per schema: url: String!)
 * ✅ 数据优先级：父对象 url (已代理) > 缓存 > requestOrigin 下自动代理 URL > args.url (扩展) > 原始 URL
 *
 * Schema Definition:
 *   type Image {
 *     url: String!  # Required field, must return a string
 *   }
 *
 * @param parent - Image parent object
 * @param args - Image arguments object
 * @param graphQLContext - GraphQL context object
 * @param graphQLInfo - GraphQL resolve info object
 * @returns Proxied image URL (always returns a string, never null)
 */
function resolveImageUrl(parent: ImageParent | undefined | null, args: ResolversParentTypes['Image'], graphQLContext: GraphQLContext, info?: GraphQLResolveInfo): string {
  if (parent && typeof parent === 'object' && 'url' in parent && typeof parent.url === 'string' && parent.url) {
    const originalUrl = parent.url as ImageDataSourceType['url']

    // ✅ 优先级 1: 如果父对象的 url 已经是代理 URL，直接返回
    // 检查是否是代理 URL（包含 /api/image-proxy 或已经是相对路径）
    if (originalUrl.includes('/api/image-proxy') || originalUrl.startsWith('/') || originalUrl.startsWith('data:')) {
      return originalUrl
    }

    // ✅ 优先级 2: 检查 Image 对象缓存（包含完整的 Image 对象）
    const imageCacheKey = CacheKeys.image({ originalUrl })
    const cachedImage = getCached<ResolversParentTypes['Image']>(imageCacheKey)
    if (cachedImage && cachedImage.url) {
      return cachedImage.url
    }

    // ✅ 优先级 3: 外部 URL + requestOrigin 时自动构建代理 URL
    const isExternalUrl = originalUrl.startsWith('http://') || originalUrl.startsWith('https://')
    if (isExternalUrl && graphQLContext.requestOrigin) {
      const proxyUrl = `${graphQLContext.requestOrigin.replace(/\/$/, '')}/api/image-proxy?url=${encodeURIComponent(originalUrl)}`
      const imageId = resolveImageId(parent)
      const dimensions = resolveImageDimensions(parent)
      const imageObject: ResolversParentTypes['Image'] = {
        id: imageId,
        url: proxyUrl,
        dimensions: dimensions || undefined,
        __typename: GraphQLTypename.Image,
      }
      // graphQLcache setCached 的 ttl 为毫秒，与 schema/CacheTTL 一致
      setCached(imageCacheKey, imageObject, CACHE_TTL.IMAGE)
      return proxyUrl
    }

    // ✅ 优先级 4: 由 directive 或上层传入的 args.url（Schema 上 Image.url 无参数，仅作扩展点）
    if (args.url && typeof args.url === 'string') {
      const imageId = resolveImageId(parent)
      const dimensions = resolveImageDimensions(parent)
      const imageObject: ResolversParentTypes['Image'] = {
        id: imageId,
        url: args.url,
        dimensions: dimensions || undefined,
        __typename: GraphQLTypename.Image,
      }
      setCached(imageCacheKey, imageObject, CACHE_TTL.IMAGE)
      return args.url
    }

    // ✅ 无 requestOrigin 或非 http(s) 时返回原始 URL（符合 schema：String!）
    // 这确保即使代理失败，也返回一个有效的字符串
    return originalUrl
  }

  // ✅ Fallback: 返回空字符串而不是 null（符合 schema 要求：String!）
  // 虽然这不是理想情况，但确保类型安全
  // 在实际使用中，Image 对象应该总是有 url 字段
  return ''
}

/**
 * Resolve Image dimensions field
 * Returns dimensions if available in parent
 * ✅ 数据优先级：父对象 dimensions > 缓存 > undefined
 *
 * @param parent - Image parent object
 * @returns Dimensions object or undefined
 */
function resolveImageDimensions(
  parent: ImageParent | undefined | null
): Maybe<ResolversParentTypes['Dimensions']> {
  if (parent && typeof parent === 'object') {
    // ✅ 优先级 1: 使用父对象中的 dimensions（如果已存在）
    if ('dimensions' in parent && parent.dimensions) {
      const dims = parent.dimensions
      if (typeof dims === 'object' && ('width' in dims || 'height' in dims)) {
        const width = typeof dims.width === 'number' ? dims.width : undefined
        const height = typeof dims.height === 'number' ? dims.height : undefined
        if (width !== undefined || height !== undefined) {
          return {
            id: `${resolveImageId(parent)}_dimensions`,
            width: width,
            height: height,
            __typename: GraphQLTypename.Dimensions,
          }
        }
      }
    }

    // ✅ 优先级 2: 如果 parent 有 url，尝试从缓存获取完整的 Image 对象
    if ('url' in parent && typeof parent.url === 'string' && parent.url) {
      const originalUrl = parent.url as ImageDataSourceType['url']
      const imageCacheKey = CacheKeys.image({ originalUrl })
      const cachedImage = getCached<ResolversParentTypes['Image']>(imageCacheKey)
      if (cachedImage && cachedImage.dimensions) {
        return cachedImage.dimensions
      }
    }
  }
  return undefined
}

export const ImageResolvers = {
  Image: {
    id: (parent: ResolversParentTypes['Image']) => resolveImageId(parent as ImageParent),
    url: (
      parent: ResolversParentTypes['Image'],
      args: ResolversParentTypes['Image'],
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ) => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      return resolveImageUrl(parent as ImageParent, args, graphQLContext, info)
    },
    dimensions: (parent: ResolversParentTypes['Image']) => resolveImageDimensions(parent as ImageParent),
  },
}

