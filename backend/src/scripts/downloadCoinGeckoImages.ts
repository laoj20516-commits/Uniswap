/**
 * 从 unifiedDataSource.json 提取 coin-images.coingecko.com 的 logo URL，下载到本地
 *
 * 与 imageProxy 的 urlToLocalPath 一致：按 URL 结构保存到 backend/src/web/ 下。
 * 例如 https://coin-images.coingecko.com/coins/images/40143/large/cbbtc.webp
 *   → backend/src/web/coin-images.coingecko.com/coins/images/40143/large/cbbtc.webp
 *
 * Usage:
 *   yarn download:coingecko-images
 *   yarn download:coingecko-images --force   # 强制重新下载
 *
 * 若网络受限可设置代理：
 *   HTTPS_PROXY=http://127.0.0.1:1080 yarn download:coingecko-images
 */

import fs from 'fs'
import path from 'path'
import axios from 'axios'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { HttpsProxyAgent } from 'https-proxy-agent'
import logger from '../utils/logger.js'
import { urlToLocalPath } from '../utils/urlPathUtils.js'
import { parseSafe } from '../types/index.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const WEB_DIR = path.resolve(__dirname, '../web')
const UNIFIED_PATH = path.join(WEB_DIR, 'unifiedDataSource.json')

const COINGECKO_IMAGE_HOST = 'coin-images.coingecko.com'

/** 从 unifiedDataSource.json 提取所有 coin-images.coingecko.com 的 logo URL（去重） */
function extractCoinGeckoUrls(): string[] {
  if (!fs.existsSync(UNIFIED_PATH)) {
    logger.warn('downloadCoinGeckoImages: unifiedDataSource.json not found', { path: UNIFIED_PATH })
    return []
  }
  const raw = fs.readFileSync(UNIFIED_PATH, 'utf-8')
  const parsed = parseSafe(raw)
  if (!parsed || typeof parsed !== 'object' || !('tokens' in parsed) || !Array.isArray(parsed.tokens)) {
    logger.warn('downloadCoinGeckoImages: Invalid unifiedDataSource.json structure')
    return []
  }
  const seen = new Set<string>()
  const urls: string[] = []
  for (const token of parsed.tokens as Array<Record<string, unknown>>) {
    const candidates: string[] = []
    if (typeof token.logoURI === 'string') candidates.push(token.logoURI)
    const project = token.project
    if (project && typeof project === 'object') {
      const p = project as Record<string, unknown>
      if (typeof p.logoURI === 'string') candidates.push(p.logoURI)
      if (typeof p.logoUrl === 'string') candidates.push(p.logoUrl)
      const logo = p.logo
      if (logo && typeof logo === 'object' && typeof (logo as Record<string, unknown>).url === 'string') {
        candidates.push((logo as Record<string, unknown>).url as string)
      }
    }
    for (const u of candidates) {
      try {
        if (u.includes(COINGECKO_IMAGE_HOST) && (u.startsWith('http://') || u.startsWith('https://'))) {
          const normalized = u.split('?')[0].trim()
          if (!seen.has(normalized)) {
            seen.add(normalized)
            urls.push(u)
          }
        }
      } catch {
        /* skip invalid */
      }
    }
  }
  return urls
}

const IMAGE_EXTS = ['png', 'svg', 'webp', 'jpg', 'jpeg']

function getSavePath(url: string, contentType: string, forPlaceholder = false): string {
  const basePath = urlToLocalPath(url, WEB_DIR)
  if (!basePath) return ''
  const baseWithoutExt = basePath.replace(/\.(png|svg|webp|jpg|jpeg)$/i, '')
  if (forPlaceholder) return `${baseWithoutExt}.webp`
  const hasImageExt = IMAGE_EXTS.some((ext) => basePath.toLowerCase().endsWith(`.${ext}`))
  if (hasImageExt) return basePath
  let ext = 'webp'
  if (contentType.includes('webp')) ext = 'webp'
  else if (contentType.includes('png')) ext = 'png'
  else if (contentType.includes('jpeg') || contentType.includes('jpg')) ext = 'jpg'
  else if (contentType.includes('gif')) ext = 'gif'
  return `${basePath}.${ext}`
}

function hasLocalFile(url: string): boolean {
  const basePath = urlToLocalPath(url, WEB_DIR)
  if (!basePath) return false
  const baseWithoutExt = basePath.replace(/\.(png|svg|webp|jpg|jpeg)$/i, '')
  return IMAGE_EXTS.some((ext) => {
    const p = `${baseWithoutExt}.${ext}`
    return fs.existsSync(p) && fs.statSync(p).size > 0
  })
}

async function main() {
  const force = process.argv.includes('--force')
  const proxyUrl = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy
  const httpsAgent = proxyUrl ? new HttpsProxyAgent(proxyUrl) : undefined
  if (proxyUrl) {
    logger.info('downloadCoinGeckoImages: Using proxy', { proxy: proxyUrl.replace(/:[^:@]+@/, ':****@') })
  }

  const urls = extractCoinGeckoUrls()
  if (urls.length === 0) {
    logger.info('downloadCoinGeckoImages: No coin-images.coingecko.com URLs found')
    return
  }

  let ok = 0
  let skipped = 0
  let fail = 0
  const CONCURRENCY = 3

  logger.info('downloadCoinGeckoImages: Starting', {
    total: urls.length,
    force,
  })

  for (let i = 0; i < urls.length; i += CONCURRENCY) {
    const batch = urls.slice(i, i + CONCURRENCY)
    await Promise.allSettled(
      batch.map(async (url) => {
        if (!force && hasLocalFile(url)) {
          skipped++
          return
        }

        try {
          const res = await axios.get(url, {
            responseType: 'arraybuffer',
            timeout: 20000,
            ...(httpsAgent && { httpsAgent, proxy: false }),
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
              Accept: 'image/webp,image/apng,image/*,*/*;q=0.8',
            },
            validateStatus: (s) => s >= 200 && s < 300,
          })

          if (!res.data || (res.data as ArrayBuffer).byteLength === 0) {
            fail++
            throw new Error('Empty response')
          }

          const contentType = (res.headers['content-type'] as string) || ''
          const savePath = getSavePath(url, contentType)
          if (!savePath) {
            fail++
            return
          }
          const dir = path.dirname(savePath)
          if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true })
          }
          fs.writeFileSync(savePath, Buffer.from(res.data as ArrayBuffer))
          ok++
        } catch (e) {
          fail++
          const errMsg = e instanceof Error ? e.message : String(e)
          logger.warn('downloadCoinGeckoImages: Failed', { url: url.slice(0, 80), error: errMsg })
          // 下载失败：不写入 empty-token 占位图，避免向实际路径添加扩展名（使用 {}）
        }
      }),
    )

    if ((i + CONCURRENCY) % 30 === 0 || i + CONCURRENCY >= urls.length) {
      logger.info(`downloadCoinGeckoImages: Progress ${Math.min(i + CONCURRENCY, urls.length)}/${urls.length}`)
    }
    if (i + CONCURRENCY < urls.length) {
      await new Promise((r) => setTimeout(r, 300))
    }
  }

  logger.info('downloadCoinGeckoImages: Done', {
    total: urls.length,
    ok,
    skipped,
    fail,
  })
}

main().catch((e) => {
  logger.error('downloadCoinGeckoImages: Fatal', { error: e instanceof Error ? e.message : String(e) })
  process.exit(1)
})
