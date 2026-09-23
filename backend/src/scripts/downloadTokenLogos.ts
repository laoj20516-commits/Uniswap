/**
 * Download Token Logos Script
 *
 * 下载外部图片（如 i.seadn.io, assets.coingecko.com）到本地 token-logos 目录
 * 避免 DNS 解析问题，直接使用本地文件
 *
 * Usage:
 *   npm run download-logos                    # 下载所有外部 logo
 *   npm run download-logos -- --chain=1       # 只下载指定链的 logo
 *   npm run download-logos -- --url-only      # 只下载外部 URL（跳过已存在的本地文件）
 *   npm run download-logos -- --force         # 强制重新下载（覆盖已存在的文件）
 *   npm run download-logos -- --retry-failed  # 只下载之前失败的 token（快速重试）
 */

import fs from 'fs'
import path from 'path'
import axios from 'axios'
import { getLogger } from '../utils/logger.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import { ipfsToFetchUrl } from '../utils/urlPathUtils.js'
import { urlToLocalPath } from '../utils/urlPathUtils.js'
import { getLocalTokens, getTokensFromTokenList, getUnifiedDataSource } from '../graphql/services/localDataService.js'
import { Chain } from '../types/chain.js'
import { getChainId } from '../graphql/client.js'
import type { LocalTokenDataSource, UnifiedDataSourceStructure } from '../types/dataSource.types.js'

// 路径配置（与 localDataService、imageProxy 统一使用 backend/src/web）
const WEB_DATA_DIR = getBackendWebDir()
const TOKEN_LOGOS_DIR = path.join(WEB_DATA_DIR, 'token-logos')

// 确保目录存在
if (!fs.existsSync(TOKEN_LOGOS_DIR)) {
  fs.mkdirSync(TOKEN_LOGOS_DIR, { recursive: true })
}

// 外部 CDN 域名列表（需要下载的）
const EXTERNAL_CDN_DOMAINS = [
  'i.seadn.io',
  'assets.coingecko.com',
  'gateway.pinata.cloud',
  'ipfs.io',
  'cloudflare-ipfs.com',
  'dweb.link',
  'raw.githubusercontent.com',
]

/** 更完整的浏览器请求头，降低 403/封禁概率（cryptologos.cc、etherscan 等） */
const BROWSER_LIKE_HEADERS: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Referer': 'https://www.google.com/',
  'Sec-Fetch-Dest': 'image',
  'Sec-Fetch-Mode': 'no-cors',
}

const MAX_RETRIES = 3
const RETRY_DELAYS_MS = [1000, 2000, 4000]
const WSRV_PROXY = 'https://wsrv.nl/'

function is403Error(error: unknown): boolean {
  if (axios.isAxiosError(error)) {return error.response?.status === 403}
  return String(error).includes('403') || String(error).includes('Forbidden')
}

function isRetryableError(error: unknown): boolean {
  if (axios.isAxiosError(error)) {
    const code = error.code
    const status = error.response?.status
    if (code === 'ECONNRESET' || code === 'ETIMEDOUT' || code === 'ECONNREFUSED') {return true}
    if (status === 403 || status === 429 || (status && status >= 500)) {return true}
  }
  const msg = String(error instanceof Error ? error.message : error)
  return msg.includes('ECONNRESET') || msg.includes('ETIMEDOUT') || msg.includes('403')
}

/** axios `responseType: 'arraybuffer'` may be Buffer (Node) or ArrayBuffer / TypedArray. */
function arrayBufferLikeToBuffer(data: unknown): Buffer {
  if (Buffer.isBuffer(data)) {
    return data
  }
  if (data instanceof ArrayBuffer) {
    return Buffer.from(data)
  }
  if (ArrayBuffer.isView(data)) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength)
  }
  throw new Error('Expected ArrayBuffer, TypedArray, or Buffer')
}

/**
 * 检查 URL 是否是外部 CDN
 */
export function isExternalCdnUrl(logoUrl: string): boolean {
  if (!logoUrl || typeof logoUrl !== 'string') {
    return false
  }

  // 跳过本地路径
  if (logoUrl.startsWith('/') || logoUrl.startsWith('./') || logoUrl.startsWith('../')) {
    return false
  }

  // 跳过 data: URL
  if (logoUrl.startsWith('data:')) {
    return false
  }

  try {
    const logoUrlObj = new URL(logoUrl)
    return EXTERNAL_CDN_DOMAINS.some(domain => logoUrlObj.hostname.includes(domain))
  } catch {
    return false
  }
}

/**
 * 下载图片并保存到本地
 */
