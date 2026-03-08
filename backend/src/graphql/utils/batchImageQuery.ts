/**
 * Batch Image Query Utility
 *
 * Provides utilities for efficiently batch querying token logo images
 * for multiple tokens to get local logo paths and image data.
 */

import logger from '../../utils/logger.js'
import type { Chain } from '../../types/chain.js'
import { AddressValidator } from '../utils/validation.js'
import { getLocalLogoPath, getLocalToken, batchGetLocalLogoPaths } from '../services/localDataService.js'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'

// Get __dirname equivalent for ES modules
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// 本地图片目录路径（与 localDataService 统一：backend/src/web）
const WEB_DATA_DIR = path.resolve(__dirname, '../../web')

/**
 * Image data for a single token
 */
export interface TokenImageData {
  /** Token ID (chain:address) */
  tokenId: string
  /** Token chain */
  chain: Chain
  /** Token address */
  address: string
  /** Local logo file path (if exists) */
  localLogoPath?: string | null
  /** Image buffer (if loaded) */
  imageBuffer?: Buffer | null
  /** Content type (image/png or image/svg+xml) */
  contentType?: string | null
  /** Whether the image exists locally */
  exists: boolean
  /** Request context (optional, for logging and debugging) */
  context?: Record<string, unknown>
}

/**
 * Options for batch image queries
 */
export interface BatchImageQueryOptions {
  /** 批处理大小（每批处理的 token 数量） */
  batchSize?: number
  /** 并发数（同时执行的批次数量） */
  concurrency?: number
  /** Whether to load image buffers (defaults to false) */
  loadImageBuffers?: boolean
  /** Continue on error (defaults to true) */
  continueOnError?: boolean
  /** Request context (optional, for logging and debugging) */
  context?: Record<string, unknown>
}

const DEFAULT_OPTIONS: Required<Omit<BatchImageQueryOptions, 'context'>> & { context: Record<string, unknown> } = {
  batchSize: 50,
  concurrency: 5,
  loadImageBuffers: false,
  continueOnError: true,
  context: {},
}

/**
 * Batch query local logo paths for multiple tokens
 *
 * This function efficiently queries local logo file paths for multiple tokens in parallel,
 * respecting concurrency limits and error handling.
 *
 * @param tokens - Array of token identifiers (chain + address)
 * @param options - Batch query options
 * @returns Map of token ID to image data
 *
 * @example
 * ```typescript
 * const imageData = await batchQueryTokenImages([
 *   { chain: 'ETHEREUM', address: '0x...' },
 *   { chain: 'POLYGON', address: '0x...' },
 * ], { batchSize: 50, concurrency: 5 })
 * ```
 */
