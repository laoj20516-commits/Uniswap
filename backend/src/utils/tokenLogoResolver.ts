/**
 * 从 chain_logo_uris / logo_uris / coingecko_uris 按 chainId 和 address 解析 Token Logo URL
 * 用于 GET /api/token-logo?chainId=1&address=0x...
 */
import fs from 'fs'
import path from 'path'
import { parseSafe } from '../types/scalars.js'
import { getAppsWebPublicDir, getBackendWebDir } from './runtimePaths.js'

type LogoUriMap = Record<string, string>

const BASE_DIRS = [
  getBackendWebDir(),
  path.join(getAppsWebPublicDir(), 'web'),
  path.resolve(process.cwd(), 'src', 'web'),
  path.resolve(process.cwd(), 'backend', 'src', 'web'),
]

/** 三个 JSON 文件名，仅用此常量保证生产与测试侧识别一致（避免子串误匹配如 logo_uris vs coingecko_uris） */
export const LOGO_URIS_FILENAMES = {
  CHAIN: 'chain_logo_uris.json',
  LOGO: 'logo_uris.json',
  COINGECKO: 'coingecko_uris.json',
} as const

/** 可选的缓存容器，用于依赖注入；不传则使用模块级单例（生产环境） */
export interface LogoResolverCacheBag {
  chain: LogoUriMap | null
  logo: LogoUriMap | null
  coingecko: LogoUriMap | null
}

let cachedChainLogoUris: LogoUriMap | null = null
let cachedLogoUris: LogoUriMap | null = null
let cachedCoingeckoUris: LogoUriMap | null = null

function loadJsonAt(filename: string): LogoUriMap {
  for (const dir of BASE_DIRS) {
    const filePath = path.join(dir, filename)
    if (fs.existsSync(filePath)) {
      try {
        const raw = fs.readFileSync(filePath, 'utf-8')
        const parsed = parseSafe(raw)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as LogoUriMap
        }
      } catch {
        // ignore
      }
    }
  }
  return {}
}

function loadChainLogoUris(cache: LogoResolverCacheBag | null): LogoUriMap {
  if (cache) {
    if (cache.chain !== null) {return cache.chain}
    const loaded = loadJsonAt(LOGO_URIS_FILENAMES.CHAIN)
    cache.chain = loaded
    return loaded
  }
  if (cachedChainLogoUris !== null) {return cachedChainLogoUris}
  cachedChainLogoUris = loadJsonAt(LOGO_URIS_FILENAMES.CHAIN)
  return cachedChainLogoUris
}

function loadLogoUris(cache: LogoResolverCacheBag | null): LogoUriMap {
  if (cache) {
    if (cache.logo !== null) {return cache.logo}
    const loaded = loadJsonAt(LOGO_URIS_FILENAMES.LOGO)
    for (const addr of Object.keys(loaded)) {
      (loaded as LogoUriMap)[addr.toLowerCase()] = (loaded as LogoUriMap)[addr]
    }
    cache.logo = loaded
    return loaded
  }
  if (cachedLogoUris !== null) {return cachedLogoUris}
  cachedLogoUris = loadJsonAt(LOGO_URIS_FILENAMES.LOGO)
  for (const addr of Object.keys(cachedLogoUris)) {
    (cachedLogoUris as LogoUriMap)[addr.toLowerCase()] = (cachedLogoUris as LogoUriMap)[addr]
  }
  return cachedLogoUris
}

function loadCoingeckoUris(cache: LogoResolverCacheBag | null): LogoUriMap {
  if (cache) {
    if (cache.coingecko !== null) {return cache.coingecko}
    const loaded = loadJsonAt(LOGO_URIS_FILENAMES.COINGECKO)
    for (const addr of Object.keys(loaded)) {
      (loaded as LogoUriMap)[addr.toLowerCase()] = (loaded as LogoUriMap)[addr]
    }
    cache.coingecko = loaded
    return loaded
  }
  if (cachedCoingeckoUris !== null) {return cachedCoingeckoUris}
  cachedCoingeckoUris = loadJsonAt(LOGO_URIS_FILENAMES.COINGECKO)
  for (const addr of Object.keys(cachedCoingeckoUris)) {
    (cachedCoingeckoUris as LogoUriMap)[addr.toLowerCase()] = (cachedCoingeckoUris as LogoUriMap)[addr]
  }
  return cachedCoingeckoUris
}