export async function downloadTokenLogosMain(
  chainId?: number,
  address?: string,
  logoUrl?: string,
  savePath?: string
): Promise<{ success: boolean; error?: string; savedPath?: string; skipped?: boolean }> {
  try {
    if (!chainId || !address || !logoUrl || !savePath) {
      throw new Error('Missing required parameters')
    }

    // ✅ 检查文件是否已存在（支持多种扩展名）
    const possibleExtensions = ['png', 'svg', 'webp', 'jpg', 'jpeg']
    let existingPath: string | null = null

    for (const ext of possibleExtensions) {
      const testPath = savePath.replace(/\.(png|svg|webp|jpg|jpeg)$/i, `.${ext}`)
      if (fs.existsSync(testPath)) {
        const stats = fs.statSync(testPath)
        if (stats.size > 0) {
          existingPath = testPath
          break
        }
      }
    }

    if (existingPath) {
      // 文件已存在，跳过下载
      return { success: true, savedPath: existingPath, skipped: true }
    }

    // ipfs:// 转为 https 网关 URL（axios 不支持 ipfs 协议）
    const fetchUrl = logoUrl.startsWith('ipfs://') ? ipfsToFetchUrl(logoUrl) : logoUrl
    if (!fetchUrl) {
      return { success: false, error: 'Invalid IPFS URL', savedPath: undefined, skipped: false }
    }

    let lastError: unknown
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const response = await axios.get(fetchUrl, {
          responseType: 'arraybuffer',
          timeout: 30000,
          headers: BROWSER_LIKE_HEADERS,
          validateStatus: (status) => status >= 200 && status < 300,
        })
        if (!response.data) {
          lastError = new Error('Empty response data')
          break
        }
        let imageBuffer: Buffer
        try {
          imageBuffer = arrayBufferLikeToBuffer(response.data)
        } catch {
          lastError = new Error('Invalid response data')
          break
        }
        if (imageBuffer.length === 0) {
          lastError = new Error('Empty response data')
          break
        }
        lastError = undefined
        const contentType = (response.headers['content-type'] as string) || ''
        let extension = 'png'
        if (contentType.includes('svg')) {extension = 'svg'}
        else if (contentType.includes('webp')) {extension = 'webp'}
        else if (contentType.includes('jpeg') || contentType.includes('jpg')) {extension = 'jpg'}
        const finalPath = savePath.replace(/\.(png|svg|webp|jpg|jpeg)$/i, `.${extension}`)
        const dir = path.dirname(finalPath)
        if (!fs.existsSync(dir)) {fs.mkdirSync(dir, { recursive: true })}
        fs.writeFileSync(finalPath, imageBuffer)
        getLogger().info('downloadTokenLogos: Image downloaded successfully', {
          logoUrl,
          savePath: finalPath,
          size: imageBuffer.length,
          chainId,
          address,
        })
        return { success: true, savedPath: finalPath }
      } catch (err) {
        lastError = err
        if (attempt < MAX_RETRIES && isRetryableError(err)) {
          const delay = RETRY_DELAYS_MS[attempt] ?? 4000
          await new Promise((r) => setTimeout(r, delay))
          continue
        }
        break
      }
    }

    const error = lastError ?? new Error('Unknown error')
    if (is403Error(error)) {
      try {
        const proxyUrl = `${WSRV_PROXY}?url=${encodeURIComponent(fetchUrl)}`
        const proxyRes = await axios.get(proxyUrl, {
          responseType: 'arraybuffer',
          timeout: 30000,
          headers: BROWSER_LIKE_HEADERS,
          validateStatus: (s) => s >= 200 && s < 300,
        })
        if (proxyRes.data) {
          let proxyBuffer: Buffer
          try {
            proxyBuffer = arrayBufferLikeToBuffer(proxyRes.data)
          } catch {
            proxyBuffer = Buffer.alloc(0)
          }
          if (proxyBuffer.length > 0) {
            const ct = (proxyRes.headers['content-type'] as string) || ''
            let ext = 'png'
            if (ct.includes('svg')) {ext = 'svg'}
            else if (ct.includes('webp')) {ext = 'webp'}
            else if (ct.includes('jpeg') || ct.includes('jpg')) {ext = 'jpg'}
            const finalPath = savePath.replace(/\.(png|svg|webp|jpg|jpeg)$/i, `.${ext}`)
            const dir = path.dirname(finalPath)
            if (!fs.existsSync(dir)) {fs.mkdirSync(dir, { recursive: true })}
            fs.writeFileSync(finalPath, proxyBuffer)
            getLogger().info('downloadTokenLogos: Image downloaded via wsrv.nl proxy (403 fallback)', {
              chainId, address, savePath: finalPath,
            })
            return { success: true, savedPath: finalPath }
          }
        }
      } catch {
        // 代理也失败，继续返回原错误
      }
    }
    let errorMessage = 'Unknown error'
    let errorCode: string | undefined
    let statusCode: number | undefined

    if (axios.isAxiosError(error)) {
      statusCode = error.response?.status
      errorCode = error.code
      errorMessage = error.response?.statusText || error.message || 'Axios error'
      if (statusCode) {errorMessage = `HTTP ${statusCode}: ${errorMessage}`}
      else if (errorCode) {errorMessage = `${errorCode}: ${errorMessage}`}
    } else if (error instanceof Error) {
      errorMessage = error.message
    } else {
      errorMessage = String(error)
    }

    return { success: false, error: errorMessage, savedPath: undefined, skipped: false }
  } catch (error: unknown) {
    // 改进错误信息提取
    let errorMessage = 'Unknown error'
    let errorCode: string | undefined
    let statusCode: number | undefined

    if (axios.isAxiosError(error)) {
      // Axios 错误
      statusCode = error.response?.status
      errorCode = error.code
      errorMessage = error.response?.statusText || error.message || 'Axios error'

      if (statusCode) {
        errorMessage = `HTTP ${statusCode}: ${errorMessage}`
      } else if (errorCode) {
        errorMessage = `${errorCode}: ${errorMessage}`
      }
    } else if (error instanceof Error) {
      errorMessage = error.message
    } else {
      errorMessage = String(error)
    }

    return { success: false, error: errorMessage, savedPath: undefined, skipped: false }
  }
}