export async function batchQueryTokenImages(
  tokens: Array<{ chain: Chain; address: string; id?: string }>,
  options: BatchImageQueryOptions = {}
): Promise<Map<string, TokenImageData>> {
  const opts = { ...DEFAULT_OPTIONS, ...options }
  const results = new Map<string, TokenImageData>()

  if (tokens.length === 0) {
    return results
  }

  // ✅ 批量查询 Token Images（实现批处理和并发控制）
  // Batch query Token Images (implement batch processing and concurrency control)
  // 1. 将 tokens 分成多个批次（batchSize）
  const batches: Array<Array<{ chain: Chain; address: string; id?: string }>> = []
  for (let i = 0; i < tokens.length; i += opts.batchSize) {
    batches.push(tokens.slice(i, i + opts.batchSize))
  }

  // ✅ 只在有多个批次或查询数量较大时输出日志，减少日志噪音
  if (batches.length > 1 || tokens.length > 10) {
    logger.debug('batchQueryTokenImages: Processing queries with batching and concurrency control', {
      ...opts.context,
      totalTokens: tokens.length,
      batchSize: opts.batchSize,
      concurrency: opts.concurrency,
      totalBatches: batches.length,
      loadImageBuffers: opts.loadImageBuffers,
    })
  }

  // 2. 按并发数控制批次执行，保持结果顺序
  for (let i = 0; i < batches.length; i += opts.concurrency) {
    const concurrentBatches = batches.slice(i, i + opts.concurrency)

    // 并发执行多个批次
    const batchPromises = concurrentBatches.map(async (batch) => {
      // ✅ 使用批量查询优化性能（同步操作，更快）
      // Use batch query to optimize performance (synchronous operation, faster)
      const logoPathsMap = batchGetLocalLogoPaths(batch)

      const batchResults = await Promise.allSettled(
        batch.map(async (token) => {
          const tokenId = token.id || `${token.chain}:${token.address}`

          try {
            // 从批量查询结果中获取本地 logo 路径
            const localLogoPath = logoPathsMap.get(tokenId) || null
            const exists = localLogoPath !== null && (localLogoPath ? fs.existsSync(localLogoPath) : false)

            let imageBuffer: Buffer | null = null
            let contentType: string | null = null

            // 如果需要加载图片缓冲区
            if (opts.loadImageBuffers && localLogoPath && exists) {
              try {
                imageBuffer = fs.readFileSync(localLogoPath)
                contentType = localLogoPath.endsWith('.svg') ? 'image/svg+xml' : 'image/png'
              } catch (readError) {
                logger.debug('batchQueryTokenImages: Failed to read image file', {
                  ...opts.context,
                  tokenId,
                  chain: token.chain,
                  address: token.address,
                  localLogoPath,
                  error: readError instanceof Error ? readError.message : String(readError),
                })
              }
            }

            return {
              tokenId,
              chain: token.chain,
              address: token.address,
              localLogoPath,
              imageBuffer,
              contentType,
              exists,
              context: opts.context,
            } as TokenImageData
          } catch (error) {
            if (!opts.continueOnError) {
              throw error
            }

            logger.debug('batchQueryTokenImages: Failed to get image data', {
              ...opts.context,
              tokenId,
              chain: token.chain,
              address: token.address,
              error: error instanceof Error ? error.message : String(error),
            })

            // Return null data for failed tokens
            return {
              tokenId,
              chain: token.chain,
              address: token.address,
              localLogoPath: null,
              imageBuffer: null,
              contentType: null,
              exists: false,
              context: opts.context,
            } as TokenImageData
          }
        })
      )

      // 转换 PromiseSettledResult 为 TokenImageData
      return batchResults.map((result, index) => {
        if (result.status === 'fulfilled') {
          return result.value
        } else {
          const token = batch[index]
          const tokenId = token.id || `${token.chain}:${token.address}`
          return {
            tokenId,
            chain: token.chain,
            address: token.address,
            localLogoPath: null,
            imageBuffer: null,
            contentType: null,
            exists: false,
            context: opts.context,
          } as TokenImageData
        }
      })
    })

    // 等待当前并发批次完成，并按顺序添加到结果
    const batchResults = await Promise.all(batchPromises)
    // 按批次顺序展平结果
    for (const batchResult of batchResults) {
      for (const result of batchResult) {
        results.set(result.tokenId, result)
      }
    }
  }

  return results
}

/**
 * Batch query local logo paths with fallback to local token data
 *
 * This function queries local logo file paths and also checks local token data
 * for logoURI if local file doesn't exist.
 *
 * @param tokens - Array of token identifiers (chain + address)
 * @param options - Batch query options
 * @returns Map of token ID to image data
 */
