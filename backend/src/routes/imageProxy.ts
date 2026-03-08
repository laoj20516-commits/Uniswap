import { Router, Request, Response } from 'express'
import axios, { AxiosRequestConfig } from 'axios'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import https from 'https'
import http from 'http'
import { HttpsProxyAgent } from 'https-proxy-agent'
import { HttpProxyAgent } from 'http-proxy-agent'
import { logger } from '../utils/logger.js'
import { parseSafe } from '../types/index.js'
import { createDnsUtils, isDnsResolutionError } from '../utils/dnsUtils.js'
import { getCached, setCached } from '../graphql/utils/graphQLcache.js'
import { CACHE_TTL } from '../graphql/utils/CacheTTL.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { getLocalToken, getLocalLogoPath } from '../graphql/services/localDataService.js'
import { urlToLocalPath } from '../utils/urlPathUtils.js'
import { Chain, Chain as ChainEnum } from '../types/chain.js'
import { ChainId} from '../types/tradingApi.js'
import type { TokenListDataSource } from '../types/dataSource.types.js'
import { CHAIN_TO_CHAIN_ID } from '../graphql/client.js'
import { currencyFromChainIdAndAddress, isNativeCurrency } from '../graphql/utils/currencyResolver.js'
import { AddressValidator } from '../graphql/utils/validation.js'
import { mapTradingApiChainIdToGraphqlChain } from '../constants/chainAddresses.js'
import { getChainIdFromChainName } from '../utils/tradingApi.js'
import { getCurrentTimestamp, getCurrentISOString } from '../services/time-helpers/index.js'

// 统一使用 dnsUtils 做 DNS 解析（与 cacheWarmup 等共用，避免重复实现）
const dnsUtils = createDnsUtils()

// HTTP/HTTPS 代理配置（从环境变量读取）
const HTTP_PROXY = process.env.HTTP_PROXY || process.env.http_proxy
const HTTPS_PROXY = process.env.HTTPS_PROXY || process.env.https_proxy
const NO_PROXY = process.env.NO_PROXY || process.env.no_proxy || 'localhost,127.0.0.1'

/**
 * 创建 HTTP/HTTPS 代理 Agent（如果配置了代理）
 * 这可以绕过 DNS 解析问题，通过代理服务器访问外部资源
 */
function createProxyAgent(url: string): http.Agent | https.Agent | undefined {
  const urlObj = new URL(url)
  const isHttps = urlObj.protocol === 'https:'
  const proxyUrl = isHttps ? HTTPS_PROXY : HTTP_PROXY

  // 如果没有配置代理，返回 undefined
  if (!proxyUrl) {
    return undefined
  }

  // 检查是否在 NO_PROXY 列表中
  const hostname = urlObj.hostname
  const noProxyList = NO_PROXY.split(',').map((item) => item.trim())
  if (noProxyList.some((item) => hostname.includes(item) || item.includes(hostname))) {
    return undefined
  }

  try {
    if (isHttps) {
      return new HttpsProxyAgent(proxyUrl) as https.Agent
    } else {
      return new HttpProxyAgent(proxyUrl) as http.Agent
    }
  } catch (error) {
    logger.warn('imageProxy', 'createProxyAgent', 'Failed to create proxy agent', {
      proxyUrl,
      error: error instanceof Error ? error.message : String(error),
    })
    return undefined
  }
}

const router = Router()

// Get __dirname equivalent for ES modules
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// 本地图片目录路径（与 localDataService 统一使用 backend/src/web）
const WEB_DATA_DIR = path.resolve(__dirname, '../web')
const TOKEN_LOGOS_DIR = path.join(WEB_DATA_DIR, 'token-logos')
const LANDING_ASSETS_DIR = path.join(WEB_DATA_DIR, 'landing-assets')
const LANDING_SEADN_URL_TO_FILE_JSON = path.join(LANDING_ASSETS_DIR, 'url-to-file.json')
const TOKENLIST_PATH = path.join(WEB_DATA_DIR, 'tokenlist.json')

/** Landing 页 i.seadn.io URL -> 本地文件名（由 download:landing-seadn 生成），懒加载 */
let landingSeadnUrlToFile: Record<string, string> | null = null
function getLandingSeadnUrlMap(): Record<string, string> {
  if (landingSeadnUrlToFile !== null) return landingSeadnUrlToFile
  try {
    if (fs.existsSync(LANDING_SEADN_URL_TO_FILE_JSON)) {
      const raw = fs.readFileSync(LANDING_SEADN_URL_TO_FILE_JSON, 'utf-8')
      const parsed = parseSafe(raw)
      landingSeadnUrlToFile = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, string>) : {}
    } else {
      landingSeadnUrlToFile = {}
    }
  } catch {
    landingSeadnUrlToFile = {}
  }
  return landingSeadnUrlToFile
}
/** 用 origin+pathname 作为 key，与 downloadLandingSeadnImages 一致 */
function landingSeadnUrlToMapKey(url: string): string {
  try {
    const u = new URL(url)
    return u.origin + u.pathname
  } catch {
    return url
  }
}

/** 图片二进制缓存 key（Buffer），与 ImageResolver 的 Image 对象缓存键分离；i.seadn.io/opensea 用 origin+pathname，其余用完整 URL */
function getImageCacheKey(decodedUrl: string, urlObj: URL | null): string {
  if (urlObj && (urlObj.hostname.includes('seadn.io') || urlObj.hostname.includes('opensea'))) {
    const normalized = urlObj.origin + urlObj.pathname
    return CacheKeys.imageContent({ originalUrl: normalized })
  }
  return CacheKeys.imageContent({ originalUrl: decodedUrl })
}

// 图片二进制缓存 TTL：与 graphQLcache setCached 约定一致（单位：毫秒），和 schema/CacheTTL/ImageResolver 一致
const IMAGE_CACHE_TTL = CACHE_TTL.IMAGE

// TokenList 缓存（用于从外部 URL 查找 token 信息），TTL 统一走 CacheTTL.TOKENLIST
let tokenListCache: TokenListDataSource | null = null
let tokenListCacheTimestamp = 0

/**
 * 从 tokenlist.json 中查找匹配外部 URL 的 token
 * 返回 { chainId, address } 如果找到匹配的 token
 */