/**
 * cryptologos.cc/etherscan 等 403 时的手动备用：address -> CoinGecko CDN 图片 URL
 * 当 CoinGecko API 返回 null 时使用。可在此追加新条目。
 */
export const MANUAL_COINGECKO_OVERRIDES: Record<string, string> = {
  '0x7645ddfeeceda57e41f92679c4acd83c56a81d14': 'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x7645ddfeeceda57e41f92679c4acd83c56a81d14/logo.png', // Zel FLUX
  '0xfc09c7cfd9c175dd9423ca02ae1249579ab12f12': 'https://assets.coingecko.com/coins/images/20277/thumb/cLogo.png?1636708928', // Totoro Inu (TOTORO)
}

/**
 * 从备用源获取 token logo（当主 URL 失败时）
 * 1) 先查 MANUAL_COINGECKO_OVERRIDES  2) 再调 CoinGecko API
 */
export async function getAlternativeLogoUrl(
  chainId?: number,
  address?: string
): Promise<string | null> {
  try {
    if (!chainId || !address) {
      throw new Error('Missing required parameters')
    }
    const addr = address.toLowerCase()
    const manual = MANUAL_COINGECKO_OVERRIDES[addr]
    if (manual) {return manual}

    // CoinGecko 平台映射
    const platformMap: Record<number, string> = {
      1: 'ethereum',
      3: 'ethereum', // Ropsten (使用 ethereum 平台)
      4: 'ethereum', // Rinkeby (使用 ethereum 平台)
      5: 'ethereum', // Goerli (使用 ethereum 平台)
      42: 'ethereum', // Kovan (使用 ethereum 平台)
      137: 'polygon-pos',
      42161: 'arbitrum-one',
      10: 'optimistic-ethereum',
      8453: 'base',
      56: 'binance-smart-chain',
      43114: 'avalanche',
      42220: 'celo',
      81457: 'blast',
    }

    const platform = platformMap[chainId]
    if (!platform) {
      return null
    }

    // 从 CoinGecko API 获取 token 信息
    const apiKey = process.env.COINGECKO_API_KEY
    const apiKeyParam = apiKey ? `?x_cg_demo_api_key=${apiKey}` : ''
    const apiUrl = `https://api.coingecko.com/api/v3/coins/${platform}/contract/${address.toLowerCase()}${apiKeyParam}`

    const response = await axios.get(apiUrl, {
      timeout: 10000,
      headers: {
        'User-Agent': BROWSER_LIKE_HEADERS['User-Agent'],
        'Accept': 'application/json',
      },
    })

    const data = response.data
    if (!data) {return null}

    // 获取图片 URL（优先使用 large，然后是 small 或 thumb）
    const alternativeLogoUrl = data.image?.large || data.image?.small || data.image?.thumb
    return alternativeLogoUrl || null
  } catch (error: unknown) {
    // 静默失败，不记录日志（避免日志过多）
    return null
  }
}

/**
 * 尝试从备用源下载图片
 * @param baseDir - 可选，当提供时使用 urlToLocalPath(alternativeUrl, baseDir) 作为保存路径
 */
