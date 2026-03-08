/**
 * 从 logo_uris.json / coingecko_uris.json / chain_logo_uris.json 下载所有 Token Logo
 *
 * 优先级：chain_logo_uris（多链） > logo_uris > coingecko_uris
 * 输出到 backend/src/web/{host}/{path}，例如 raw.githubusercontent.com/Uniswap/assets/.../logo.png
 *
 * Usage:
 *   yarn generate:chain-logo-uris       # 先从未 list 生成 chain_logo_uris.json
 *   yarn download:logo-uris             # 下载全部，跳过已存在
 *   yarn download:logo-uris --force     # 强制重新下载
 *   yarn download:logo-uris --retry     # 只重试之前失败的（无本地文件）
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import logger from '../utils/logger.js'
import { urlToLocalPath } from '../utils/urlPathUtils.js'
import { downloadTokenLogosMain, downloadFromAlternativeSource } from './downloadTokenLogos.js'
import { parseSafe } from '../types/index.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const ETHEREUM_CHAIN_ID = 1 // logo_uris / coingecko_uris 仅含以太坊主网地址
// 与 localDataService、imageProxy 统一：backend/src/web
const WEB_DATA_DIR = path.resolve(__dirname, '../web')
const TOKEN_LOGOS_DIR = path.join(WEB_DATA_DIR, 'token-logos')

/** 候选 JSON 路径 */
const JSON_CANDIDATES = [
  path.resolve(__dirname, '../../../apps/web/public/web'),
  path.resolve(WEB_DATA_DIR),
  path.resolve(process.cwd(), 'apps', 'web', 'public', 'web'),
]

type DownloadEntry = { chainId: number; address: string; logoUrl: string }

function loadJsonFile(filename: string): Record<string, string> {
  for (const base of JSON_CANDIDATES) {
    const filePath = path.join(base, filename)
    if (fs.existsSync(filePath)) {
      try {
        const raw = fs.readFileSync(filePath, 'utf-8')
        const parsed = parseSafe(raw)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const map = parsed as Record<string, string>
          const result: Record<string, string> = {}
          for (const [k, v] of Object.entries(map)) {
            if (typeof v === 'string' && (v.startsWith('http://') || v.startsWith('https://') || v.startsWith('ipfs://'))) {
              result[k] = v
            }
          }
          return result
        }
      } catch (e) {
        logger.warn('downloadLogoUrisImages: Failed to load', { filePath, error: String(e) })
      }
    }
  }
  return {}
}

/** 加载 chain_logo_uris.json，格式 { "chainId_address": "url" } */
function loadChainLogoUris(): Array<DownloadEntry> {
  const map = loadJsonFile('chain_logo_uris.json')
  const result: Array<DownloadEntry> = []
  for (const [key, url] of Object.entries(map)) {
    const m = key.match(/^(\d+)_(.+)$/)
    if (m) {
      const chainId = parseInt(m[1], 10)
      const address = m[2].startsWith('0x') ? m[2].toLowerCase() : m[2]
      result.push({ chainId, address, logoUrl: url })
    }
  }
  return result
}

function getUrlsToDownload(): Array<DownloadEntry> {
  const seen = new Set<string>()
  const result: Array<DownloadEntry> = []

  const chainEntries = loadChainLogoUris()
  for (const e of chainEntries) {
    const key = `${e.chainId}_${e.address}`
    if (!seen.has(key)) {
      seen.add(key)
      result.push(e)
    }
  }

  const logoUris = loadJsonFile('logo_uris.json')
  const coingeckoUris = loadJsonFile('coingecko_uris.json')
  for (const [addr, url] of Object.entries(logoUris)) {
    const key = `${ETHEREUM_CHAIN_ID}_${addr.toLowerCase()}`
    if (!seen.has(key)) {
      seen.add(key)
      result.push({ chainId: ETHEREUM_CHAIN_ID, address: addr.toLowerCase(), logoUrl: url })
    }
  }
  for (const [addr, url] of Object.entries(coingeckoUris)) {
    const key = `${ETHEREUM_CHAIN_ID}_${addr.toLowerCase()}`
    if (!seen.has(key)) {
      seen.add(key)
      result.push({ chainId: ETHEREUM_CHAIN_ID, address: addr.toLowerCase(), logoUrl: url })
    }
  }
  return result
}

/** Uniswap assets logo URL（与 universeChains 链定义一致） */
function getUniswapAssetsLogoUrl(chainId: number, address: string): string | null {
  const chainSlug: Record<number, string> = {
    1: 'ethereum',
    10: 'optimism',
    56: 'bsc',
    100: 'gnosis',
    130: 'unichain',
    137: 'polygon',
    196: 'astarchain-sepolia',
    324: 'zksync',
    480: 'worldchain',
    8453: 'base',
    1868: 'soneium',
    42161: 'arbitrum-one',
    43114: 'avalanche',
    42220: 'celo',
    7777777: 'zora',
    81457: 'blast',
    101: 'solana',
    11155111: 'ethereum-sepolia',
    1301: 'monad-testnet',
  }
  const slug = chainSlug[chainId]
  if (!slug) return null
  if (chainId === 101) {
    return `https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/solana/assets/${address}/logo.png`
  }
  if (!address.startsWith('0x')) return null
  return `https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/${slug}/assets/${address.toLowerCase()}/logo.png`
}