function findTokenByLogoURI(externalUrl: string): { chainId: number; address: string } | null {
  try {
    // 加载并缓存 tokenlist.json
    const now = getCurrentTimestamp()
    if (!tokenListCache || now - tokenListCacheTimestamp > CACHE_TTL.TOKENLIST) {
      if (fs.existsSync(TOKENLIST_PATH)) {
        const tokenListData = fs.readFileSync(TOKENLIST_PATH, 'utf-8')
        const parsed = parseSafe(tokenListData)
        tokenListCache = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as unknown as TokenListDataSource) : null
        tokenListCacheTimestamp = now
      }
    }

    if (!tokenListCache || !tokenListCache.tokens) {
      return null
    }

    // 规范化外部 URL（移除查询参数和片段）
    const normalizedUrl = externalUrl.split('?')[0].split('#')[0]

    // 在 tokenlist 中查找匹配的 token
    for (const token of tokenListCache.tokens) {
      if (token.logoURI) {
        const normalizedLogoURI = token.logoURI.split('?')[0].split('#')[0]
        // 精确匹配或部分匹配（考虑 URL 规范化）
        if (
          normalizedLogoURI === normalizedUrl ||
          normalizedLogoURI.includes(normalizedUrl) ||
          normalizedUrl.includes(normalizedLogoURI)
        ) {
          if (token.chainId && token.address) {
            return {
              chainId: token.chainId,
              address: token.address.toLowerCase(),
            }
          }
        }
      }
    }
  } catch (error) {
    if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
      console.warn('[image-proxy] Failed to find token by logoURI', {
        url: externalUrl,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  return null
}

/**
 * 将数字 chainId 转换为 Chain 枚举
 * 使用 CHAIN_TO_CHAIN_ID 的反向查找
 */
function getChainFromChainId(chainId: number): Chain | null {
  // 查找 CHAIN_TO_CHAIN_ID 中 chainId 值等于给定 chainId 的 Chain
  const chainEntry = Object.entries(CHAIN_TO_CHAIN_ID).find(
    ([_, id]) => Number(id) === chainId
  ) as [Chain, ChainId] | undefined

  if (!chainEntry) {
    return null
  }

  const [chain] = chainEntry
  // 跳过 UnknownChain（除非 chainId 确实是 1）
  if (chain === ChainEnum.UnknownChain && chainId !== 1) {
    return null
  }

  return chain
}

/**
 * 尝试从外部 URL 查找本地 token 图片
 * 通过匹配 localTokens.json 和 tokenlist.json 中的 logoURI
 */
function tryFindLocalLogoFromExternalUrl(externalUrl: string): { chainId: number; address: string; localPath: string } | null {
  try {
    // 1. 首先尝试从 tokenlist.json 中查找
    const tokenInfo = findTokenByLogoURI(externalUrl)
    if (tokenInfo) {
      const { chainId, address } = tokenInfo
      // 将数字 chainId 转换为 Chain 枚举
      const chain = getChainFromChainId(chainId) || ChainEnum.Ethereum
      const localLogoPath = getLocalLogoPath(chain, address)
      if (localLogoPath && fs.existsSync(localLogoPath)) {
        if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
          console.log('[image-proxy] Found local logo from external URL mapping', {
            externalUrl,
            chainId,
            chain,
            address,
            localPath: localLogoPath,
          })
        }
        return { chainId, address, localPath: localLogoPath }
      }
    }
  } catch (error) {
    if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
      console.warn('[image-proxy] Failed to find local logo from external URL', {
        url: externalUrl,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  return null
}



// 注意：已移除域名白名单检查，不再需要初始化允许的域名列表
// const ALLOWED_DOMAINS = getAllowedImageDomainsFromCSP()

/** chainId -> Uniswap assets 网络名称（用于 fallback logo URL） */
const CHAIN_ID_TO_ASSET_NETWORK: Record<number, string> = {
  1: 'ethereum', 137: 'polygon', 42161: 'arbitrum', 10: 'optimism', 8453: 'base',
  56: 'smartchain', 43114: 'avalanchec', 42220: 'celo', 81457: 'blast',
  7777777: 'zora', 324: 'zksync', 130: 'unichain', 480: 'worldcoin', 1868: 'soneium',
  5: 'ethereum', 11155111: 'ethereum', 421614: 'arbitrum', 84532: 'base',
  196: 'ethereum', 1301: 'ethereum',
}

/**
 * GET /api/token-logo?chainId=1&address=0x...
 * 优先级：1) 本地 token-logos 2) logo_uris/coingecko_uris 3) Uniswap assets
 */
router.get('/token-logo', async (req: Request, res: Response) => {
  try {
    const chainIdRaw = req.query.chainId as string
    const address = req.query.address as string
    if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address)) {
      return res.status(400).json({ error: 'Missing or invalid address parameter (expected 0x + 40 hex chars)' })
    }
    const chainId = chainIdRaw ? parseInt(chainIdRaw, 10) : 1
    if (isNaN(chainId) || chainId <= 0) {
      return res.status(400).json({ error: 'Invalid chainId parameter' })
    }

    const addr = address.toLowerCase()
    const baseUrl = `${req.protocol}://${req.get('host') || 'localhost'}`

    // 1) 优先使用已下载的本地文件（含 URL 结构目录 + token-logos 兼容）
    const chain = mapTradingApiChainIdToGraphqlChain(chainId)
    if (chain) {
      const localPath = getLocalLogoPath(chain, addr)
      if (localPath && fs.existsSync(localPath)) {
        const relativePath = path.relative(WEB_DATA_DIR, localPath).replace(/\\/g, '/')
        const localUrl = `${baseUrl}/web/${relativePath}`
        return res.redirect(302, `${baseUrl}/api/image-proxy?url=${encodeURIComponent(localUrl)}`)
      }
    }

    // 2) 从 logo_uris / coingecko_uris 查 URL
    const { resolveLogoUrlFromJson } = await import('../utils/tokenLogoResolver.js')
    let logoUrl = resolveLogoUrlFromJson(chainId, address)

    // 3) 回退到 Uniswap assets
    if (!logoUrl) {
      const network = CHAIN_ID_TO_ASSET_NETWORK[chainId] ?? 'ethereum'
      logoUrl = `https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/${network}/assets/${addr}/logo.png`
    }

    const proxyUrl = `${baseUrl}/api/image-proxy?url=${encodeURIComponent(logoUrl)}`
    return res.redirect(302, proxyUrl)
  } catch (err) {
    logger.warn('imageProxy', 'token-logo', 'Token logo lookup failed', {
      error: err instanceof Error ? err.message : String(err),
    })
    return res.status(500).json({ error: 'Token logo resolution failed' })
  }
})

/**
 * 通用图片代理端点
 * 解决 CORS 问题：通过后端代理图片请求
 *
 * 使用方式：
 * GET /api/image-proxy?url=<encoded-image-url>
 *
 * 示例：
 * GET /api/image-proxy?url=https%3A%2F%2Fassets.coingecko.com%2Fcoins%2Fimages%2F279%2Flarge%2Fethereum.png
 */
router.get('/image-proxy', async (req: Request, res: Response) => {
  // 将变量定义在 try-catch 外部，以便在 catch 块中也能访问
  const imageUrl = req.query.url as string
  const isPlaceholder = req.query.placeholder === 'true'
  const placeholderChainId = req.query.chainId as string | undefined
  const placeholderAddress = req.query.address as string | undefined
  const placeholderChain = req.query.chain as string | undefined

  let decodedUrl: string | null = null
  let urlObj: URL | null = null
  let chainId: number | null = null
  let tokenAddress: string | null = null

  try {
    // ✅ 处理占位符请求：不使用 empty-token，直接使用 generatePlaceholderImage（{}）
    if (isPlaceholder) {
      const placeholderImage = generatePlaceholderImage(placeholderChainId, placeholderAddress, placeholderChain)
      res.setHeader('Content-Type', 'image/svg+xml')
      res.setHeader('Cache-Control', 'public, max-age=300')
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('X-Placeholder', 'true')
      if (placeholderChainId) res.setHeader('X-Placeholder-ChainId', placeholderChainId)
      if (placeholderChain) res.setHeader('X-Placeholder-Chain', placeholderChain)
      if (placeholderAddress) res.setHeader('X-Placeholder-Address', placeholderAddress)
      res.setHeader('Content-Length', placeholderImage.length.toString())
      return res.status(200).end(placeholderImage)
    }

    // 调试日志（仅在 VERBOSE_LOGS 模式下输出）
    if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
      console.log('[image-proxy] Request received', {
        url: imageUrl,
        query: req.query,
        headers: req.headers,
      })
    }

    if (!imageUrl) {
      logger.warn('imageProxy', 'imageProxy', 'Missing url parameter', { query: req.query })
      return res.status(400).json({ error: 'Missing url parameter' })
    }

    // 验证 URL 格式
    try {
      decodedUrl = decodeURIComponent(imageUrl)
      if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
        console.log('[image-proxy] Decoded URL', { original: imageUrl, decoded: decodedUrl })
      }
    } catch (error) {
      logger.warn('imageProxy', 'imageProxy', 'Invalid URL encoding', {
        url: imageUrl,
        error: error instanceof Error ? error.message : String(error),
      })
      return res.status(400).json({ error: 'Invalid URL encoding' })
    }

    // 处理 IPFS URL：转换为 HTTP URL
    if (decodedUrl.startsWith('ipfs://')) {
      const { ipfsToHttpUrl } = await import('../utils/getTokenProject.js')
      const httpUrl = ipfsToHttpUrl(decodedUrl)
      if (httpUrl) {
        decodedUrl = httpUrl
        if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
          console.log('[image-proxy] Converted IPFS URL to HTTP URL', { original: imageUrl, converted: decodedUrl })
        }
      } else {
        logger.warn('imageProxy', 'imageProxy', 'Failed to convert IPFS URL', { decodedUrl })
        return res.status(400).json({ error: 'Invalid IPFS URL format' })
      }
    }

    // ✅ 优先级 0a: 本地 /web/ 路径（localhost 请求本地文件，如 /web/raw.githubusercontent.com/...）
    urlObj = new URL(decodedUrl)
    if ((urlObj.hostname === 'localhost' || urlObj.hostname === '127.0.0.1') && urlObj.pathname.startsWith('/web/')) {
      const relativePath = urlObj.pathname.slice('/web/'.length).replace(/^\//, '')
      const localPath = path.join(WEB_DATA_DIR, relativePath)
      if (fs.existsSync(localPath) && fs.statSync(localPath).size > 0) {
        const imageBuffer = fs.readFileSync(localPath)
        const ext = path.extname(localPath).toLowerCase()
        const contentType = ext === '.svg' ? 'image/svg+xml' : ext === '.webp' ? 'image/webp' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png'
        res.setHeader('Content-Type', contentType)
        res.setHeader('Cache-Control', 'public, max-age=86400')
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('X-Cache', 'LOCAL-WEB-PATH')
        res.setHeader('Content-Length', imageBuffer.length.toString())
        return res.end(imageBuffer)
      }
    }

    // ✅ 优先级 0b: 通过 URL 结构目录直接查找本地文件（raw.githubusercontent.com/... 等）
    if (decodedUrl.startsWith('http://') || decodedUrl.startsWith('https://')) {
      const urlBasedPath = urlToLocalPath(decodedUrl, WEB_DATA_DIR)
      if (urlBasedPath) {
        const exts = ['png', 'svg', 'webp', 'jpg', 'jpeg']
        const baseWithoutExt = urlBasedPath.replace(/\.(png|svg|webp|jpg|jpeg)$/i, '')
        for (const ext of exts) {
          const p = `${baseWithoutExt}.${ext}`
          if (fs.existsSync(p) && fs.statSync(p).size > 0) {
            const imageBuffer = fs.readFileSync(p)
            const contentType = ext === 'svg' ? 'image/svg+xml' : ext === 'webp' ? 'image/webp' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'image/png'
            res.setHeader('Content-Type', contentType)
            res.setHeader('Cache-Control', 'public, max-age=86400')
            res.setHeader('Access-Control-Allow-Origin', '*')
            res.setHeader('X-Cache', 'LOCAL-URL-PATH')
            res.setHeader('Content-Length', imageBuffer.length.toString())
            return res.end(imageBuffer)
          }
        }
      }
    }

    // 性能优化：优先检查本地资源
    // 1. 尝试从 URL 中提取 chainId 和 address（如果 URL 包含这些信息）
    // 2. 检查本地 token-logos 目录
    // 3. 从 localTokens.json 或 tokenlist.json 获取 logoURI
    // 4. 最后才请求外部 URL

    // ✅ 优先级 1: 尝试从 URL 中提取 token 信息（支持多种格式）
    // Priority 1: Try to extract token information from URL (supports multiple formats)
    // 注意：chainId, tokenAddress, chain 已在函数顶部定义
    // Note: chainId, tokenAddress, chain are already defined at the top of the function

    // 检查是否是本地路径格式：/web/token-logos/{chainId}_{address}.png
    const localPathMatch = decodedUrl.match(/\/web\/token-logos\/(\d+)_(0x[a-fA-F0-9]+)\.(png|svg)/i)
    if (localPathMatch) {
      const extractedChainId = parseInt(localPathMatch[1], 10)
      tokenAddress = localPathMatch[2].toLowerCase()

      // ✅ 特殊处理：数据源中使用了 5001 作为 token ID 前缀，但实际 chainId 是 480 (WORLDCHAIN)
      // Special handling: Data source uses 5001 as token ID prefix, but actual chainId is 480 (WORLDCHAIN)
      if (extractedChainId === 5001) {
        chainId = ChainId._480 // Map 5001 to WORLDCHAIN (480)
      } else {
        chainId = extractedChainId
      }
    } else {
      // 尝试从外部 URL 中提取信息（例如 GitHub Uniswap assets）
      const githubMatch = decodedUrl.match(/blockchains\/([^/]+)\/assets\/(0x[a-fA-F0-9]+)/i)
      if (githubMatch) {
        tokenAddress = githubMatch[2].toLowerCase()
        const chainName = githubMatch[1].toLowerCase()
        // ✅ 使用统一的链名称到 ChainId 映射（从 tradingApi.ts 导入）
        // Use unified chain name to ChainId mapping (imported from tradingApi.ts)
        const chainIdFromName = getChainIdFromChainName(chainName)
        chainId = chainIdFromName !== undefined ? (chainIdFromName as number) : null
      }
    }

    // ✅ 优先级 2: 如果提取到了 chainId 和 address，优先检查本地文件（包括原生代币地址变体）
    // Priority 2: If chainId and address are extracted, prioritize checking local files (including native token address variants)
    if (chainId && tokenAddress) {
      // ✅ 特殊处理：chainId 143 (Wormhole 虚拟链) 需要直接使用 143 作为路径，而不是转换为 Chain.UnknownChain
      // Special handling: chainId 143 (Wormhole virtual chain) needs to use 143 directly as path, not convert to Chain.UnknownChain
      const isWormholeChain = chainId === 143 || chainId === ChainId._143

      // ✅ 使用 AddressValidator.validateChainFromChainIdSafe 验证 chainId 并获取链枚举值
      // Use AddressValidator.validateChainFromChainIdSafe to validate chainId and get chain enum value
      const chainFromId = AddressValidator.validateChainFromChainIdSafe(chainId, 'chainId')

      // ✅ 先解析为 Currency，再按 isNativeCurrency 精准分支（与 quote、convert、getLogoUrlForToken 一致）
      let addressesToCheck: string[] = [tokenAddress]
      const currency = chainFromId ? currencyFromChainIdAndAddress(chainId, tokenAddress) : null
      if (chainFromId && !isWormholeChain && currency !== null && isNativeCurrency(currency)) {
        // 对于原生代币，尝试所有地址变体（Wormhole 链不需要，因为它们是桥接代币）
        const nativeVariants = AddressValidator.getNativeVariants(chainFromId)
        addressesToCheck = [...nativeVariants.map(v => v.toLowerCase()), tokenAddress]
      }

      // ✅ 检查本地文件（按优先级：PNG > SVG，原始地址 > 地址变体）
      // Check local files (priority: PNG > SVG, original address > address variants)
      // ✅ 对于 chainId 143，直接使用 143 作为路径前缀，不进行链转换
      // For chainId 143, directly use 143 as path prefix, no chain conversion
      for (const addressToCheck of addressesToCheck) {
        const logoFileNamePng = `${chainId}_${addressToCheck}.png`
        const logoFileNameSvg = `${chainId}_${addressToCheck}.svg`
        const logoFilePathPng = path.join(TOKEN_LOGOS_DIR, logoFileNamePng)
        const logoFilePathSvg = path.join(TOKEN_LOGOS_DIR, logoFileNameSvg)

        // 优先使用 PNG，如果没有则使用 SVG
        if (fs.existsSync(logoFilePathPng)) {
          if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
            console.log('[image-proxy] Using local PNG file', {
              path: logoFilePathPng,
              chainId,
              address: addressToCheck,
              isNativeVariant: addressToCheck !== tokenAddress,
              isWormholeChain,
            })
          }
          const imageBuffer = fs.readFileSync(logoFilePathPng)
          res.setHeader('Content-Type', 'image/png')
          res.setHeader('Cache-Control', 'public, max-age=86400') // 24小时
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('X-Cache', 'LOCAL-FILE')
          if (isWormholeChain) {
            res.setHeader('X-Wormhole-Chain', 'true')
          }
          if (addressToCheck !== tokenAddress) {
            res.setHeader('X-Address-Variant', addressToCheck)
          }
          res.setHeader('Content-Length', imageBuffer.length.toString())
          return res.end(imageBuffer)
        } else if (fs.existsSync(logoFilePathSvg)) {
          if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
            console.log('[image-proxy] Using local SVG file', {
              path: logoFilePathSvg,
              chainId,
              address: addressToCheck,
              isNativeVariant: addressToCheck !== tokenAddress,
              isWormholeChain,
            })
          }
          const imageBuffer = fs.readFileSync(logoFilePathSvg)
          res.setHeader('Content-Type', 'image/svg+xml')
          res.setHeader('Cache-Control', 'public, max-age=86400') // 24小时
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('X-Cache', 'LOCAL-FILE')
          if (isWormholeChain) {
            res.setHeader('X-Wormhole-Chain', 'true')
          }
          if (addressToCheck !== tokenAddress) {
            res.setHeader('X-Address-Variant', addressToCheck)
          }
          res.setHeader('Content-Length', imageBuffer.length.toString())
          return res.end(imageBuffer)
        }
      }

      // ✅ 对于 Wormhole 链 (143)，如果本地文件不存在，尝试从 bridgeInfo 获取实际链和地址，然后查找以太坊主网的图片
      // For Wormhole chain (143), if local file doesn't exist, try to get actual chain and address from bridgeInfo, then look up Ethereum mainnet image
      if (isWormholeChain) {
        try {
          const { getLocalTokens } = await import('../graphql/services/localDataService.js')
          const tokens = getLocalTokens()
          const lowerAddress = tokenAddress.toLowerCase()

          const token = tokens.find((t) => {
            const tokenChainId = typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId || 0), 10)
            const tAddress = t.address?.toLowerCase()
            return tokenChainId === 143 && tAddress === lowerAddress
          })

          if (token?.extensions) {
            const bridgeInfo = (token.extensions as Record<string, unknown>)?.['bridgeInfo'] as Record<string, { tokenAddress: string }> | undefined
            if (bridgeInfo && typeof bridgeInfo === 'object') {
              const bridgedChainId = Object.keys(bridgeInfo)[0]
              if (bridgedChainId) {
                const bridgedTokenInfo = bridgeInfo[bridgedChainId]
                if (bridgedTokenInfo?.tokenAddress) {
                  const actualChainId = parseInt(bridgedChainId, 10)
                  const actualAddress = bridgedTokenInfo.tokenAddress.toLowerCase()

                  // ✅ 尝试查找实际链（通常是以太坊主网，chainId 1）上的图片
                  // Try to find image on actual chain (usually Ethereum mainnet, chainId 1)
                  const actualLogoFileNamePng = `${actualChainId}_${actualAddress}.png`
                  const actualLogoFileNameSvg = `${actualChainId}_${actualAddress}.svg`
                  const actualLogoFilePathPng = path.join(TOKEN_LOGOS_DIR, actualLogoFileNamePng)
                  const actualLogoFilePathSvg = path.join(TOKEN_LOGOS_DIR, actualLogoFileNameSvg)

                  if (fs.existsSync(actualLogoFilePathPng)) {
                    if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
                      console.log('[image-proxy] Using bridged token image from actual chain', {
                        path: actualLogoFilePathPng,
                        wormholeChainId: 143,
                        actualChainId,
                        actualAddress,
                        wormholeAddress: tokenAddress,
                      })
                    }
                    const imageBuffer = fs.readFileSync(actualLogoFilePathPng)
                    res.setHeader('Content-Type', 'image/png')
                    res.setHeader('Cache-Control', 'public, max-age=86400')
                    res.setHeader('Access-Control-Allow-Origin', '*')
                    res.setHeader('X-Cache', 'LOCAL-FILE-BRIDGED')
                    res.setHeader('X-Wormhole-Chain', 'true')
                    res.setHeader('X-Bridged-From-ChainId', actualChainId.toString())
                    res.setHeader('Content-Length', imageBuffer.length.toString())
                    return res.end(imageBuffer)
                  } else if (fs.existsSync(actualLogoFilePathSvg)) {
                    if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
                      console.log('[image-proxy] Using bridged token image from actual chain', {
                        path: actualLogoFilePathSvg,
                        wormholeChainId: 143,
                        actualChainId,
                        actualAddress,
                        wormholeAddress: tokenAddress,
                      })
                    }
                    const imageBuffer = fs.readFileSync(actualLogoFilePathSvg)
                    res.setHeader('Content-Type', 'image/svg+xml')
                    res.setHeader('Cache-Control', 'public, max-age=86400')
                    res.setHeader('Access-Control-Allow-Origin', '*')
                    res.setHeader('X-Cache', 'LOCAL-FILE-BRIDGED')
                    res.setHeader('X-Wormhole-Chain', 'true')
                    res.setHeader('X-Bridged-From-ChainId', actualChainId.toString())
                    res.setHeader('Content-Length', imageBuffer.length.toString())
                    return res.end(imageBuffer)
                  }
                }
              }
            }
          }
        } catch (error) {
          if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
            console.warn('[image-proxy] Failed to get bridged token image for Wormhole chain', {
              chainId: 143,
              address: tokenAddress,
              error: error instanceof Error ? error.message : String(error),
            })
          }
        }
      }

      // ✅ 如果本地文件不存在，尝试使用 getLocalLogoPath（支持原生代币地址变体）
      // If local file doesn't exist, try using getLocalLogoPath (supports native token address variants)
      // ✅ 注意：对于 Wormhole 链，getLocalLogoPath 可能会返回以太坊主网的路径（因为 Chain.UnknownChain 映射到 chainId 1）
      // Note: For Wormhole chain, getLocalLogoPath may return Ethereum mainnet path (because Chain.UnknownChain maps to chainId 1)
      if (chainFromId && !isWormholeChain) {
        const localLogoPath = getLocalLogoPath(chainFromId, tokenAddress)
        if (localLogoPath && fs.existsSync(localLogoPath)) {
          if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
            console.log('[image-proxy] Using local logo file from getLocalLogoPath', {
              path: localLogoPath,
              chain: chainFromId,
              address: tokenAddress,
            })
          }
          const imageBuffer = fs.readFileSync(localLogoPath)
          const contentType = localLogoPath.endsWith('.svg') ? 'image/svg+xml' : 'image/png'
          res.setHeader('Content-Type', contentType)
          res.setHeader('Cache-Control', 'public, max-age=86400')
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('X-Cache', 'LOCAL-FILE-VIA-SERVICE')
          res.setHeader('Content-Length', imageBuffer.length.toString())
          return res.end(imageBuffer)
        }
      }
    }

    // 如果本地文件不存在，尝试从外部 URL 查找本地图片
    // 优先检查：如果 URL 是外部 URL（如 CoinGecko），尝试从 tokenlist.json 或 localTokens.json 中查找匹配的 token
    if (!chainId || !tokenAddress) {
      // 检查是否是外部 URL（不是本地路径）
      if (decodedUrl.startsWith('http://') || decodedUrl.startsWith('https://')) {
        const localLogoInfo = tryFindLocalLogoFromExternalUrl(decodedUrl)
        if (localLogoInfo) {
          chainId = localLogoInfo.chainId
          tokenAddress = localLogoInfo.address
          if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
            console.log('[image-proxy] Found local logo from external URL mapping', {
              externalUrl: decodedUrl,
              chainId,
              address: tokenAddress,
              localPath: localLogoInfo.localPath,
            })
          }
          // 返回本地图片
          const imageBuffer = fs.readFileSync(localLogoInfo.localPath)
          const contentType = localLogoInfo.localPath.endsWith('.svg') ? 'image/svg+xml' : 'image/png'
          res.setHeader('Content-Type', contentType)
          res.setHeader('Cache-Control', 'public, max-age=86400')
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('X-Cache', 'LOCAL-FILE-FROM-URL-MAPPING')
          res.setHeader('X-Original-URL', decodedUrl)
          res.setHeader('Content-Length', imageBuffer.length.toString())
          return res.end(imageBuffer)
        }
      }
    }

    // 如果本地文件不存在，尝试从 localTokens.json 或 tokenlist.json 获取 logoURI
    // 尝试从 URL 中提取 chainId 和 address（支持多种 URL 格式）
    if (!chainId || !tokenAddress) {
      // 尝试从 GitHub Uniswap assets URL 中提取
      const githubMatch = decodedUrl.match(/blockchains\/([^/]+)\/assets\/(0x[a-fA-F0-9]+)/i)
      if (githubMatch) {
        tokenAddress = githubMatch[2].toLowerCase()
        const chainName = githubMatch[1].toLowerCase()
        // ✅ 使用统一的链名称到 ChainId 映射（从 tradingApi.ts 导入）
        // Use unified chain name to ChainId mapping (imported from tradingApi.ts)
        const chainIdFromName = getChainIdFromChainName(chainName)
        chainId = chainIdFromName !== undefined ? (chainIdFromName as number) : null
      }

      // ✅ 优先级 3: 如果从 URL 中提取到了信息，尝试从本地数据源获取（支持原生代币地址变体）
      // Priority 3: If information is extracted from URL, try to get from local data source (supports native token address variants)
      if (chainId && tokenAddress) {
        // ✅ 使用 AddressValidator.validateChainFromChainId 验证 chainId 并获取链枚举值
        // Use AddressValidator.validateChainFromChainId to validate chainId and get chain enum value
        const chainFromId = AddressValidator.validateChainFromChainIdSafe(chainId, 'chainId')

        if (chainFromId) {
          try {
            // 透传实际请求参数：只按 tokenAddress 查，不尝试地址变体
            const addressesToTry = [tokenAddress]

            // ✅ 首先尝试使用 getLocalLogoPath 直接从本地文件系统查找（支持原生代币地址变体）
            // First try using getLocalLogoPath to directly find from local file system (supports native token address variants)
            for (const addressToTry of addressesToTry) {
              const localLogoPath = getLocalLogoPath(chainFromId, addressToTry)
              if (localLogoPath && fs.existsSync(localLogoPath)) {
                if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
                  console.log('[image-proxy] Using local logo file from token-logos directory', {
                    path: localLogoPath,
                    chain: chainFromId,
                    address: addressToTry,
                    isNativeVariant: addressToTry !== tokenAddress,
                  })
                }
                const imageBuffer = fs.readFileSync(localLogoPath)
                const contentType = localLogoPath.endsWith('.svg') ? 'image/svg+xml' : 'image/png'
                res.setHeader('Content-Type', contentType)
                res.setHeader('Cache-Control', 'public, max-age=86400')
                res.setHeader('Access-Control-Allow-Origin', '*')
                res.setHeader('X-Cache', 'LOCAL-FILE-VIA-SERVICE')
                if (addressToTry !== tokenAddress) {
                  res.setHeader('X-Address-Variant', addressToTry)
                }
                res.setHeader('Content-Length', imageBuffer.length.toString())
                return res.end(imageBuffer)
              }
            }

            // ✅ 如果本地文件不存在，尝试从 localTokens.json 获取 logoURI（支持原生代币地址变体）
            // If local file doesn't exist, try to get logoURI from localTokens.json (supports native token address variants)
            for (const addressToTry of addressesToTry) {
              const localToken = AddressValidator.isChainOnlyForLookup(addressToTry) ? getLocalToken(chainFromId) : getLocalToken(chainFromId, addressToTry)
              if (localToken) {
                // 优先使用 project.logoURI，然后是 token.logoURI
                let logoUri = localToken.project?.logoURI || localToken.logoURI

                if (logoUri) {
                  // 如果是本地路径，直接返回
                  if (logoUri.startsWith('/web/token-logos/')) {
                    const localLogoPath = path.join(WEB_DATA_DIR, logoUri.replace('/web/', ''))
                    if (fs.existsSync(localLogoPath)) {
                      if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
                        console.log('[image-proxy] Using logoURI from localTokens.json', {
                          logoUri,
                          path: localLogoPath,
                          address: addressToTry,
                          isNativeVariant: addressToTry !== tokenAddress,
                        })
                      }
                      const imageBuffer = fs.readFileSync(localLogoPath)
                      const contentType = localLogoPath.endsWith('.svg') ? 'image/svg+xml' : 'image/png'
                      res.setHeader('Content-Type', contentType)
                      res.setHeader('Cache-Control', 'public, max-age=86400')
                      res.setHeader('Access-Control-Allow-Origin', '*')
                      res.setHeader('X-Cache', 'LOCAL-DATA')
                      if (addressToTry !== tokenAddress) {
                        res.setHeader('X-Address-Variant', addressToTry)
                      }
                      res.setHeader('Content-Length', imageBuffer.length.toString())
                      return res.end(imageBuffer)
                    }
                  } else if (logoUri.startsWith('http://') || logoUri.startsWith('https://')) {
                    // 如果是外部 URL，更新 decodedUrl 并继续处理（会使用缓存或请求）
                    decodedUrl = logoUri
                    if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
                      console.log('[image-proxy] Found logoURI in localTokens.json, using external URL', {
                        logoUri,
                        address: addressToTry,
                        isNativeVariant: addressToTry !== tokenAddress,
                      })
                    }
                    // 找到第一个有效的 logoURI 就使用它
                    break
                  }
                }
              }
            }
          } catch (error) {
            // 如果从本地数据源获取失败，继续使用原始 URL（不返回错误，允许继续处理）
            // If getting from local data source fails, continue using original URL (don't return error, allow processing to continue)
            if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
              console.warn('[image-proxy] Failed to get logoURI from local data', {
                chainId,
                tokenAddress,
                chain: chainFromId,
                error: error instanceof Error ? error.message : String(error),
              })
            }
          }
        }
      }
    }

    // 验证 URL 是否为有效的 HTTP/HTTPS URL
    if (!decodedUrl || (!decodedUrl.startsWith('http://') && !decodedUrl.startsWith('https://'))) {
      logger.warn('imageProxy', 'imageProxy', 'Invalid URL scheme', { decodedUrl })
      return res.status(400).json({ error: 'Invalid URL scheme. Only http://, https://, and ipfs:// are allowed' })
    }

    // 解析 URL 对象（用于后续处理）
    if (!urlObj) {
      urlObj = new URL(decodedUrl)
    }

    // 统一缓存 key（i.seadn.io/opensea 用 origin+pathname，其余用完整 URL），所有读写共用
    const cacheKey = getImageCacheKey(decodedUrl, urlObj)

    // ✅ 优先级 1: 先查缓存，命中则直接返回（提高命中率）
    const cachedImage = getCached<Buffer>(cacheKey)
    if (cachedImage) {
      if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
        console.log('[image-proxy] Cache HIT', { url: decodedUrl, size: cachedImage.length })
      }
      const contentType = cachedImage[0] === 0x89 && cachedImage[1] === 0x50 ? 'image/png' :
                          cachedImage[0] === 0xFF && cachedImage[1] === 0xD8 ? 'image/jpeg' :
                          'image/png'
      res.setHeader('Content-Type', contentType)
      res.setHeader('Cache-Control', 'public, max-age=86400') // 24小时
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Content-Length', cachedImage.length.toString())
      res.setHeader('X-Cache', 'HIT')
      return res.end(cachedImage)
    }

    // ✅ 优先级 2: 尝试从本地文件系统获取图片（通过外部 URL 查找对应的本地 token logo）
    const localLogoInfo = tryFindLocalLogoFromExternalUrl(decodedUrl)
    if (localLogoInfo && fs.existsSync(localLogoInfo.localPath)) {
      try {
        const localImageBuffer = fs.readFileSync(localLogoInfo.localPath)
        if (localImageBuffer && localImageBuffer.length > 0) {
          // 确定内容类型
          const isPng = localLogoInfo.localPath.endsWith('.png')
          const isSvg = localLogoInfo.localPath.endsWith('.svg')
          const contentType = isSvg ? 'image/svg+xml' :
                              isPng ? 'image/png' :
                              (localImageBuffer[0] === 0x89 && localImageBuffer[1] === 0x50 ? 'image/png' :
                               localImageBuffer[0] === 0xFF && localImageBuffer[1] === 0xD8 ? 'image/jpeg' :
                               'image/png')

          // 写入缓存，使用统一 cacheKey，下次同图直接 Cache HIT
          setCached(cacheKey, localImageBuffer, IMAGE_CACHE_TTL)

          if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
            console.log('[image-proxy] Local file HIT', {
              url: decodedUrl,
              localPath: localLogoInfo.localPath,
              size: localImageBuffer.length,
              contentType,
            })
          }

          res.setHeader('Content-Type', contentType)
          res.setHeader('Cache-Control', 'public, max-age=86400') // 24小时
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('Content-Length', localImageBuffer.length.toString())
          res.setHeader('X-Cache', 'LOCAL')
          res.setHeader('X-Local-Path', localLogoInfo.localPath)
          return res.end(localImageBuffer)
        }
      } catch (localError) {
        if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
          console.warn('[image-proxy] Failed to read local file', {
            localPath: localLogoInfo.localPath,
            error: localError instanceof Error ? localError.message : String(localError),
          })
        }
        // 继续执行，尝试从缓存或外部 URL 获取
      }
    }

    // ✅ 当 URL 为 localhost 且路径为 /web/token-logos/... 时，直接读本地目录，避免向 localhost 发 HTTP 请求导致失败
    if (urlObj && (urlObj.hostname === 'localhost' || urlObj.hostname === '127.0.0.1') && decodedUrl.includes('/web/token-logos/')) {
      const basename = path.basename(urlObj.pathname)
      if (basename && /^\d+_0x[a-fA-F0-9]+\.(png|svg)$/i.test(basename)) {
        const localPath = path.join(TOKEN_LOGOS_DIR, basename)
        if (fs.existsSync(localPath)) {
          const localImageBuffer = fs.readFileSync(localPath)
          setCached(cacheKey, localImageBuffer, IMAGE_CACHE_TTL)
          const contentType = localPath.endsWith('.svg') ? 'image/svg+xml' : 'image/png'
          res.setHeader('Content-Type', contentType)
          res.setHeader('Cache-Control', 'public, max-age=86400')
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('Content-Length', localImageBuffer.length.toString())
          res.setHeader('X-Cache', 'LOCAL-TOKEN-LOGOS')
          return res.end(localImageBuffer)
        }
      }
    }

    // ✅ 优先级 3: 从外部 URL 获取图片
    if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
      console.log('[image-proxy] Cache MISS, fetching image from', decodedUrl)
    }

    // 根据域名选择不同的请求头策略和超时时间
    const isCoinGecko = urlObj!.hostname.includes('coingecko.com')
    const isOpenSea = urlObj!.hostname.includes('seadn.io') || urlObj!.hostname.includes('opensea')

    // ✅ 在 DNS 解析之前，再次尝试从本地文件系统查找（避免不必要的 DNS 解析）
    // 如果 chainId 和 tokenAddress 已经提取，但之前的检查没有找到文件，可能是文件名格式问题
    // 再次检查本地文件，确保不会因为格式问题而错过本地文件
    if (chainId && tokenAddress && !localLogoInfo) {
      const chainFromId = AddressValidator.validateChainFromChainIdSafe(chainId, 'chainId')
      if (chainFromId) {
        const localLogoPath = getLocalLogoPath(chainFromId, tokenAddress)
        if (localLogoPath && fs.existsSync(localLogoPath)) {
          if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
            console.log('[image-proxy] Found local file before DNS resolution', {
              url: decodedUrl,
              localPath: localLogoPath,
              chainId,
              address: tokenAddress,
            })
          }
          const localImageBuffer = fs.readFileSync(localLogoPath)
          setCached(cacheKey, localImageBuffer, IMAGE_CACHE_TTL)
          const contentType = localLogoPath.endsWith('.svg') ? 'image/svg+xml' : 'image/png'
          res.setHeader('Content-Type', contentType)
          res.setHeader('Cache-Control', 'public, max-age=86400')
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('Content-Length', localImageBuffer.length.toString())
          res.setHeader('X-Cache', 'LOCAL-FILE-BEFORE-DNS')
          res.setHeader('X-Local-Path', localLogoPath)
          return res.end(localImageBuffer)
        }
      }
    }

    // ✅ i.seadn.io Landing 页 NFT 图：若已用 npm run download:landing-seadn 下载到 landing-assets，优先从本地返回（避免 DNS 解析）
    if (urlObj!.hostname.includes('seadn.io')) {
      const map = getLandingSeadnUrlMap()
      const key = landingSeadnUrlToMapKey(decodedUrl)
      const filename = map[key]
      if (filename) {
        const localPath = path.join(LANDING_ASSETS_DIR, filename)
        if (fs.existsSync(localPath)) {
          const localImageBuffer = fs.readFileSync(localPath)
          // 写入缓存，使用统一 cacheKey，下次同图（含不同 query）直接 Cache HIT
          setCached(cacheKey, localImageBuffer, IMAGE_CACHE_TTL)
          const ext = path.extname(filename).toLowerCase()
          const contentType = ext === '.svg' ? 'image/svg+xml' : ext === '.webp' ? 'image/webp' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png'
          res.setHeader('Content-Type', contentType)
          res.setHeader('Cache-Control', 'public, max-age=86400')
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('Content-Length', localImageBuffer.length.toString())
          res.setHeader('X-Cache', 'LOCAL-LANDING-SEADN')
          res.setHeader('X-Local-Path', localPath)
          return res.end(localImageBuffer)
        }
      }
    }

    // 不同 CDN 的超时时间设置
    // OpenSea CDN 可能较慢，使用更长的超时时间
    // CoinGecko 和其他 CDN 使用标准超时时间
    // 注意：从终端日志看到 OpenSea 连接超时，所以增加超时时间
    const timeout = isOpenSea ? 30000 : 15000 // OpenSea: 30秒，其他: 15秒

    // DNS 预解析：在发送请求前先解析域名，避免 getaddrinfo ENOTFOUND 错误
    // ⚠️ 注意：只有在确认本地文件不存在时才进行 DNS 解析
    // 对于 OpenSea CDN，使用更长的超时和更多重试
    const dnsRetries = isOpenSea ? 5 : 3
    let resolvedIp: string | null = null
    try {
      resolvedIp = await dnsUtils.resolveHostname(urlObj!.hostname, dnsRetries)
      if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
        console.log(`[image-proxy] DNS pre-resolution successful for ${urlObj!.hostname} -> ${resolvedIp}`)
      }
    } catch (dnsError) {
      // DNS 解析失败，直接返回占位符图片，避免继续尝试请求（会超时）
      // 这样可以更快地返回响应，避免 84 秒的超时等待
      const dnsErrorMessage = dnsError instanceof Error ? dnsError.message : String(dnsError)

      if (isOpenSea) {
        logger.warn('imageProxy', 'imageProxy', 'DNS pre-resolution failed for OpenSea CDN, returning placeholder', {
          hostname: urlObj!.hostname,
          error: dnsErrorMessage,
        })
      } else {
        logger.debug('imageProxy', 'imageProxy', 'DNS pre-resolution failed, returning placeholder', {
          hostname: urlObj!.hostname,
          error: dnsErrorMessage,
        })
      }

      // 返回透明占位符图片，避免前端显示破损图标
      const placeholderPng = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        'base64'
      )

      res.setHeader('Content-Type', 'image/png')
      res.setHeader('Cache-Control', 'public, max-age=300') // 短缓存，避免长期缓存错误
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('X-Image-Proxy-Error', 'DNS-Resolution-Failed')
      res.setHeader('X-Original-URL', decodedUrl)
      res.setHeader('X-DNS-Error', dnsErrorMessage)
      res.setHeader('Content-Length', placeholderPng.length.toString())
      return res.status(200).end(placeholderPng)
    }

    // 构建请求头
    const requestHeaders: Record<string, string> = {
      'Accept': 'image/png,image/jpeg,image/jpg,image/gif,image/webp,image/*,*/*;q=0.8',
    }

    // CoinGecko 需要更真实的浏览器请求头
    if (isCoinGecko) {
      requestHeaders['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      requestHeaders['Accept-Language'] = 'en-US,en;q=0.9'
      requestHeaders['Accept-Encoding'] = 'gzip, deflate, br'
      requestHeaders['Referer'] = 'https://www.coingecko.com/'
      requestHeaders['Origin'] = 'https://www.coingecko.com'
    } else {
      requestHeaders['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      requestHeaders['Referer'] = 'https://app.uniswap.org/'
    }

    // 配置 axios 请求
    const axiosConfig: AxiosRequestConfig = {
      responseType: 'arraybuffer',
      timeout,
      headers: requestHeaders,
      // 只接受 2xx 状态码，不接受 3xx（包括 304）
      // 如果源服务器返回 304，axios 会抛出错误，我们可以在 catch 中处理
      validateStatus: (status) => status >= 200 && status < 300,
    }

    // 如果配置了 HTTP 代理，使用代理 Agent
    // 这可以绕过 DNS 解析问题
    const proxyAgent = createProxyAgent(decodedUrl)
    if (proxyAgent) {
      axiosConfig.httpAgent = proxyAgent
      axiosConfig.httpsAgent = proxyAgent
      if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
        console.log(`[image-proxy] Using HTTP proxy for ${urlObj!.hostname}`, {
          proxy: decodedUrl.startsWith('https') ? HTTPS_PROXY : HTTP_PROXY,
        })
      }
    }

    const response = await axios.get(decodedUrl, axiosConfig)

    if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
      console.log('[image-proxy] Image fetched successfully', {
        status: response.status,
        contentType: response.headers['content-type'],
        size: response.data ? response.data.length : 0,
        hasData: !!response.data,
        dataType: response.data ? typeof response.data : 'undefined',
      })
    }

    // 确保响应数据存在
    if (!response.data || response.data.length === 0) {
      logger.warn('imageProxy', 'imageProxy', 'Empty response data', {
        url: decodedUrl,
        status: response.status,
        headers: response.headers,
      })
      return res.status(502).json({ error: 'Empty image data received from source' })
    }

    // 设置响应头（必须在发送数据之前设置）
    const contentType = response.headers['content-type'] || 'image/png'
    res.setHeader('Content-Type', contentType)
    // 使用更短的缓存时间，但禁用条件请求以避免 304 问题
    res.setHeader('Cache-Control', 'public, max-age=3600') // 缓存 1 小时，但不使用 must-revalidate
    res.setHeader('Access-Control-Allow-Origin', '*') // 允许跨域
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    res.setHeader('X-Content-Type-Options', 'nosniff') // 防止 MIME 类型嗅探

    // 重要：不设置 ETag 和 Last-Modified，避免 Express 自动返回 304
    // Express 的 res.send() 会自动检查条件请求头（If-None-Match, If-Modified-Since）
    // 如果设置了 ETag/Last-Modified 且客户端发送了匹配的条件请求头，Express 会自动返回 304
    // 但 304 响应没有 body，如果浏览器没有缓存就会导致图片无法显示
    // 因此我们禁用条件请求，确保总是返回完整的图片数据

    // 返回图片数据（使用 Buffer，确保二进制数据正确传输）
    const imageBuffer = Buffer.from(response.data)

    // 缓存图片数据
    setCached(cacheKey, imageBuffer, IMAGE_CACHE_TTL)

    // ✅ 自动保存外部 CDN 图片到本地（异步，不阻塞响应）
    // 如果能够确定 chainId 和 address，保存到本地 token-logos 目录
    // 优先保存 OpenSea CDN (i.seadn.io) 的图片，避免 DNS 解析问题
    if (chainId && tokenAddress && (isOpenSea || isCoinGecko)) {
      // 保存 tokenAddress 的引用，避免在异步回调中访问可能为 null 的变量
      const addressToSave = tokenAddress
      const chainIdToSave = chainId

      // 异步保存，不阻塞响应
      setImmediate(async () => {
        try {
          // 确定文件扩展名
          const contentType = response.headers['content-type'] || ''
          let extension = 'png'
          if (contentType.includes('svg')) {
            extension = 'svg'
          } else if (contentType.includes('webp')) {
            extension = 'webp'
          } else if (contentType.includes('jpeg') || contentType.includes('jpg')) {
            extension = 'jpg'
          }

          const localFileName = `${chainIdToSave}_${addressToSave.toLowerCase()}.${extension}`
          const localFilePath = path.join(TOKEN_LOGOS_DIR, localFileName)

          // 检查文件是否已存在
          if (!fs.existsSync(localFilePath)) {
            fs.writeFileSync(localFilePath, imageBuffer)
            logger.info('imageProxy: Auto-saved external image to local', {
              url: decodedUrl,
              localPath: localFilePath,
              chainId: chainIdToSave,
              address: addressToSave,
              size: imageBuffer.length,
              source: isOpenSea ? 'OpenSea CDN' : 'CoinGecko CDN',
            })
          }
        } catch (saveError) {
          // 保存失败不影响响应，只记录日志
          logger.debug('imageProxy: Failed to auto-save image to local (non-critical)', {
            error: saveError instanceof Error ? saveError.message : String(saveError),
            chainId: chainIdToSave,
            address: addressToSave,
          })
        }
      })
    }

    if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
      console.log('[image-proxy] Sending image response', {
        contentType,
        size: imageBuffer.length,
        firstBytes: imageBuffer.slice(0, 10).toString('hex'),
      })
    }

    // 使用 res.end() 而不是 res.send()，避免 Express 自动处理条件请求
    // 但需要手动设置 Content-Length
    res.setHeader('Content-Length', imageBuffer.length.toString())
    res.setHeader('X-Cache', 'MISS')
    res.end(imageBuffer)
    return
  } catch (error: any) {
    // 处理 304 Not Modified 或 403 Forbidden 响应
    // 如果源服务器返回 304，axios 会抛出错误（因为 validateStatus 不接受 304）
    // 如果返回 403，可能是请求头问题，需要重试
    if ((error.response?.status === 304 || error.response?.status === 403) && decodedUrl) {
      if (process.env.NODE_ENV === 'development') {
        console.warn(`[image-proxy] Received ${error.response.status} from source. Retrying with different headers...`)
      }
      try {
        const retryUrlObj = new URL(decodedUrl)
        const isCoinGeckoRetry = retryUrlObj.hostname.includes('coingecko.com')

        // 构建重试请求头（尝试不同的策略）
        const retryHeaders: Record<string, string> = {
          'Accept': 'image/png,image/jpeg,image/jpg,image/gif,image/webp,image/*,*/*;q=0.8',
        }

        if (isCoinGeckoRetry) {
          // 对于 CoinGecko，尝试更简单的请求头
          retryHeaders['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
          retryHeaders['Accept-Language'] = 'en-US,en;q=0.9'
          // 不设置 Referer 和 Origin，看看是否能绕过限制
        } else {
          retryHeaders['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
          retryHeaders['Referer'] = 'https://app.uniswap.org/'
        }

        // 重新请求，明确不发送条件请求头
        // 使用与主请求相同的超时时间
        const retryTimeout = retryUrlObj.hostname.includes('seadn.io') || retryUrlObj.hostname.includes('opensea') ? 20000 : 15000
        const retryResponse = await axios.get(decodedUrl, {
          responseType: 'arraybuffer',
          timeout: retryTimeout,
          headers: retryHeaders,
          validateStatus: (status) => status >= 200 && status < 300,
        })

        if (!retryResponse.data || retryResponse.data.length === 0) {
          logger.warn('imageProxy', 'imageProxy', 'Empty response data after retry', {
            url: decodedUrl,
            status: retryResponse.status,
          })
          return res.status(502).json({ error: 'Empty image data received from source' })
        }

        // 使用重试后的响应数据
        const imageBuffer = Buffer.from(retryResponse.data)
        const contentType = retryResponse.headers['content-type'] || 'image/png'

        res.setHeader('Content-Type', contentType)
        res.setHeader('Cache-Control', 'public, max-age=3600')
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('Content-Length', imageBuffer.length.toString())
        res.end(imageBuffer)
        return
      } catch (retryError: any) {
        // 重试也失败了，继续到下面的错误处理
        logger.warn('imageProxy', 'imageProxy', `Retry after ${error.response?.status} also failed`, {
          url: decodedUrl,
          error: retryError instanceof Error ? retryError.message : String(retryError),
          retryStatus: retryError.response?.status,
        })
      }
    }

    // 详细错误日志
    const errorDetails = {
      url: imageUrl || req.query.url,
      error: error instanceof Error ? error.message : String(error),
      responseStatus: error.response?.status,
      responseData: error.response?.data ? String(error.response.data).substring(0, 200) : undefined,
    }

    logger.warn('imageProxy', 'imageProxy', 'Failed to proxy image', errorDetails)

    if (process.env.NODE_ENV === 'development') {
      console.error('[image-proxy] Error details:', errorDetails)
      if (error.response) {
        console.error('[image-proxy] Response status:', error.response.status)
        console.error('[image-proxy] Response headers:', error.response.headers)
      }
    }

    if (error.response) {
      // 对于 404 错误，尝试从本地数据源查找对应的 token 并返回本地图片
      if (error.response.status === 404 && decodedUrl) {
        try {
          // 专门处理 uniswap.org/logo.png
          if (decodedUrl.includes('uniswap.org/logo.png') || decodedUrl.includes('uniswap.org/logo')) {
            const uniswapLogoPath = path.join(TOKEN_LOGOS_DIR, 'uni-logo.png')
            if (fs.existsSync(uniswapLogoPath)) {
              if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
                console.log('[image-proxy] Using uni-logo.png for uniswap.org/logo.png', { path: uniswapLogoPath })
              }
              const logoBuffer = fs.readFileSync(uniswapLogoPath)
              res.setHeader('Content-Type', 'image/png')
              res.setHeader('Cache-Control', 'public, max-age=86400')
              res.setHeader('Access-Control-Allow-Origin', '*')
              res.setHeader('X-Cache', 'UNISWAP-LOGO-FALLBACK')
              res.setHeader('X-Original-URL', decodedUrl)
              res.setHeader('Content-Length', logoBuffer.length.toString())
              return res.status(200).end(logoBuffer)
            }
          }

          // 尝试从 URL 中提取 token 信息
          const githubMatch = decodedUrl.match(/blockchains\/([^/]+)\/assets\/(0x[a-fA-F0-9]+)/i)
          if (githubMatch) {
            const tokenAddress = githubMatch[2].toLowerCase()
            const chainName = githubMatch[1].toLowerCase()
            // ✅ 使用统一的链名称到 ChainId 映射（从 tradingApi.ts 导入）
            // Use unified chain name to ChainId mapping (imported from tradingApi.ts)
            const chainIdFromName = getChainIdFromChainName(chainName)
            if (chainIdFromName) {
              const chainIdNum = chainIdFromName as number
              const isWormholeChain = chainIdNum === 143 || chainIdNum === ChainId._143

              // ✅ 对于 chainId 143，直接使用 143 作为路径前缀
              // For chainId 143, directly use 143 as path prefix
              if (isWormholeChain) {
                const logoFileNamePng = `143_${tokenAddress}.png`
                const logoFileNameSvg = `143_${tokenAddress}.svg`
                const logoFilePathPng = path.join(TOKEN_LOGOS_DIR, logoFileNamePng)
                const logoFilePathSvg = path.join(TOKEN_LOGOS_DIR, logoFileNameSvg)

                if (fs.existsSync(logoFilePathPng)) {
                  const imageBuffer = fs.readFileSync(logoFilePathPng)
                  res.setHeader('Content-Type', 'image/png')
                  res.setHeader('Cache-Control', 'public, max-age=86400')
                  res.setHeader('Access-Control-Allow-Origin', '*')
                  res.setHeader('X-Cache', 'LOCAL-FILE-404-FALLBACK')
                  res.setHeader('X-Wormhole-Chain', 'true')
                  res.setHeader('X-Original-URL', decodedUrl)
                  res.setHeader('Content-Length', imageBuffer.length.toString())
                  return res.status(200).end(imageBuffer)
                } else if (fs.existsSync(logoFilePathSvg)) {
                  const imageBuffer = fs.readFileSync(logoFilePathSvg)
                  res.setHeader('Content-Type', 'image/svg+xml')
                  res.setHeader('Cache-Control', 'public, max-age=86400')
                  res.setHeader('Access-Control-Allow-Origin', '*')
                  res.setHeader('X-Cache', 'LOCAL-FILE-404-FALLBACK')
                  res.setHeader('X-Wormhole-Chain', 'true')
                  res.setHeader('X-Original-URL', decodedUrl)
                  res.setHeader('Content-Length', imageBuffer.length.toString())
                  return res.status(200).end(imageBuffer)
                }
              }

              // ✅ 使用统一的 ChainId 到 Chain 映射（从 tradingApi.ts 导入）
              // Use unified ChainId to Chain mapping (imported from tradingApi.ts)
              const chain = mapTradingApiChainIdToGraphqlChain(chainIdFromName)
              if (chain && !isWormholeChain) {
                // 尝试从本地文件系统查找
                const localLogoPath = getLocalLogoPath(chain, tokenAddress)
                if (localLogoPath && fs.existsSync(localLogoPath)) {
                  if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
                    console.log('[image-proxy] 404 fallback: Found local logo file', { path: localLogoPath, chain, address: tokenAddress })
                  }
                  const imageBuffer = fs.readFileSync(localLogoPath)
                  const contentType = localLogoPath.endsWith('.svg') ? 'image/svg+xml' : 'image/png'
                  res.setHeader('Content-Type', contentType)
                  res.setHeader('Cache-Control', 'public, max-age=86400')
                  res.setHeader('Access-Control-Allow-Origin', '*')
                  res.setHeader('X-Cache', 'LOCAL-FILE-404-FALLBACK')
                  res.setHeader('X-Original-URL', decodedUrl)
                  res.setHeader('Content-Length', imageBuffer.length.toString())
                  return res.status(200).end(imageBuffer)
                }
              }
            }
          }
        } catch (fallbackError) {
          // Fallback 失败，继续到下面的错误处理
          if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
            console.warn('[image-proxy] 404 fallback failed', { error: fallbackError instanceof Error ? fallbackError.message : String(fallbackError) })
          }
        }
      }

      // 对于 403 错误，不使用 empty-token，直接使用 1x1 透明 PNG（{}）
      if (error.response.status === 403) {
        if (process.env.NODE_ENV === 'development') {
          console.warn(`[image-proxy] Received 403 from source: ${decodedUrl || imageUrl}`)
        }
        const fallbackPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
        res.setHeader('Content-Type', 'image/png')
        res.setHeader('Cache-Control', 'public, max-age=300')
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('X-Image-Proxy-Error', '403-Forbidden')
        if (decodedUrl) res.setHeader('X-Original-URL', decodedUrl)
        res.setHeader('Content-Length', fallbackPng.length.toString())
        return res.status(200).end(fallbackPng)
      }

      // 对于其他 HTTP 错误（如 404, 500 等），不使用 empty-token，直接使用 1x1 透明 PNG（{}）
      if (process.env.NODE_ENV === 'development') {
        console.warn(`[image-proxy] Received ${error.response.status} from source: ${decodedUrl || imageUrl}`)
      }
      const fallbackPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
      res.setHeader('Content-Type', 'image/png')
      res.setHeader('Cache-Control', 'public, max-age=300')
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('X-Image-Proxy-Error', `HTTP-${error.response.status}`)
      if (decodedUrl) res.setHeader('X-Original-URL', decodedUrl)
      res.setHeader('Content-Length', fallbackPng.length.toString())
      return res.status(200).end(fallbackPng)
    }

    // 网络错误或其他错误（如超时、DNS 解析失败等）
    // 首先尝试从本地获取回退图片
    const isTimeoutError =
      (error instanceof Error && error.message.includes('timeout')) ||
      (error && typeof error === 'object' && 'code' in error && (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT'))

    const isDNSError = isDnsResolutionError(error)

    const errorType = isTimeoutError ? 'Timeout' : isDNSError ? 'DNS-Error' : 'Network-Error'

    // DNS 错误和超时错误使用 debug 级别，因为这些是预期的错误（某些域名可能无法访问）
    if (isDNSError || isTimeoutError) {
      logger.debug('imageProxy', 'imageProxy', `${errorType}: ${error instanceof Error ? error.message : String(error)}`, {
        url: decodedUrl || imageUrl,
        isTimeout: isTimeoutError,
        isDNSError,
      })
    } else {
      logger.warn('imageProxy', 'imageProxy', `${errorType}: ${error instanceof Error ? error.message : String(error)}`, {
        url: decodedUrl || imageUrl,
      })
    }

    if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
      console.error(`[image-proxy] ${errorType}: ${error instanceof Error ? error.message : String(error)}`, {
        url: decodedUrl || imageUrl,
        isTimeout: isTimeoutError,
        isDNSError,
      })
    }

    // 尝试从本地获取回退图片
    // 1. 如果之前已经提取到了 chainId 和 tokenAddress，尝试从本地文件系统查找
    if (chainId && tokenAddress) {
      try {
        const isWormholeChain = chainId === 143 || chainId === ChainId._143

        // ✅ 对于 chainId 143，直接使用 143 作为路径前缀
        // For chainId 143, directly use 143 as path prefix
        if (isWormholeChain) {
          const logoFileNamePng = `143_${tokenAddress}.png`
          const logoFileNameSvg = `143_${tokenAddress}.svg`
          const logoFilePathPng = path.join(TOKEN_LOGOS_DIR, logoFileNamePng)
          const logoFilePathSvg = path.join(TOKEN_LOGOS_DIR, logoFileNameSvg)

          if (fs.existsSync(logoFilePathPng)) {
            const imageBuffer = fs.readFileSync(logoFilePathPng)
            res.setHeader('Content-Type', 'image/png')
            res.setHeader('Cache-Control', 'public, max-age=86400')
            res.setHeader('Access-Control-Allow-Origin', '*')
            res.setHeader('X-Cache', 'LOCAL-FILE-NETWORK-ERROR-FALLBACK')
            res.setHeader('X-Wormhole-Chain', 'true')
            res.setHeader('X-Image-Proxy-Error', errorType)
            if (decodedUrl) {
              res.setHeader('X-Original-URL', decodedUrl)
            }
            res.setHeader('Content-Length', imageBuffer.length.toString())
            return res.status(200).end(imageBuffer)
          } else if (fs.existsSync(logoFilePathSvg)) {
            const imageBuffer = fs.readFileSync(logoFilePathSvg)
            res.setHeader('Content-Type', 'image/svg+xml')
            res.setHeader('Cache-Control', 'public, max-age=86400')
            res.setHeader('Access-Control-Allow-Origin', '*')
            res.setHeader('X-Cache', 'LOCAL-FILE-NETWORK-ERROR-FALLBACK')
            res.setHeader('X-Wormhole-Chain', 'true')
            res.setHeader('X-Image-Proxy-Error', errorType)
            if (decodedUrl) {
              res.setHeader('X-Original-URL', decodedUrl)
            }
            res.setHeader('Content-Length', imageBuffer.length.toString())
            return res.status(200).end(imageBuffer)
          }
        }

        // ✅ 使用统一的 ChainId 到 Chain 映射（从 tradingApi.ts 导入）
        // Use unified ChainId to Chain mapping (imported from tradingApi.ts)
        const chain = mapTradingApiChainIdToGraphqlChain(chainId)
        if (chain && !isWormholeChain) {
          const localLogoPath = getLocalLogoPath(chain, tokenAddress)
          if (localLogoPath && fs.existsSync(localLogoPath)) {
            if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
              console.log('[image-proxy] Network error fallback: Found local logo file', { path: localLogoPath, chain, address: tokenAddress })
            }
            const imageBuffer = fs.readFileSync(localLogoPath)
            const contentType = localLogoPath.endsWith('.svg') ? 'image/svg+xml' : 'image/png'
            res.setHeader('Content-Type', contentType)
            res.setHeader('Cache-Control', 'public, max-age=86400')
            res.setHeader('Access-Control-Allow-Origin', '*')
            res.setHeader('X-Cache', 'LOCAL-FILE-NETWORK-ERROR-FALLBACK')
            res.setHeader('X-Image-Proxy-Error', errorType)
            if (decodedUrl) {
              res.setHeader('X-Original-URL', decodedUrl)
            }
            res.setHeader('Content-Length', imageBuffer.length.toString())
            return res.status(200).end(imageBuffer)
          }
        }
      } catch (fallbackError) {
        // Fallback 失败，继续到默认 logo
        if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
          console.warn('[image-proxy] Local file fallback failed', { error: fallbackError instanceof Error ? fallbackError.message : String(fallbackError) })
        }
      }
    }

    // 2. 不使用 empty-token，尝试 uni-logo.png（{}）
    const defaultLogoPath = path.join(TOKEN_LOGOS_DIR, 'uni-logo.png')
    if (fs.existsSync(defaultLogoPath)) {
      const defaultLogoBuffer = fs.readFileSync(defaultLogoPath)
      res.setHeader('Content-Type', 'image/png')
      res.setHeader('Cache-Control', 'public, max-age=300')
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('X-Cache', 'DEFAULT-LOGO-NETWORK-ERROR')
      res.setHeader('X-Image-Proxy-Error', errorType)
      if (decodedUrl) res.setHeader('X-Original-URL', decodedUrl)
      res.setHeader('Content-Length', defaultLogoBuffer.length.toString())
      return res.status(200).end(defaultLogoBuffer)
    }

    // 3. 最后回退：1x1 透明 PNG
    const fallbackPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
    res.setHeader('Content-Type', 'image/png')
    res.setHeader('Cache-Control', 'public, max-age=300')
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('X-Image-Proxy-Error', errorType)
    if (decodedUrl) res.setHeader('X-Original-URL', decodedUrl)
    res.setHeader('Content-Length', fallbackPng.length.toString())
    return res.status(200).end(fallbackPng)
  }
})