export async function downloadFromAlternativeSource(
  chainId?: number,
  address?: string,
  _logoUrl?: string,
  savePath?: string,
  baseDir?: string
): Promise<{ success: boolean; error?: string; savedPath?: string; source?: string }> {
  try {
    // 从 CoinGecko 获取备用 URL
    const alternativeUrl = await getAlternativeLogoUrl(chainId, address)

    if (!alternativeUrl) {
      return { success: false, error: 'No alternative source available', savedPath: undefined, source: 'CoinGecko' }
    }

    const { urlToLocalPath } = await import('../utils/urlPathUtils.js')
    const effectiveSavePath = baseDir ? urlToLocalPath(alternativeUrl, baseDir) || savePath : savePath
    if (!effectiveSavePath) {
      return { success: false, error: 'Could not determine save path', savedPath: undefined, source: 'CoinGecko' }
    }

    // 尝试从备用 URL 下载
    const result = await downloadTokenLogosMain(chainId, address, alternativeUrl, effectiveSavePath)

    if (result.success && !result.skipped) {
      getLogger().info('downloadTokenLogos: Downloaded from alternative source', {
        chainId,
        address,
        source: 'CoinGecko',
        url: alternativeUrl,
      })
      return { ...result, source: 'CoinGecko' }
    }

    return result
  } catch (error: unknown) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
      savedPath: undefined,
      source: 'CoinGecko',
    }
  }
}

/**
 * 从 localTokens.json 获取所有需要下载的 token
 */