export async function batchQueryTokenImagesWithFallback(
  tokens: Array<{ chain: Chain; address: string; id?: string }>,
  options: BatchImageQueryOptions = {}
): Promise<Map<string, TokenImageData>> {
  const opts = { ...DEFAULT_OPTIONS, ...options }
  const results = new Map<string, TokenImageData>()

  if (tokens.length === 0) {
    return results
  }

  // ✅ 批量查询 Token Images（实现批处理和并发控制）
  // Batch query Token Images (implement batch processing and concurrency control)
  // 1. 将 tokens 分成多个批次（batchSize）
  const batches: Array<Array<{ chain: Chain; address: string; id?: string }>> = []
  for (let i = 0; i < tokens.length; i += opts.batchSize) {
    batches.push(tokens.slice(i, i + opts.batchSize))
  }

  // ✅ 只在有多个批次或查询数量较大时输出日志，减少日志噪音
  if (batches.length > 1 || tokens.length > 10) {
    logger.debug('batchQueryTokenImagesWithFallback: Processing queries with batching and concurrency control', {
      ...opts.context,
      totalTokens: tokens.length,
      batchSize: opts.batchSize,
      concurrency: opts.concurrency,
      totalBatches: batches.length,
      loadImageBuffers: opts.loadImageBuffers,
    })
  }

  // 2. 按并发数控制批次执行，保持结果顺序
  for (let i = 0; i < batches.length; i += opts.concurrency) {
    const concurrentBatches = batches.slice(i, i + opts.concurrency)

    // 并发执行多个批次
    const batchPromises = concurrentBatches.map(async (batch) => {
      const batchResults = await Promise.allSettled(
        batch.map(async (token) => {
          const tokenId = token.id || `${token.chain}:${token.address}`

          try {
            // 优先级 1: 获取本地 logo 路径
            let localLogoPath = getLocalLogoPath(token.chain, token.address)
            let exists = localLogoPath !== null && (localLogoPath ? fs.existsSync(localLogoPath) : false)

            // 优先级 2: 如果本地文件不存在，尝试从 local token data 获取 logoURI
            if (!exists) {
              const localToken = AddressValidator.isChainOnlyForLookup(token.address) ? getLocalToken(token.chain) : getLocalToken(token.chain, token.address)
              if (localToken) {
                // 优先使用 project.logoURI，然后是 token.logoURI
                const logoUri = localToken.project?.logoURI || localToken.logoURI

                if (logoUri) {
                  // 如果是本地路径，检查文件是否存在
                  if (logoUri.startsWith('/web/token-logos/')) {
                    const localPath = path.join(WEB_DATA_DIR, logoUri.replace('/web/', ''))
                    if (fs.existsSync(localPath)) {
                      localLogoPath = localPath
                      exists = true
                    }
                  } else if (logoUri.startsWith('http://') || logoUri.startsWith('https://')) {
                    // 外部 URL，不设置 localLogoPath，但标记为存在（有 logoURI）
                    exists = true
                    // 可以在这里设置 logoURI 作为备用信息
                    // localLogoPath = logoUri
                  }
                }
              }
            }

            let imageBuffer: Buffer | null = null
            let contentType: string | null = null

            // 如果需要加载图片缓冲区
            if (opts.loadImageBuffers && localLogoPath && exists && fs.existsSync(localLogoPath)) {
              try {
                imageBuffer = fs.readFileSync(localLogoPath)
                contentType = localLogoPath.endsWith('.svg') ? 'image/svg+xml' : 'image/png'
              } catch (readError) {
                logger.debug('batchQueryTokenImagesWithFallback: Failed to read image file', {
                  ...opts.context,
                  tokenId,
                  chain: token.chain,
                  address: token.address,
                  localLogoPath,
                  error: readError instanceof Error ? readError.message : String(readError),
                })
              }
            }

            return {
              tokenId,
              chain: token.chain,
              address: token.address,
              localLogoPath,
              imageBuffer,
              contentType,
              exists,
              context: opts.context,
            } as TokenImageData
          } catch (error) {
            if (!opts.continueOnError) {
              throw error
            }

            logger.debug('batchQueryTokenImagesWithFallback: Failed to get image data', {
              ...opts.context,
              tokenId,
              chain: token.chain,
              address: token.address,
              error: error instanceof Error ? error.message : String(error),
            })

            // Return null data for failed tokens
            return {
              tokenId,
              chain: token.chain,
              address: token.address,
              localLogoPath: null,
              imageBuffer: null,
              contentType: null,
              exists: false,
              context: opts.context,
            } as TokenImageData
          }
        })
      )

      // 转换 PromiseSettledResult 为 TokenImageData
      return batchResults.map((result, index) => {
        if (result.status === 'fulfilled') {
          return result.value
        } else {
          const token = batch[index]
          const tokenId = token.id || `${token.chain}:${token.address}`
          return {
            tokenId,
            chain: token.chain,
            address: token.address,
            localLogoPath: null,
            imageBuffer: null,
            contentType: null,
            exists: false,
            context: opts.context,
          } as TokenImageData
        }
      })
    })

    // 等待当前并发批次完成，并按顺序添加到结果
    const batchResults = await Promise.all(batchPromises)
    // 按批次顺序展平结果
    for (const batchResult of batchResults) {
      for (const result of batchResult) {
        results.set(result.tokenId, result)
      }
    }
  }

  return results
}

