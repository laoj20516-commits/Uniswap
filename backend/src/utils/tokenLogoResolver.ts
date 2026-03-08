/**
 * 从 chain_logo_uris / logo_uris / coingecko_uris 按 chainId 和 address 解析 Token Logo URL
 * 用于 GET /api/token-logo?chainId=1&address=0x...
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { parseSafe } from '../types/index.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

type LogoUriMap = Record<string, string>

const BASE_DIRS = [
  path.resolve(__dirname, '../web'),
  path.resolve(__dirname, '../../../apps/web/public/web'),
  path.resolve(process.cwd(), 'src', 'web'),
  path.resolve(process.cwd(), 'backend', 'src', 'web'),
]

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

function loadChainLogoUris(): LogoUriMap {
  if (cachedChainLogoUris !== null) return cachedChainLogoUris
  cachedChainLogoUris = loadJsonAt('chain_logo_uris.json')
  return cachedChainLogoUris
}

function loadLogoUris(): LogoUriMap {
  if (cachedLogoUris !== null) return cachedLogoUris
  cachedLogoUris = loadJsonAt('logo_uris.json')
  for (const addr of Object.keys(cachedLogoUris)) {
    ;(cachedLogoUris as LogoUriMap)[addr.toLowerCase()] = (cachedLogoUris as LogoUriMap)[addr]
  }
  return cachedLogoUris
}

function loadCoingeckoUris(): LogoUriMap {
  if (cachedCoingeckoUris !== null) return cachedCoingeckoUris
  cachedCoingeckoUris = loadJsonAt('coingecko_uris.json')
  for (const addr of Object.keys(cachedCoingeckoUris)) {
    ;(cachedCoingeckoUris as LogoUriMap)[addr.toLowerCase()] = (cachedCoingeckoUris as LogoUriMap)[addr]
  }
  return cachedCoingeckoUris
}

function isValidUrl(url: string): boolean {
  return typeof url === 'string' && (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('ipfs://'))
}

/**
 * 根据 chainId 和 address 解析 Logo URL
 * 优先级：chain_logo_uris（多链） > logo_uris > coingecko_uris（后两者仅 Ethereum 地址）
 */
export function resolveLogoUrlFromJson(chainId: number, address: string): string | null {
  if (!address || typeof address !== 'string') return null
  const addr = address.startsWith('0x') ? address.toLowerCase() : address
  const keyChain = `${chainId}_${addr}`

  const chainUris = loadChainLogoUris()
  const urlChain = chainUris[keyChain]
  if (isValidUrl(urlChain)) return urlChain

  if (addr.startsWith('0x') && /^0x[a-f0-9]{40}$/i.test(addr)) {
    const logoUris = loadLogoUris()
    const url1 = logoUris[addr]
    if (isValidUrl(url1)) return url1

    const coingeckoUris = loadCoingeckoUris()
    const url2 = coingeckoUris[addr]
    if (isValidUrl(url2)) return url2
  }

  return null
}