function getTokensToDownload(options: {
  chainId?: number
  urlOnly?: boolean
  force?: boolean
  retryFailed?: boolean
}): Array<{ chainId: number; address: string; logoUrl: string; chain: string; savePath: string }> {
  const tokens: Array<{ chainId: number; address: string; logoUrl: string; chain: string; savePath: string }> = []

  try {
    // ✅ 从多个数据源获取 tokens：unifiedDataSource.json, localTokens.json, tokenlist.json
    // Get tokens from multiple data sources
    // Note: getLocalTokens() already includes tokens from unifiedDataSource.json
    const allTokens = getLocalTokens()
    const tokenListTokens = getTokensFromTokenList()

    // 合并所有 tokens（去重，优先使用 getLocalTokens 的结果）
    const tokenMap = new Map<string, (typeof allTokens)[0] & { chain: Chain; savePath: string }>()

    const getSavePath = (t: LocalTokenDataSource) => {
      const logoUrl = (t.project?.logoURI ?? t.logoURI) as string | undefined
      if (logoUrl && (logoUrl.startsWith('http://') || logoUrl.startsWith('https://') || logoUrl.startsWith('ipfs://'))) {
        const p = urlToLocalPath(logoUrl, WEB_DATA_DIR)
        if (p) {return p}
      }
      return path.join(TOKEN_LOGOS_DIR, `${t.chainId}_${t.address?.toLowerCase()}.png`)
    }

    // 先添加 getLocalTokens 的结果（优先级更高）
    for (const token of allTokens) {
      if (token.chainId && token.address) {
        const key = `${token.chainId}:${token.address.toLowerCase()}`
        tokenMap.set(
          key,
          {
            ...token,
            chain:
              typeof token.chain === 'string' ? (token.chain as Chain) : Chain.Ethereum,
            savePath: getSavePath(token),
          }
        )
      }
    }
    // 再添加 tokenlist.json 的结果（补充缺失的）
    for (const token of tokenListTokens) {
      if (token.chainId && token.address) {
        const key = `${token.chainId}:${token.address.toLowerCase()}`
        if (!tokenMap.has(key)) {
          tokenMap.set(
            key,
            {
              ...token,
              chain:
                typeof token.chain === 'string' ? (token.chain as Chain) : Chain.Ethereum,
              savePath: getSavePath(token),
            }
          )
        }
      }
    }

    const allTokensCombined = Array.from(tokenMap.values())

    getLogger().debug('downloadTokenLogos: Token sources', {
      fromLocalTokens: allTokens.length,
      fromTokenList: tokenListTokens.length,
      combined: allTokensCombined.length,
    })

    let skippedNoChainId = 0
    let skippedNoAddress = 0
    let skippedNoLogoUrl = 0
    let skippedLocalPath = 0
    let skippedAlreadyExists = 0

    for (const token of allTokensCombined) {
      // ✅ 获取 chainId：优先使用 token.chainId，如果不存在则从 token.chain 枚举值获取
      // Get chainId: prioritize token.chainId, otherwise get from token.chain enum
      let chainId: number | null = null

      if (token.chainId !== undefined && token.chainId !== null) {
        chainId = Number(token.chainId)
      } else if (token.chain) {
        try {
          chainId = getChainId(token.chain)
        } catch (error) {
          getLogger().debug('downloadTokenLogos: Failed to get chainId from chain enum', {
            chain: String(token.chain),
            error: error instanceof Error ? error.message : String(error),
          })
          continue
        }
      }

      // 如果无法获取 chainId，跳过
      if (!chainId || chainId <= 0) {
        skippedNoChainId++
        continue
      }

      // 过滤链
      if (options.chainId && chainId !== options.chainId) {
        continue
      }

      if (!token.address) {
        skippedNoAddress++
        continue
      }

      // 获取 logo URL（优先使用 project.logoURI）
      const logoUrl = token.project?.logoURI || token.logoURI

      if (!logoUrl) {
        skippedNoLogoUrl++
        continue
      }

      // 只处理外部 CDN URL
      if (!isExternalCdnUrl(logoUrl)) {
        skippedLocalPath++
        continue
      }

      const savePath = token.savePath

      // ✅ 如果使用 --retry-failed，只处理没有本地文件的 token（即之前失败的）
      if (options.retryFailed) {
        const possibleExtensions = ['png', 'svg', 'webp', 'jpg', 'jpeg']
        let hasLocalFile = false
        const baseWithoutExt = savePath.replace(/\.(png|svg|webp|jpg|jpeg)$/i, '')
        for (const ext of possibleExtensions) {
          const testPath = `${baseWithoutExt}.${ext}`
          if (fs.existsSync(testPath)) {
            const stats = fs.statSync(testPath)
            if (stats.size > 0) {
              hasLocalFile = true
              break
            }
          }
        }
        if (!hasLocalFile) {
          const legacyBase = path.join(TOKEN_LOGOS_DIR, `${chainId}_${token.address.toLowerCase()}`)
          for (const ext of possibleExtensions) {
            if (fs.existsSync(`${legacyBase}.${ext}`) && fs.statSync(`${legacyBase}.${ext}`).size > 0) {
              hasLocalFile = true
              break
            }
          }
        }

        // 如果有本地文件，跳过（只处理失败的）
        if (hasLocalFile) {
          skippedAlreadyExists++
          continue
        }
      } else {
        // 检查本地文件是否已存在
        if (!options.force && !options.urlOnly) {
          const baseWithoutExt = savePath.replace(/\.(png|svg|webp|jpg|jpeg)$/i, '')
          const exts = ['png', 'svg', 'webp', 'jpg', 'jpeg']
          const hasAny = exts.some((ext) => fs.existsSync(`${baseWithoutExt}.${ext}`))
          const legacyPng = path.join(TOKEN_LOGOS_DIR, `${chainId}_${token.address.toLowerCase()}.png`)
          const legacySvg = path.join(TOKEN_LOGOS_DIR, `${chainId}_${token.address.toLowerCase()}.svg`)

          if (hasAny || fs.existsSync(legacyPng) || fs.existsSync(legacySvg)) {
            skippedAlreadyExists++
            continue // 跳过已存在的文件
          }
        }
      }

      tokens.push({
        chainId,
        address: token.address.toLowerCase(),
        logoUrl,
        chain: token.chain || Chain.Ethereum,
        savePath,
      })
    }

    // 输出统计信息
    if (tokens.length === 0) {
      getLogger().info('downloadTokenLogos: No tokens to download - statistics', {
        totalTokens: allTokensCombined.length,
        skippedNoChainId,
        skippedNoAddress,
        skippedNoLogoUrl,
        skippedLocalPath,
        skippedAlreadyExists,
        note: 'All tokens either have local logo paths or already exist locally',
      })
    } else {
      getLogger().debug('downloadTokenLogos: Filtering statistics', {
        totalTokens: allTokensCombined.length,
        tokensToDownload: tokens.length,
        skippedNoChainId,
        skippedNoAddress,
        skippedNoLogoUrl,
        skippedLocalPath,
        skippedAlreadyExists,
      })
    }
  } catch (error) {
    getLogger().error('downloadTokenLogos: Failed to load tokens', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    // 即使出错也返回空数组，避免脚本崩溃
    return []
  }

  return tokens
}

/**
 * 主函数
 */
async function main() {
  // 解析命令行参数
  const args = process.argv.slice(2)
  const options: {
    chainId?: number
    urlOnly?: boolean
    force?: boolean
    retryFailed?: boolean
  } = {
    retryFailed: false,
  }

  for (const arg of args) {
    if (arg.startsWith('--chain=')) {
      options.chainId = parseInt(arg.split('=')[1], 10)
    } else if (arg === '--url-only') {
      options.urlOnly = true
    } else if (arg === '--force') {
      options.force = true
    } else if (arg === '--retry-failed') {
      options.retryFailed = true
    }
  }

  getLogger().info('downloadTokenLogos: Starting logo download', {
    chainId: options.chainId,
    urlOnly: options.urlOnly,
    force: options.force,
    retryFailed: options.retryFailed,
    tokenLogosDir: TOKEN_LOGOS_DIR,
  })

  if (options.retryFailed) {
    getLogger().info('downloadTokenLogos: Retry failed mode - only downloading tokens without local files')
  }

  // 获取需要下载的 token
  const tokensToDownload = getTokensToDownload(options)

  if (tokensToDownload.length === 0) {
    getLogger().info('downloadTokenLogos: No tokens to download', {
      note: 'All logos are already downloaded or no external CDN URLs found',
    })
    return
  }

  getLogger().info(`downloadTokenLogos: Found ${tokensToDownload.length} tokens to download`)

  // Try to import cli-progress, fallback to simple logging if not available
  let cliProgress: typeof import('cli-progress') | null = null
  try {
    cliProgress = await import('cli-progress')
  } catch {
    // cli-progress not installed, will use simple logging
  }

  // 加载 unifiedDataSource 用于更新 logoURI
  const unifiedDataSource: UnifiedDataSourceStructure | null = getUnifiedDataSource()
  const updatedTokens = new Map<string, { chainId: number; address: string; localPath: string }>()

  // 统计信息
  let successCount = 0
  let skippedCount = 0
  let failureCount = 0
  const failures: Array<{ chainId: number; address: string; error: string; url?: string }> = []
  const skippedTokens: Array<{ chainId: number; address: string; reason: string }> = []

  // 初始化进度条
  let progressBar: import('cli-progress').SingleBar | null = null
  if (cliProgress && cliProgress.SingleBar) {
    // Correct constructor use for cli-progress SingleBar
    progressBar = new cliProgress.SingleBar({
      format: '下载进度 |{bar}| {percentage}% | {value}/{total} | 成功: {success} | 跳过: {skipped} | 失败: {failed} | ETA: {eta}s',
      barCompleteChar: '\u2588',
      barIncompleteChar: '\u2591',
      hideCursor: true,
    })
    progressBar.start(tokensToDownload.length, 0, {
      success: 0,
      skipped: 0,
      failed: 0,
    })
  }

  // 批量下载（限制并发数，避免过载）
  const CONCURRENT_LIMIT = 5
  for (let i = 0; i < tokensToDownload.length; i += CONCURRENT_LIMIT) {
    const batch = tokensToDownload.slice(i, i + CONCURRENT_LIMIT)

    await Promise.allSettled(
      batch.map(async (token) => {
        const result = await downloadTokenLogosMain(token.chainId, token.address, token.logoUrl, token.savePath)

        if (result.success) {
          if (result.skipped) {
            // 文件已存在，跳过下载
            skippedCount++
            skippedTokens.push({
              chainId: token.chainId,
              address: token.address,
              reason: 'File already exists',
            })

            // 即使跳过，也记录本地路径用于更新数据源
            if (result.savedPath && fs.existsSync(result.savedPath)) {
              const relativePath = result.savedPath.startsWith(WEB_DATA_DIR)
                ? `/web/${path.relative(WEB_DATA_DIR, result.savedPath).replace(/\\/g, '/')}`
                : `/web/token-logos/${path.basename(result.savedPath)}`
              updatedTokens.set(`${token.chainId}:${token.address}`, {
                chainId: token.chainId,
                address: token.address,
                localPath: relativePath,
              })
            }
          } else {
            // 成功下载
            successCount++

            // 记录成功下载的 token，用于更新 unifiedDataSource
            if (result.savedPath && fs.existsSync(result.savedPath)) {
              const relativePath = result.savedPath.startsWith(WEB_DATA_DIR)
                ? `/web/${path.relative(WEB_DATA_DIR, result.savedPath).replace(/\\/g, '/')}`
                : `/web/token-logos/${path.basename(result.savedPath)}`
              updatedTokens.set(`${token.chainId}:${token.address}`, {
                chainId: token.chainId,
                address: token.address,
                localPath: relativePath,
              })
            }
          }
        } else {
          // ✅ 主 URL 失败，尝试从备用源下载（404/403/ECONNRESET/5xx）
          const errorMessage = result.error || 'Unknown error'
          const is404 = errorMessage.includes('404') || errorMessage.includes('Not Found')
          const is403 = errorMessage.includes('403') || errorMessage.includes('Forbidden')
          const isRetryable = errorMessage.includes('ECONNRESET') || errorMessage.includes('ETIMEDOUT') || errorMessage.includes('ECONNREFUSED') || /HTTP 5\d{2}/.test(errorMessage) || errorMessage.includes('429')

          if (is404 || is403 || isRetryable) {
            getLogger().debug('downloadTokenLogos: Primary URL failed, trying alternative source', {
              chainId: token.chainId,
              address: token.address,
              originalUrl: token.logoUrl,
            })

            const alternativeResult = await downloadFromAlternativeSource(
              token.chainId,
              token.address,
              token.logoUrl,
              token.savePath,
              WEB_DATA_DIR
            )

            if (alternativeResult.success) {
              // 备用源下载成功
              successCount++
              getLogger().info('downloadTokenLogos: Downloaded from alternative source', {
                chainId: token.chainId,
                address: token.address,
                source: alternativeResult.source || 'unknown',
              })

              // 记录成功下载的 token，用于更新 unifiedDataSource
              if (alternativeResult.savedPath && fs.existsSync(alternativeResult.savedPath)) {
                const relativePath = alternativeResult.savedPath.startsWith(WEB_DATA_DIR)
                  ? `/web/${path.relative(WEB_DATA_DIR, alternativeResult.savedPath).replace(/\\/g, '/')}`
                  : `/web/token-logos/${path.basename(alternativeResult.savedPath)}`
                updatedTokens.set(`${token.chainId}:${token.address}`, {
                  chainId: token.chainId,
                  address: token.address,
                  localPath: relativePath,
                })
              }
            } else {
              // 备用源也失败
              failureCount++
              failures.push({
                chainId: token.chainId,
                address: token.address,
                error: `${errorMessage} (alternative source also failed: ${alternativeResult.error || 'unknown'})`,
                url: token.logoUrl,
              })

              getLogger().warn(`downloadTokenLogos: Download failed [${token.chainId}:${token.address.substring(0, 10)}...]`, {
                chainId: token.chainId,
                address: token.address,
                url: token.logoUrl,
                error: errorMessage,
                alternativeError: alternativeResult.error,
              })
            }
          } else {
            // 非 404 错误，直接记录失败
            failureCount++
            failures.push({
              chainId: token.chainId,
              address: token.address,
              error: errorMessage,
              url: token.logoUrl,
            })

            getLogger().warn(`downloadTokenLogos: Download failed [${token.chainId}:${token.address.substring(0, 10)}...]`, {
              chainId: token.chainId,
              address: token.address,
              url: token.logoUrl,
              error: errorMessage,
            })
          }
        }
      })
    )

    // 更新进度条
    const processed = Math.min(i + CONCURRENT_LIMIT, tokensToDownload.length)
    if (progressBar) {
      progressBar.update(processed, {
        success: successCount,
        skipped: skippedCount,
        failed: failureCount,
      })
    } else {
      // 如果没有进度条，使用简单日志
      getLogger().info(`downloadTokenLogos: Progress ${processed}/${tokensToDownload.length}`, {
        success: successCount,
        skipped: skippedCount,
        failed: failureCount,
        progress: `${((processed / tokensToDownload.length) * 100).toFixed(1)}%`,
      })
    }

    // 短暂延迟，避免过载
    if (i + CONCURRENT_LIMIT < tokensToDownload.length) {
      await new Promise(resolve => setTimeout(resolve, 1000))
    }
  }

  // 停止进度条
  progressBar?.stop()

  // 输出结果
  getLogger().info('downloadTokenLogos: Download completed', {
    total: tokensToDownload.length,
    success: successCount,
    skipped: skippedCount,
    failed: failureCount,
    successRate: `${((successCount / tokensToDownload.length) * 100).toFixed(1)}%`,
    skippedRate: `${((skippedCount / tokensToDownload.length) * 100).toFixed(1)}%`,
    failureRate: `${((failureCount / tokensToDownload.length) * 100).toFixed(1)}%`,
  })

  // 输出跳过的 token 信息（如果有）
  if (skippedCount > 0) {
    getLogger().info('downloadTokenLogos: Skipped tokens (already exist)', {
      count: skippedCount,
      tokens: skippedTokens.slice(0, 10).map((t: { chainId: number; address: string; reason: string }) => `${t.chainId}:${t.address}`),
      note: skippedCount > 10 ? `Showing first 10 of ${skippedCount} skipped tokens` : undefined,
    })
  }

  if (failures.length > 0) {
    // 按错误类型分组统计
    const errorGroups = new Map<string, number>()
    const failuresByError = new Map<string, Array<{ chainId: number; address: string; error: string }>>()

    for (const failure of failures) {
      const errorKey = failure.error.split(':')[0].trim() // 取错误的第一部分作为分组键
      errorGroups.set(errorKey, (errorGroups.get(errorKey) || 0) + 1)

      if (!failuresByError.has(errorKey)) {
        failuresByError.set(errorKey, [])
      }
      failuresByError.get(errorKey)!.push(failure)
    }

    // 输出所有失败的详细信息
    getLogger().warn('downloadTokenLogos: Some downloads failed', {
      totalFailures: failures.length,
      failureRate: `${((failureCount / tokensToDownload.length) * 100).toFixed(1)}%`,
      errorGroups: Object.fromEntries(errorGroups),
    })

    // 详细列出所有失败的 token（使用 console.log 确保在终端可见）
    console.log('\n❌ 下载失败的 Token 列表:')
    console.log('='.repeat(80))
    for (const failure of failures) {
      console.log(`  [${failure.chainId}:${failure.address}]`)
      console.log(`    URL: ${failure.url || 'unknown'}`)
      console.log(`    错误: ${failure.error}`)
      console.log('')
    }
    console.log('='.repeat(80))

    // 同时使用 logger 记录（用于日志文件）
    getLogger().warn('downloadTokenLogos: Failed downloads details', {
      failures: failures.map(f => ({
        chainId: f.chainId,
        address: f.address,
        url: f.url || 'unknown',
        error: f.error,
      })),
    })

    // 如果有特定错误类型，显示更多信息
    if (errorGroups.has('timeout') || errorGroups.has('ETIMEDOUT')) {
      getLogger().info('downloadTokenLogos: Timeout errors detected', {
        count: errorGroups.get('timeout') || errorGroups.get('ETIMEDOUT') || 0,
        suggestion: 'Consider increasing timeout or retrying failed downloads',
      })
    }

    if (errorGroups.has('404') || errorGroups.has('Not Found')) {
      getLogger().info('downloadTokenLogos: 404 errors detected', {
        count: errorGroups.get('404') || errorGroups.get('Not Found') || 0,
        suggestion: 'These URLs may be invalid or the images may have been removed',
      })
    }
  }

  // ✅ 更新 unifiedDataSource.json 中的 logoURI
  if (unifiedDataSource && updatedTokens.size > 0) {
    try {
      let updatedCount = 0

      // 确保 unifiedDataSource 有 tokens 数组
      if (!unifiedDataSource.tokens || !Array.isArray(unifiedDataSource.tokens)) {
        getLogger().warn('downloadTokenLogos: unifiedDataSource.tokens is not an array, skipping update')
        return
      }

      // 更新 tokens 中的 logoURI
      for (const token of unifiedDataSource.tokens) {
        if (!token || typeof token !== 'object') {
          continue
        }

        if (token.chainId && token.address) {
          const key = `${token.chainId}:${token.address.toLowerCase()}`
          const updated = updatedTokens.get(key)

          if (updated) {
            // 更新 logoURI（优先更新 project.logoURI，然后更新 token.logoURI）
            if (token.project && typeof token.project === 'object' && typeof token.project.logoURI === 'string') {
              token.project.logoURI = updated.localPath
            }
            if (typeof token.logoURI === 'string') {
              token.logoURI = updated.localPath
            }
            updatedCount++
          }
        }
      }

      if (updatedCount > 0) {
        // 保存更新后的 unifiedDataSource.json
        const unifiedDataSourcePath = path.join(WEB_DATA_DIR, 'unifiedDataSource.json')
        const jsonContent = JSON.stringify(unifiedDataSource, null, 2)
        fs.writeFileSync(unifiedDataSourcePath, jsonContent, 'utf-8')

        getLogger().info('downloadTokenLogos: Updated unifiedDataSource.json', {
          updatedTokens: updatedCount,
          totalTokens: unifiedDataSource.tokens.length,
          file: unifiedDataSourcePath,
        })
      } else {
        getLogger().debug('downloadTokenLogos: No tokens to update in unifiedDataSource', {
          updatedTokensAvailable: updatedTokens.size,
          note: 'Downloaded tokens may not exist in unifiedDataSource',
        })
      }
    } catch (error) {
      getLogger().warn('downloadTokenLogos: Failed to update unifiedDataSource.json', {
        error: error instanceof Error ? error.message : String(error),
        note: 'Logos were downloaded successfully, but data source was not updated',
      })
    }
  } else if (!unifiedDataSource) {
    getLogger().debug('downloadTokenLogos: unifiedDataSource is null, skipping update', {
      note: 'unifiedDataSource.json may not exist or could not be loaded',
    })
  } else if (updatedTokens.size === 0) {
    getLogger().debug('downloadTokenLogos: No tokens were downloaded, skipping update')
  }
}

// 运行脚本
main().catch((error) => {
  getLogger().error('downloadTokenLogos: Fatal error', {
    error: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  })
  process.exit(1)
})

