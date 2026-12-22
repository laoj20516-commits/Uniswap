/**
 * Data Prefetching Strategy
 *
 * Implements prefetching strategies to reduce query latency by
 * fetching related data in parallel or proactively.
 */

import fs from 'fs'
import path from 'path'
import { getLogger } from '../../utils/logger.js'
// ✅ 不再使用 batchQuery.ts，直接使用 tokensService.queryTokens
import axios from 'axios'
import type { Chain } from '../../types/chain.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import type { ContractInput } from '../../types/graphql.inputs.js'
import type { QueryTokenArgs } from '../../types/graphql.queries.js'
import { extractOriginalImageUrl } from '../../utils/getTokenProject.js'
import { getLocalLogoPath, getLocalTokenForLookup } from '../services/localDataService.js'
import { getTokenMarketData } from '../services/tokenMarketService.js'
import { getTokenProjectData } from '../services/tokenProjectService.js'
import { CacheKeys } from './CacheKeyBuilder.js'
import { CACHE_TTL as UNIFIED_CACHE_TTL, msToSeconds } from './CacheTTL.js'
import { CACHE_TTL, getCached, setCached } from './graphQLcache.js'
// 统一导入数据源类型，确保类型一致性
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
// ✅ 导入验证工具，确保 chain 验证和 chainId 处理的一致性
import { AddressValidator, filterTokenPairsWithValidChainAddress } from '../utils/validation.js'
import { validateAndNormalizeAddressForChain } from './multiChainQuery.js'
// ✅ 导入 chainInfo 类型和函数，确保使用统一的链信息接口
import { getBackendChainInfoFromChainId } from '../../types/chainInfo.types.js'
import { getBackendWebDir } from '../../utils/runtimePaths.js'

const WEB_DATA_DIR = getBackendWebDir()

/**
 * GraphQL Boolean type alias
 * Maps to GraphQL schema Boolean type (optional: Boolean, required: Boolean!)
 * In TypeScript, boolean corresponds to GraphQL Boolean type
 */
type GraphQLBoolean = boolean

/**
 * Prefetch Options Interface
 *
 * Defines options for token data prefetching strategies.
 * All boolean fields correspond to GraphQL Boolean type in schema.ts
 *
 * @see {@link ../schema.ts} For GraphQL schema Boolean type definition
 */
export interface PrefetchOptions {
  /** Prefetch token project data (corresponds to GraphQL Boolean) */
  prefetchProject?: GraphQLBoolean
  /** Prefetch token market data (corresponds to GraphQL Boolean) */
  prefetchMarket?: GraphQLBoolean
  /** Prefetch image content for external URLs only (corresponds to GraphQL Boolean) */
  prefetchImage?: GraphQLBoolean
  /** Fetch in parallel vs sequential (corresponds to GraphQL Boolean) */
  parallel?: GraphQLBoolean
}

const DEFAULT_OPTIONS: Required<PrefetchOptions> = {
  prefetchProject: true,
  prefetchMarket: true,
  prefetchImage: true, // 启用图片预热（提升用户体验）
  parallel: true,
}

/**
 * Prefetch token project and market data for multiple tokens
 * This can be called proactively or in parallel with main queries
 *
 * Optionally prefetches token basic data from subgraph using batch query
 * for better performance when tokens are not yet in cache
 */