function isValidUrl(url: string): boolean {
  return typeof url === 'string' && (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('ipfs://'))
}

/**
 * CoinGecko CDN image id from `/coins/images/{id}/` (supports assets.coingecko.com and coin-images.coingecko.com).
 */
export function extractCoingeckoImageId(url: string): string | null {
  if (!url || typeof url !== 'string') {
    return null
  }
  const normalized = url.split('?')[0].split('#')[0]
  const match = normalized.match(/\/coins\/images\/(\d+)\//i)
  return match ? match[1] : null
}

/**
 * Reverse lookup: external logo URL → { chainId, address } via coingecko image id in JSON maps.
 * Handles CDN host/path drift (e.g. coin-images.coingecko.com/large/WBTCLOGO.png vs assets…/7598/thumb/…).
 */
export function resolveTokenFromLogoUrl(
  externalUrl: string,
  cache?: LogoResolverCacheBag | null,
): { chainId: number; address: string } | null {
  const imageId = extractCoingeckoImageId(externalUrl)
  if (!imageId) {
    return null
  }

  const cacheRef = cache ?? null

  const chainUris = loadChainLogoUris(cacheRef)
  for (const [key, logoUrl] of Object.entries(chainUris)) {
    if (!isValidUrl(logoUrl) || extractCoingeckoImageId(logoUrl) !== imageId) {
      continue
    }
    const m = key.match(/^(\d+)_(0x[a-f0-9]{40})$/i)
    if (m) {
      return { chainId: parseInt(m[1], 10), address: m[2].toLowerCase() }
    }
  }

  const scanAddressOnlyMap = (map: LogoUriMap): { chainId: number; address: string } | null => {
    for (const [key, logoUrl] of Object.entries(map)) {
      if (!isValidUrl(logoUrl) || extractCoingeckoImageId(logoUrl) !== imageId) {
        continue
      }
      const addr = key.toLowerCase()
      if (/^0x[a-f0-9]{40}$/.test(addr)) {
        return { chainId: 1, address: addr }
      }
    }
    return null
  }

  return scanAddressOnlyMap(loadLogoUris(cacheRef)) ?? scanAddressOnlyMap(loadCoingeckoUris(cacheRef))
}

/**
 * 根据 chainId 和 address 解析 Logo URL
 * 优先级：chain_logo_uris（多链） > logo_uris > coingecko_uris（后两者仅 Ethereum 地址）
 * @param cache 可选；传入时使用该缓存袋（便于单测隔离），不传使用模块级缓存（生产）
 */
export function resolveLogoUrlFromJson(
  chainId: number,
  address: string,
  cache?: LogoResolverCacheBag | null
): string | null {
  if (!address || typeof address !== 'string') {return null}
  const addr = address.startsWith('0x') ? address.toLowerCase() : address
  const keyChain = `${chainId}_${addr}`
  const cacheRef = cache ?? null

  const chainUris = loadChainLogoUris(cacheRef)
  const urlChain = chainUris[keyChain]
  if (isValidUrl(urlChain)) {return urlChain}

  if (addr.startsWith('0x') && /^0x[a-f0-9]{40}$/i.test(addr)) {
    const logoUris = loadLogoUris(cacheRef)
    const url1 = logoUris[addr]
    if (isValidUrl(url1)) {return url1}

    const coingeckoUris = loadCoingeckoUris(cacheRef)
    const url2 = coingeckoUris[addr]
    if (isValidUrl(url2)) {return url2}
  }

  return null
}

/**
 * 清空 JSON 内存缓存，使下次解析时重新从磁盘读取 chain_logo_uris / logo_uris / coingecko_uris。
 * 供 CacheCleanupManager 定期调用，与 Image 缓存清理策略一致。
 */
export function clearLogoResolverCache(): void {
  cachedChainLogoUris = null
  cachedLogoUris = null
  cachedCoingeckoUris = null
}

/** 仅用于测试：清空 JSON 缓存，便于各用例独立 mock（内部调用 clearLogoResolverCache） */
export function clearLogoResolverCacheForTesting(): void {
  clearLogoResolverCache()
}