/**
 * 生成占位符图片
 * 当找不到实际图片时，生成一个包含链 ID 和地址信息的占位符 SVG
 * 这样用户就能知道缺失了什么图片
 *
 * Generate placeholder image
 * When no actual image is found, generate a placeholder SVG with chain ID and address info
 * This allows users to identify what images are missing
 */
function generatePlaceholderImage(
  chainId: string | undefined,
  address: string | undefined,
  chain: string | undefined
): Buffer {
  // ✅ 生成包含信息的 SVG 占位符
  // Generate SVG placeholder with information
  const width = 120
  const height = 120

  // 从地址生成颜色（如果地址存在）
  // Generate color from address (if address exists)
  let bgColor = '#cccccc' // 默认灰色
  let textColor = '#ffffff'
  let displayText = '?'

  if (address && address.startsWith('0x') && address.length >= 8) {
    // 使用地址的前 6 位十六进制作为颜色
    // Use first 6 hex digits of address as color
    bgColor = '#' + address.slice(2, 8)
    // 计算文本颜色（确保对比度）
    // Calculate text color (ensure contrast)
    const r = parseInt(address.slice(2, 4), 16)
    const g = parseInt(address.slice(4, 6), 16)
    const b = parseInt(address.slice(6, 8), 16)
    const brightness = (r * 299 + g * 587 + b * 114) / 1000
    textColor = brightness > 128 ? '#000000' : '#ffffff'
    // 使用地址的第一个字母作为显示文本
    // Use first letter of address as display text
    displayText = address[2].toUpperCase()
  } else if (address && address.length > 0) {
    // Solana 地址或其他格式
    // Solana address or other format
    displayText = address[0].toUpperCase()
  }

  // 构建显示文本（包含链名称/ID 和地址信息）
  // Build display text (includes chain name/ID and address info)
  let infoText = ''
  // ✅ 优先使用链名称（更易读），如果不存在则使用 chainId
  // Prioritize chain name (more readable), fallback to chainId if not available
  if (chain) {
    infoText = `Chain: ${chain}`
  } else if (chainId) {
    infoText = `Chain: ${chainId}`
  }
  if (address) {
    const shortAddress = address.length > 10 ? `${address.slice(0, 6)}...${address.slice(-4)}` : address
    infoText = infoText ? `${infoText}\n${shortAddress}` : shortAddress
  }

  // 生成 SVG
  // Generate SVG
  const svg = `
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${width}" height="${height}" fill="${bgColor}" rx="12"/>
      <text x="50%" y="45%" text-anchor="middle" font-size="48" fill="${textColor}" font-family="Arial, sans-serif" font-weight="bold" dy=".3em">${displayText}</text>
      ${infoText ? `<text x="50%" y="75%" text-anchor="middle" font-size="10" fill="${textColor}" font-family="Arial, sans-serif" opacity="0.8">${infoText.split('\n')[0]}</text>` : ''}
      ${infoText && infoText.includes('\n') ? `<text x="50%" y="85%" text-anchor="middle" font-size="10" fill="${textColor}" font-family="Arial, sans-serif" opacity="0.8">${infoText.split('\n')[1]}</text>` : ''}
    </svg>
  `.trim()

  // 将 SVG 转换为 Buffer
  // Convert SVG to Buffer
  return Buffer.from(svg, 'utf-8')
}

// 测试端点：验证路由是否正常工作
router.get('/image-proxy/test', (_req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'Image proxy route is working',
    timestamp: getCurrentISOString(),
  })
})

export default router