/** 根据下载 URL 生成保存路径（URL 结构目录） */
function getSavePathForUrl(logoUrl: string): string {
  const p = urlToLocalPath(logoUrl, WEB_DATA_DIR)
  return p || path.join(TOKEN_LOGOS_DIR, 'fallback.png')
}

/** 检查 URL 对应的本地文件是否存在（支持多种扩展名） */
function hasLocalFileForUrl(logoUrl: string): boolean {
  const basePath = urlToLocalPath(logoUrl, WEB_DATA_DIR)
  if (!basePath) return false
  const baseWithoutExt = basePath.replace(/\.(png|jpg|jpeg|svg|webp)$/i, '')
  const exts = ['png', 'jpg', 'jpeg', 'svg', 'webp']
  return exts.some((ext) => {
    const p = `${baseWithoutExt}.${ext}`
    return fs.existsSync(p) && fs.statSync(p).size > 0
  })
}

async function main() {
  const args = process.argv.slice(2)
  const force = args.includes('--force')
  const retryOnly = args.includes('--retry')

  if (!fs.existsSync(WEB_DATA_DIR)) {
    fs.mkdirSync(WEB_DATA_DIR, { recursive: true })
  }

  let tokens = getUrlsToDownload()
  if (tokens.length === 0) {
    logger.info('downloadLogoUrisImages: No URLs found in logo_uris.json / coingecko_uris.json')
    return
  }

  if (retryOnly) {
    const before = tokens.length
    tokens = tokens.filter((t) => {
      const uniswapUrl = getUniswapAssetsLogoUrl(t.chainId, t.address)
      const urlsToCheck = [uniswapUrl, t.logoUrl].filter(Boolean) as string[]
      const hasAny = urlsToCheck.some((u) => hasLocalFileForUrl(u))
      const legacyBase = path.join(TOKEN_LOGOS_DIR, `${t.chainId}_${t.address}`)
      const hasLegacy = ['png', 'jpg', 'jpeg', 'svg', 'webp'].some(
        (ext) => fs.existsSync(`${legacyBase}.${ext}`) && fs.statSync(`${legacyBase}.${ext}`).size > 0
      )
      return !hasAny && !hasLegacy
    })
    logger.info('downloadLogoUrisImages: Retry mode', { total: before, toRetry: tokens.length })
  }

  let success = 0
  let skipped = 0
  let failed = 0
  const failures: Array<{ chainId: number; address: string; error: string; url: string }> = []
  const CONCURRENCY = 5
  const exts = ['png', 'jpg', 'jpeg', 'svg', 'webp']

  logger.info('downloadLogoUrisImages: Starting', {
    total: tokens.length,
    force,
    retryOnly,
    outputDir: WEB_DATA_DIR,
  })

  for (let i = 0; i < tokens.length; i += CONCURRENCY) {
    const batch = tokens.slice(i, i + CONCURRENCY)
    await Promise.allSettled(
      batch.map(async (t) => {
        const uniswapUrl = getUniswapAssetsLogoUrl(t.chainId, t.address)
        const primaryUrl = uniswapUrl ?? t.logoUrl
        let savePath = getSavePathForUrl(primaryUrl)

        if (force && primaryUrl) {
          const basePath = urlToLocalPath(primaryUrl, WEB_DATA_DIR)
          if (basePath) {
            const base = basePath.replace(/\.(png|jpg|jpeg|svg|webp)$/i, '')
            for (const ext of exts) {
              const p = `${base}.${ext}`
              if (fs.existsSync(p)) fs.unlinkSync(p)
            }
          }
          const legacyBase = path.join(TOKEN_LOGOS_DIR, `${t.chainId}_${t.address}`)
          for (const ext of exts) {
            const p = `${legacyBase}.${ext}`
            if (fs.existsSync(p)) fs.unlinkSync(p)
          }
        }

        let result = uniswapUrl
          ? await downloadTokenLogosMain(t.chainId, t.address, uniswapUrl, getSavePathForUrl(uniswapUrl))
          : { success: false, skipped: false, error: 'No Uniswap assets for non-EVM' }
        if (!result.success) {
          result = await downloadTokenLogosMain(t.chainId, t.address, t.logoUrl, getSavePathForUrl(t.logoUrl))
        }
        if (!result.success) {
          const alt = await downloadFromAlternativeSource(t.chainId, t.address, t.logoUrl, savePath, WEB_DATA_DIR)
          if (alt.success) result = alt
        }
        if (result.success) {
          if (result.skipped) skipped++
          else success++
        } else {
          failed++
          failures.push({ chainId: t.chainId, address: t.address, error: result.error || 'Unknown', url: t.logoUrl })
        }
      }),
    )
    if ((i + CONCURRENCY) % 50 === 0 || i + CONCURRENCY >= tokens.length) {
      logger.info(`downloadLogoUrisImages: Progress ${Math.min(i + CONCURRENCY, tokens.length)}/${tokens.length}`)
    }
    if (i + CONCURRENCY < tokens.length) {
      await new Promise((r) => setTimeout(r, 500))
    }
  }

  logger.info('downloadLogoUrisImages: Done', {
    total: tokens.length,
    success,
    skipped,
    failed,
  })

  if (failures.length > 0) {
    console.log('\n❌ 下载失败的地址（前 20 个）:')
    failures.slice(0, 20).forEach((f) => console.log(`  ${f.chainId}_${f.address} - ${f.error}`))
  }
}

main().catch((e) => {
  logger.error('downloadLogoUrisImages: Fatal', { error: String(e) })
  process.exit(1)
})