export async function prefetchTokenData(
  tokens: Array<{ chain: Chain; address: string }>,
  options: PrefetchOptions & { prefetchBasicData?: GraphQLBoolean } = {},
): Promise<void> {
  // ✅ 合并默认选项和用户选项，确保所有 PrefetchOptions 字段都有值
  const opts: Required<PrefetchOptions> & { prefetchBasicData?: boolean } = {
    ...DEFAULT_OPTIONS,
    ...options,
  }
  // 默认走「缓存优先」：仅对未命中 Token 缓存的合约再 batch 拉基础数据，减轻后端压力。
  // 显式传入 prefetchBasicData: true 或设置 PREFETCH_TOKEN_BASIC_FORCE=true 时，跳过缓存检查（旧行为）。
  // ✅ 显式类型注解，确保 prefetchOpts 的类型与 PrefetchOptions 一致
  const { prefetchBasicData: explicitPrefetchBasic, ...prefetchOpts } = opts
  const forceBasicPrefetch =
    process.env.PREFETCH_TOKEN_BASIC_FORCE === 'true' ||
    process.env.PREFETCH_TOKEN_BASIC_FORCE === '1'
  let prefetchBasicData = explicitPrefetchBasic === true || forceBasicPrefetch
  const typedPrefetchOpts: Required<PrefetchOptions> = prefetchOpts

  if (tokens.length === 0) {
    getLogger().debug('prefetchTokenData: No tokens to prefetch', {
      tokensCount: tokens.length,
      tokens: tokens.map((t) => ({
        token: `${t.chain || ChainEnum.Ethereum}:${t.address || 'unknown'}`,
      })),
    })
    return
  }

  // Check cache status for tokens to determine if basic data prefetch is needed
  // If prefetchBasicData is explicitly set, use that value
  // Otherwise, check if tokens are already in cache
  // Use a Map to store cache status for each token (since tokens array doesn't have cacheKeys property)
  const tokenCacheStatusMap = new Map<string, { token: boolean; batch: boolean }>()

  if (prefetchBasicData === false) {
    const tokensNeedingBasicData: Array<{ chain: Chain; address: string }> = []
    const tokensInCache: Array<{ chain: Chain; address: string }> = []

    for (const token of tokens) {
      // ✅ 使用统一的缓存键系统：batchQuery 和 token 查询都使用 CacheKeys.token()
      // 格式: token:chain:address
      // ✅ 使用 QueryTokenArgs 类型确保类型一致性
      const cacheKey = CacheKeys.token({
        chain: token.chain as Chain,
        address: token.address || 'unknown',
      } as QueryTokenArgs)
      // ✅ 使用 ResolversParentTypes['Token'] 类型而不是 any
      const cached = getCached<ResolversParentTypes['Token']>(cacheKey)

      const cacheStatus = {
        token: !!cached,
        batch: !!cached, // batchQuery 现在也使用相同的缓存键
      }

      // Store cache status in map for later use in logs
      const tokenKey = `${token.chain || ChainEnum.Ethereum}:${token.address || 'unknown'}`
      tokenCacheStatusMap.set(tokenKey, cacheStatus)

      if (cached) {
        tokensInCache.push(token)
      } else {
        tokensNeedingBasicData.push(token)
      }
    }

    // If any tokens are missing from cache, enable basic data prefetch
    if (tokensNeedingBasicData.length > 0) {
      prefetchBasicData = true
      getLogger().debug(
        `prefetchTokenData: ${tokensInCache.length} token(s) in cache, ${tokensNeedingBasicData.length} token(s) need basic data prefetch`,
        {
          tokensInCache: tokensInCache.map((t) => ({
            token: `${t.chain || ChainEnum.Ethereum}:${t.address || 'unknown'}`,
            cacheKeys: tokenCacheStatusMap.get(
              `${t.chain || ChainEnum.Ethereum}:${t.address || 'unknown'}`,
            ) || { token: false, batch: false },
          })),
          tokensNeedingBasicData: tokensNeedingBasicData.map((t) => ({
            token: `${t.chain || ChainEnum.Ethereum}:${t.address || 'unknown'}`,
            cacheKeys: tokenCacheStatusMap.get(`${t.chain}:${t.address}`) || {
              token: false,
              batch: false,
            },
          })),
        },
      )
    } else {
      getLogger().debug(
        `prefetchTokenData: All ${tokens.length} token(s) already in cache, skipping basic data prefetch`,
        {
          tokens: tokensInCache.map((t) => ({
            token: `${t.chain || ChainEnum.Ethereum}:${t.address || 'unknown'}`,
            cacheKeys: tokenCacheStatusMap.get(
              `${t.chain || ChainEnum.Ethereum}:${t.address || 'unknown'}`,
            ) || { token: false, batch: false },
          })),
        },
      )
    }
  } else if (prefetchBasicData === true) {
    // If explicitly enabled, log that we're skipping cache check
    getLogger().debug(
      `prefetchTokenData: prefetchBasicData explicitly enabled, skipping cache check`,
    )
  }

  getLogger().debug(
    `prefetchTokenData: Prefetching data for ${tokens.length} tokens (basic: ${prefetchBasicData}, project: ${typedPrefetchOpts.prefetchProject}, market: ${typedPrefetchOpts.prefetchMarket}, image: ${typedPrefetchOpts.prefetchImage})`,
  )

  // Step 1: Optionally prefetch basic token data from subgraph using batch query
  // This ensures token basic info is cached before fetching project/market data
  // Note: batchQueryTokensMultiChain can handle any number of tokens (0, 1, or many)
  // The "batch" in the name refers to the parallel querying strategy, not a quantity requirement
  if (prefetchBasicData) {
    // ✅ 构建 ContractInput[] 数组，直接使用 tokensService.queryTokens
    const contracts: ContractInput[] = []
    for (const t of tokens) {
      try {
        // ✅ 验证并规范化 chain 值
        const chain = validateAndNormalizeAddressForChain(
          (t.chain as Chain) || ChainEnum.Ethereum,
          t.address,
        )
        if (t.address) {
          // 检查是否已存在相同的 contract（通过 chain:address 比较）
          const exists = contracts.some(
            (c) =>
              c.chain === chain?.chain && c.address?.toLowerCase() === t.address?.toLowerCase(),
          )
          if (!exists) {
            contracts.push({
              chain: chain?.chain || ChainEnum.Ethereum,
              address: t.address,
            } as ContractInput)
          }
        }
      } catch (error) {
        // 如果验证失败，跳过该 token 并记录警告
        getLogger().debug('prefetchTokenData: Failed to validate chain for token, skipping', {
          token: `${t.chain}:${t.address}`,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    if (contracts.length === 0) {
      getLogger().debug('prefetchTokenData: No valid contracts after validation', {
        tokensCount: tokens.length,
      })
    } else {
      try {
        // ✅ 直接使用 tokensService.queryTokens 预取 token 基础数据
        // 这比通过 batchQuery.ts 更直接，避免了额外的包装层
        const { queryTokens } = await import('../services/tokensService.js')
        await queryTokens(contracts, {
          batchSize: 50,
          concurrency: 5,
          enableCache: true,
          cacheTTL: CACHE_TTL.TOKEN, // ✅ 使用统一的 TTL 配置
          useFullQuery: true,
          context: {},
        })
        // ✅ 仅在详细日志模式下输出，减少日志噪音
        if (process.env.VERBOSE_LOGS === 'true') {
          getLogger().debug(
            'prefetchTokenData: Prefetched basic data for tokens via tokensService',
            {
              tokensCount: tokens.length,
              contractsCount: contracts.length,
              tokens: tokens.map((t) => ({
                token: `${t.chain}:${t.address}`,
                cacheKeys: tokenCacheStatusMap.get(`${t.chain}:${t.address}`) || {
                  token: false,
                  batch: false,
                },
              })),
            },
          )
        }
      } catch (error) {
        // ✅ 改进错误日志，包含更多调试信息
        const errorMessage = error instanceof Error ? error.message : String(error)
        const errorStack = error instanceof Error ? error.stack : undefined
        const errorName = error instanceof Error ? error.name : typeof error
        const errorCause = error instanceof Error && 'cause' in error ? error.cause : undefined

        // ✅ 计算唯一的 chains 用于日志
        const uniqueChains = Array.from(new Set(contracts.map((c) => c.chain)))

        getLogger().error('prefetchTokenData: Batch prefetch basic token data failed:', {
          error: errorMessage,
          errorName,
          errorStack,
          errorCause: errorCause
            ? errorCause instanceof Error
              ? errorCause.message
              : String(errorCause)
            : undefined,
          tokensCount: tokens.length,
          contractsCount: contracts.length,
          uniqueChainsCount: uniqueChains.length,
          uniqueChains,
          contracts: contracts.slice(0, 20).map((c) => ({
            chain: c.chain,
            address: c.address,
          })),
          tokens: tokens.slice(0, 20).map((t) => ({
            token: `${t.chain}:${t.address}`,
            cacheKeys: tokenCacheStatusMap.get(`${t.chain}:${t.address}`) || {
              token: false,
              batch: false,
            },
          })),
          prefetchOptions: {
            prefetchBasicData,
            prefetchProject: typedPrefetchOpts.prefetchProject,
            prefetchMarket: typedPrefetchOpts.prefetchMarket,
            prefetchImage: typedPrefetchOpts.prefetchImage,
            parallel: typedPrefetchOpts.parallel,
          },
          note: 'This is a non-critical prefetch operation. Main query will continue normally.',
        })
        // Continue with project/market prefetch even if basic data prefetch fails
      }
    }
  }

  // Step 2: Prefetch project and market data
  // Note: getTokenProjectData and getTokenMarketData already check their internal caches,
  // so calling them will quickly return cached data if available, avoiding API calls
  const prefetchPromises: Promise<void>[] = []

  for (const token of tokens) {
    if (typedPrefetchOpts.parallel) {
      // Fetch project and market data in parallel
      // These functions will check their internal caches first, so this is safe to call
      if (typedPrefetchOpts.prefetchProject) {
        prefetchPromises.push(
          getTokenProjectData(token.chain as Chain, token.address || 'unknown')
            .then((projectData) => {
              // 如果启用了图片预热，且获取到了 project 数据，尝试预热图片
              if (typedPrefetchOpts.prefetchImage && projectData?.logo?.url) {
                const logoUrl = projectData.logo.url
                prefetchImageContent(
                  logoUrl,
                  token.chain as Chain,
                  token.address || 'unknown',
                ).catch((error) => {
                  getLogger().debug('prefetchTokenData: Prefetch image failed for token:', {
                    token: `${token.chain || ChainEnum.Ethereum}:${token.address || 'unknown'}`,
                    logoUrl,
                    error: error instanceof Error ? error.message : String(error),
                  })
                })
              }
            })
            .catch((error) => {
              getLogger().debug('prefetchTokenData: Prefetch project failed for token:', {
                token: `${token.chain || ChainEnum.Ethereum}:${token.address || 'unknown'}`,
                error: error instanceof Error ? error.message : String(error),
                stack: error instanceof Error ? error.stack : undefined,
              })
            }),
        )
      }

      if (typedPrefetchOpts.prefetchMarket) {
        prefetchPromises.push(
          getTokenMarketData(token.chain as Chain, token.address || 'unknown')
            .then(() => {})
            .catch((error) => {
              getLogger().debug('prefetchTokenData: Prefetch market failed for token:', {
                token: `${token.chain || ChainEnum.Ethereum}:${token.address || 'unknown'}`,
                error: error instanceof Error ? error.message : String(error),
                stack: error instanceof Error ? error.stack : undefined,
              })
            }),
        )
      }
    } else {
      // Sequential prefetching
      // These functions will check their internal caches first, so this is safe to call
      if (typedPrefetchOpts.prefetchProject) {
        prefetchPromises.push(
          getTokenProjectData(
            (token.chain as Chain) || (ChainEnum.Ethereum as Chain),
            token.address || 'unknown',
          )
            .then((projectData) => {
              // 如果启用了图片预热，且获取到了 project 数据，尝试预热图片
              if (typedPrefetchOpts.prefetchImage && projectData?.logo?.url) {
                const logoUrl = projectData.logo.url
                prefetchImageContent(
                  logoUrl,
                  (token.chain as Chain) || (ChainEnum.Ethereum as Chain),
                  token.address || 'unknown',
                ).catch((error) => {
                  getLogger().debug('prefetchTokenData: Prefetch image failed for token:', {
                    token: `${token.chain || ChainEnum.Ethereum}:${token.address || 'unknown'}`,
                    logoUrl,
                    error: error instanceof Error ? error.message : String(error),
                  })
                })
              }
              if (typedPrefetchOpts.prefetchMarket) {
                return getTokenMarketData(
                  (token.chain as Chain) || (ChainEnum.Ethereum as Chain),
                  token.address || 'unknown',
                ).then(() => {})
              }
              return undefined
            })
            .catch((error) => {
              getLogger().debug('prefetchTokenData: Prefetch failed for token:', {
                token: `${token.chain || ChainEnum.Ethereum}:${token.address || 'unknown'}`,
                error: error instanceof Error ? error.message : String(error),
                stack: error instanceof Error ? error.stack : undefined,
              })
            }),
        )
      } else if (typedPrefetchOpts.prefetchMarket) {
        prefetchPromises.push(
          getTokenMarketData(
            (token.chain as Chain) || (ChainEnum.Ethereum as Chain),
            token.address || 'unknown',
          )
            .then(() => {})
            .catch((error) => {
              getLogger().debug('prefetchTokenData: Prefetch market failed for token:', {
                token: `${token.chain || ChainEnum.Ethereum}:${token.address || 'unknown'}`,
                error: error instanceof Error ? error.message : String(error),
                stack: error instanceof Error ? error.stack : undefined,
              })
            }),
        )
      }
    }
  }

  // Wait for all prefetch operations to complete (fire and forget for prefetch)
  if (prefetchPromises.length > 0) {
    Promise.all(prefetchPromises).catch((error) => {
      getLogger().debug('prefetchTokenData: Some prefetch operations failed:', {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      })
    })
  }
}

/**
 * Prefetch image content for external URLs
 * Uses the same cache key as imageProxy to ensure consistency
 *
 * @param logoUrl Logo URL (can be proxied URL or original URL)
 * @param chain Token chain (for logging)
 * @param address Token address (for logging)
 */
async function prefetchImageContent(logoUrl: string, chain: Chain, address: string): Promise<void> {
  if (!logoUrl) {
    return
  }

  // 提取原始 URL（从代理 URL 或直接使用原始 URL）
  // extractOriginalImageUrl 会自动处理 IPFS URL，转换为 HTTP URL
  const originalUrl = extractOriginalImageUrl(logoUrl)

  // 如果无法提取原始 URL（本地路径等），跳过预热
  if (!originalUrl) {
    return
  }

  // 验证是否为外部 URL（HTTP/HTTPS）
  // IPFS URL 已经被 extractOriginalImageUrl 转换为 HTTP URL
  if (!originalUrl.startsWith('http://') && !originalUrl.startsWith('https://')) {
    return
  }

  // ✅ localhost/127.0.0.1 即本机：token-logos 只从本地磁盘读，不请求自己
  let isLocalServerTokenLogos = false
  try {
    const u = new URL(originalUrl)
    isLocalServerTokenLogos =
      (u.hostname === 'localhost' || u.hostname === '127.0.0.1') &&
      u.pathname.includes('/token-logos/')
  } catch {
    // ignore
  }

  // ✅ 统一使用 image 缓存键（替换旧的 logoURI）
  // image 方法接受 { originalUrl: string; id?: string } 参数
  const cacheKey = CacheKeys.image({ originalUrl })

  // 检查缓存是否已存在
  const cached = getCached<Buffer>(cacheKey)
  if (cached) {
    getLogger().debug('prefetchImageContent: Image already cached', {
      token: `${chain || ChainEnum.Ethereum}:${address || 'unknown'}`,
      originalUrl,
      cacheKey,
    })
    return
  }

  // ✅ 优先使用本地数据中的图片（token-logos 目录或 localTokens 中的本地路径），避免对外部 URL 请求超时/ECONNREFUSED
  try {
    const localLogoPath = getLocalLogoPath(chain, address)
    if (localLogoPath && fs.existsSync(localLogoPath)) {
      const imageBuffer = fs.readFileSync(localLogoPath)
      if (imageBuffer.length > 0) {
        const imageCacheTTL = msToSeconds(UNIFIED_CACHE_TTL.IMAGE)
        setCached(cacheKey, imageBuffer, imageCacheTTL)
        getLogger().debug('prefetchImageContent: Image from local file (token-logos)', {
          token: `${chain}:${address}`,
          originalUrl,
          localPath: localLogoPath,
        })
        return
      }
    }
    const localToken = getLocalTokenForLookup(chain, address)
    const logoUri = localToken?.project?.logoURI ?? localToken?.logoURI
    if (typeof logoUri === 'string' && logoUri.startsWith('/web/token-logos/')) {
      const localPath = path.join(WEB_DATA_DIR, logoUri.replace(/^\/web\//, ''))
      if (fs.existsSync(localPath)) {
        const imageBuffer = fs.readFileSync(localPath)
        if (imageBuffer.length > 0) {
          const imageCacheTTL = msToSeconds(UNIFIED_CACHE_TTL.IMAGE)
          setCached(cacheKey, imageBuffer, imageCacheTTL)
          getLogger().debug('prefetchImageContent: Image from local data (localTokens path)', {
            token: `${chain}:${address}`,
            originalUrl,
            localPath,
          })
          return
        }
      }
    }
  } catch (localErr) {
    // 本地读取失败时继续尝试外部 URL，不打断流程
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug('prefetchImageContent: Local image read failed, will try external URL', {
        token: `${chain}:${address}`,
        error: localErr instanceof Error ? localErr.message : String(localErr),
      })
    }
  }

  // localhost 即本机：仅用本地文件，不向自己发 HTTP 请求
  if (isLocalServerTokenLogos) {
    return
  }

  // 仅使用本地图片、不请求外部 URL（避免本地有图时仍请求外网导致超时）
  if (
    process.env.PREFETCH_IMAGE_LOCAL_ONLY === 'true' ||
    process.env.PREFETCH_IMAGE_SKIP_EXTERNAL === 'true'
  ) {
    getLogger().debug(
      'prefetchImageContent: Skipping external prefetch (PREFETCH_IMAGE_LOCAL_ONLY or PREFETCH_IMAGE_SKIP_EXTERNAL)',
      {
        token: `${chain}:${address}`,
        originalUrl,
      },
    )
    return
  }

  // 异步预热图片（不阻塞主流程）
  try {
    // 构建请求头（与 imageProxy 保持一致）
    const requestHeaders: Record<string, string> = {
      Accept: 'image/png,image/jpeg,image/jpg,image/gif,image/webp,image/*,*/*;q=0.8',
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    }

    // 根据域名选择不同的请求头策略
    const urlObj = new URL(originalUrl)
    const isCoinGecko = urlObj.hostname.includes('coingecko.com')
    if (isCoinGecko) {
      requestHeaders['Accept-Language'] = 'en-US,en;q=0.9'
      requestHeaders['Accept-Encoding'] = 'gzip, deflate, br'
      requestHeaders['Referer'] = 'https://www.coingecko.com/'
      requestHeaders['Origin'] = 'https://www.coingecko.com'
    } else {
      requestHeaders['Referer'] = 'https://app.uniswap.org/'
    }

    // 获取图片内容（显式不走代理，避免 HTTPS_PROXY 指向未启动的代理时 ECONNREFUSED；prefetch 仅做缓存预热，直连即可）
    const timeout =
      urlObj.hostname.includes('seadn.io') || urlObj.hostname.includes('opensea') ? 20000 : 15000
    const response = await axios.get(originalUrl, {
      responseType: 'arraybuffer',
      timeout,
      headers: requestHeaders,
      validateStatus: (status) => status >= 200 && status < 300,
      proxy: false,
    })

    if (response.data && response.data.length > 0) {
      const imageBuffer = Buffer.from(response.data)

      // ✅ 统一使用 image 缓存键和 TTL（替换旧的 logoURI）
      const imageCacheTTL = msToSeconds(UNIFIED_CACHE_TTL.IMAGE)
      setCached(cacheKey, imageBuffer, imageCacheTTL)

      getLogger().debug('prefetchImageContent: Image prefetched and cached', {
        token: `${chain || ChainEnum.Ethereum}:${address || 'unknown'}`,
        originalUrl,
        cacheKey,
        size: imageBuffer.length,
      })
    }
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error)
    const isTimeout = /timeout|ETIMEDOUT|timed out/i.test(errMsg)
    // 超时或网络错误时再尝试一次本地文件（本地有图时可能 getLocalLogoPath 未命中命名约定）
    if (isTimeout) {
      try {
        const localPath = getLocalLogoPath(chain, address)
        if (localPath && fs.existsSync(localPath)) {
          const imageBuffer = fs.readFileSync(localPath)
          if (imageBuffer.length > 0) {
            const imageCacheTTL = msToSeconds(UNIFIED_CACHE_TTL.IMAGE)
            setCached(cacheKey, imageBuffer, imageCacheTTL)
            getLogger().debug('prefetchImageContent: Used local image after external timeout', {
              token: `${chain}:${address}`,
              originalUrl,
              localPath,
            })
            return
          }
        }
      } catch {
        // ignore
      }
    }
    // 静默失败，不影响主流程。常见原因：超时、4xx/5xx、网络不可达、目标拒绝连接等
    getLogger().debug(`prefetchImageContent: Failed to prefetch image: ${errMsg}`, {
      token: `${chain}:${address}`,
      originalUrl,
      error: errMsg,
    })
  }
}

/**
 * Pool-like shapes accepted for token prefetch (local / cleaned / GraphQL parents).
 * Do not require LocalPoolDataSource.context — CleanedPoolData and V2/V3/V4 parents omit it.
 */
export type PrefetchablePool = {
  token0?: { id?: string; address?: string } | null
  token1?: { id?: string; address?: string } | null
  chain?: Chain
  chainId?: number | string
  address?: string
  poolId?: string
}

/**
 * Extract unique tokens from pool data for prefetching
 */
export function extractTokensFromPool(
  pool: PrefetchablePool,
  fallbackChain?: Chain,
): Array<{ chain: Chain; address: string }> {
  const tokens: Array<{ chain: Chain; address: string }> = []

  // ✅ 优先使用 pool.chain，如果无效则使用 fallbackChain，最后使用默认值
  let poolChain: Chain = fallbackChain || ChainEnum.Ethereum

  if (pool && typeof pool === 'object' && 'chain' in pool) {
    const chainValue = pool.chain
    // ✅ 验证 chain 是否为有效的 Chain enum 值
    if (chainValue && typeof chainValue === 'string') {
      try {
        // ✅ 这里只需要验证链本身，使用 AddressValidator.validateChain 即可
        poolChain = AddressValidator.validateChain(chainValue, 'chain')
      } catch (error) {
        // 如果验证失败，尝试从 chainId 转换
        if (pool.chainId !== undefined && pool.chainId !== null && pool.chainId !== '') {
          try {
            // ✅ 使用 AddressValidator.validateChainFromChainId 从 chainId 推导链
            poolChain = AddressValidator.validateChainFromChainId(pool.chainId, 'chainId')
          } catch {
            // 如果都失败，使用 fallbackChain 或默认值
            poolChain = fallbackChain || ChainEnum.Ethereum
          }
        } else {
          poolChain = fallbackChain || ChainEnum.Ethereum
        }
      }
    } else if (pool.chainId !== undefined && pool.chainId !== null && pool.chainId !== '') {
      // ✅ 如果 chain 无效但 chainId 存在，使用 getBackendChainInfoFromChainId 从 chainId 转换
      try {
        const chainIdNumber =
          typeof pool.chainId === 'number' ? pool.chainId : parseInt(String(pool.chainId), 10)
        if (!isNaN(chainIdNumber)) {
          const chainInfo = getBackendChainInfoFromChainId(chainIdNumber)
          if (chainInfo && chainInfo.chain) {
            poolChain = chainInfo.chain
          } else {
            poolChain = fallbackChain || ChainEnum.Ethereum
          }
        } else {
          poolChain = fallbackChain || ChainEnum.Ethereum
        }
      } catch {
        poolChain = fallbackChain || ChainEnum.Ethereum
      }
    } else {
      poolChain = fallbackChain || ChainEnum.Ethereum
    }
  } else {
    poolChain = fallbackChain || ChainEnum.Ethereum
  }

  if (pool?.token0?.id) {
    // ✅ 从 token.id 中提取纯地址（token.id 格式可能是 "chainId:address" 或纯地址）
    const token0Id = pool.token0.id
    const token0Address = token0Id.includes(':') ? token0Id.split(':')[1] : token0Id
    tokens.push({
      chain: poolChain || ChainEnum.Ethereum,
      address: token0Address.toLowerCase(),
    })
  }

  if (pool?.token1?.id) {
    // ✅ 从 token.id 中提取纯地址（token.id 格式可能是 "chainId:address" 或纯地址）
    const token1Id = pool.token1.id
    const token1Address = token1Id.includes(':') ? token1Id.split(':')[1] : token1Id
    tokens.push({
      chain: poolChain || ChainEnum.Ethereum,
      address: token1Address.toLowerCase(),
    })
  }

  return tokens
}

/**
 * Extract unique tokens from multiple pools for prefetching
 */
export function extractTokensFromPools(
  pools: PrefetchablePool[],
  fallbackChain?: Chain,
): Array<{ chain: Chain; address: string }> {
  const tokenMap = new Map<string, { chain: Chain; address: string }>()

  for (const pool of pools) {
    const tokens = extractTokensFromPool(pool, fallbackChain)
    for (const token of tokens) {
      const key = `${token.chain}:${token.address}`
      if (!tokenMap.has(key)) {
        tokenMap.set(key, token)
      }
    }
  }

  // Filter out tokens with mismatched chain+address (e.g. Solana pool token with EVM address)
  return filterTokenPairsWithValidChainAddress(Array.from(tokenMap.values()))
}

/**
 * Prefetch token data when pool data is queried
 * This improves subsequent queries for token.project and token.market
 *
 * Uses batch query to efficiently prefetch token basic data from subgraph,
 * then prefetches project and market data
 */
export async function prefetchTokensFromPools(
  pools: PrefetchablePool[],
  options: Partial<Required<PrefetchOptions>> = {},
): Promise<void> {
  if (!pools || pools.length === 0) {
    return
  }

  // ✅ 尝试从 pools 中提取 chain 作为 fallback（如果所有 pools 都是同一个 chain）
  // ✅ 使用 getBackendChainInfo 来获取链信息（如果 chainId 可用）
  let fallbackChain: Chain | undefined = undefined
  if (pools.length > 0 && pools[0].chain) {
    try {
      const chainValue = pools[0].chain
      // ✅ 这里只需要验证链本身，使用 AddressValidator.validateChain，而不是地址归一化
      fallbackChain = AddressValidator.validateChain(chainValue, 'chain')

      // ✅ 如果 chainId 可用，使用 getBackendChainInfo 来验证链信息
      if (typeof pools[0].chainId === 'number') {
        const chainInfo = getBackendChainInfoFromChainId(pools[0].chainId)
        if (chainInfo && chainInfo.chain) {
          fallbackChain = chainInfo.chain
        }
      }
    } catch {
      // 如果验证失败，fallbackChain 保持为 undefined
    }
  }

  const tokens = extractTokensFromPools(pools, fallbackChain)
  getLogger().debug('prefetchTokensFromPools: Prefetching tokens from pools:', {
    poolsCount: pools.length,
    pools: pools.map((p) => ({
      pool: `${p.chain || ChainEnum.Ethereum}:${p.address || p.poolId || 'unknown'}`,
      tokens: extractTokensFromPool(p, fallbackChain).map(
        (t: { chain: Chain; address: string }) => ({
          token: `${t.chain}:${t.address}`,
        }),
      ),
    })),
    tokensCount: tokens.length,
    tokens: tokens.map((t: { chain: Chain; address: string }) => ({
      token: `${t.chain}:${t.address}`,
    })),
  })
  if (tokens.length > 0) {
    // Enable basic data prefetch for pools (tokens might not be in cache yet)
    // This uses batchQueryTokensMultiChain to efficiently fetch token basic data
    await prefetchTokenData(tokens, {
      prefetchProject: options.prefetchProject ?? DEFAULT_OPTIONS.prefetchProject,
      prefetchMarket: options.prefetchMarket ?? DEFAULT_OPTIONS.prefetchMarket,
      prefetchImage: options.prefetchImage ?? DEFAULT_OPTIONS.prefetchImage,
      parallel: options.parallel ?? DEFAULT_OPTIONS.parallel,
    })
  }
}
