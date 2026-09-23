/**
 * Resolve `/web/*` mirror files under `apps/web/public/web` (and optional backend/src/web).
 * CoinGecko CDN filenames drift (e.g. WBTCLOGO.png vs wrapped_bitcoin_wbtc.png); when the exact
 * path is missing, fall back to any image in the same coin id folder or cross-host mirror.
 */

import fs from 'fs'
import path from 'path'
import type { RequestHandler } from 'express'

const IMAGE_EXTENSIONS = ['.png', '.svg', '.webp', '.jpg', '.jpeg', '.gif'] as const

const COINGECKO_MIRROR_REL_RE =
  /^(coin-images\.coingecko\.com|assets\.coingecko\.com)\/coins\/images\/(\d+)\/(large|thumb|small)\/([^/]+)$/i

function sanitizeWebRelativePath(relativePath: string): string | null {
  const normalized = relativePath.replace(/^\/+/, '').split('?')[0].split('#')[0]
  if (!normalized || normalized.includes('..')) {
    return null
  }
  return normalized
}

function isReadableFile(absPath: string): boolean {
  try {
    return fs.existsSync(absPath) && fs.statSync(absPath).isFile() && fs.statSync(absPath).size > 0
  } catch {
    return false
  }
}

function hasImageExtension(filename: string): boolean {
  const lower = filename.toLowerCase()
  return IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext))
}

function contentTypeForPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase()
  if (ext === '.svg') {return 'image/svg+xml'}
  if (ext === '.webp') {return 'image/webp'}
  if (ext === '.jpg' || ext === '.jpeg') {return 'image/jpeg'}
  if (ext === '.gif') {return 'image/gif'}
  return 'image/png'
}

function tryExactPath(roots: string[], relativePath: string): string | null {
  for (const root of roots) {
    const abs = path.join(root, relativePath)
    if (isReadableFile(abs)) {
      return abs
    }
  }
  return null
}

function tryCaseInsensitiveFilename(roots: string[], relativePath: string): string | null {
  const dirRel = path.posix.dirname(relativePath.replace(/\\/g, '/'))
  const baseName = path.basename(relativePath)
  if (!baseName) {
    return null
  }
  for (const root of roots) {
    const dirAbs = path.join(root, dirRel)
    if (!fs.existsSync(dirAbs) || !fs.statSync(dirAbs).isDirectory()) {
      continue
    }
    for (const entry of fs.readdirSync(dirAbs)) {
      if (entry.toLowerCase() === baseName.toLowerCase()) {
        const candidate = path.join(dirAbs, entry)
        if (isReadableFile(candidate)) {
          return candidate
        }
      }
    }
  }
  return null
}

function firstImageInDirectory(dirAbs: string): string | null {
  if (!fs.existsSync(dirAbs) || !fs.statSync(dirAbs).isDirectory()) {
    return null
  }
  for (const entry of fs.readdirSync(dirAbs)) {
    if (!hasImageExtension(entry)) {
      continue
    }
    const candidate = path.join(dirAbs, entry)
    if (isReadableFile(candidate)) {
      return candidate
    }
  }
  return null
}

function tryCoingeckoMirrorFallbacks(roots: string[], relativePath: string): string | null {
  const match = relativePath.match(COINGECKO_MIRROR_REL_RE)
  if (!match) {
    return null
  }

  const host = match[1]
  const coinId = match[2]
  const tier = match[3].toLowerCase()
  const altHost = host.toLowerCase().startsWith('coin-images')
    ? 'assets.coingecko.com'
    : 'coin-images.coingecko.com'
  const tiers = tier === 'large' ? ['large', 'thumb', 'small'] : [tier, 'large', 'thumb', 'small']
  const hosts = [host, altHost]

  for (const hostCandidate of hosts) {
    for (const tierCandidate of tiers) {
      const dirRel = `${hostCandidate}/coins/images/${coinId}/${tierCandidate}`
      for (const root of roots) {
        const resolved = firstImageInDirectory(path.join(root, dirRel))
        if (resolved) {
          return resolved
        }
      }
    }
  }

  return null
}

/**
 * Resolve a mirror relative path (under `public/web`, no `/web/` prefix) to an on-disk file.
 */
export function resolveWebMirrorLocalFilePath(roots: string[], webRelativePath: string): string | null {
  const rel = sanitizeWebRelativePath(webRelativePath)
  if (!rel) {
    return null
  }

  return (
    tryExactPath(roots, rel) ??
    tryCaseInsensitiveFilename(roots, rel) ??
    tryCoingeckoMirrorFallbacks(roots, rel)
  )
}

function shouldFallbackToImageProxy(relativePath: string): boolean {
  const lower = relativePath.toLowerCase()
  return (
    lower.startsWith('coin-images.coingecko.com/') ||
    lower.startsWith('assets.coingecko.com/') ||
    lower.startsWith('static.coingecko.com/')
  )
}

function buildImageProxyUrl(relativePath: string): string {
  return `/api/image-proxy?url=${encodeURIComponent(`https://${relativePath}`)}`
}

export interface WebMirrorStaticMiddlewareOptions {
  roots: string[]
  /** When true, redirect missing CoinGecko mirror paths to /api/image-proxy (uses HTTPS_PROXY). */
  imageProxyFallback?: boolean
}

/**
 * Express middleware mounted at `/web` before `express.static`.
 * Serves mirror files with CoinGecko filename / host fallbacks aligned to `apps/web/public/web`.
 */
export function createWebMirrorStaticMiddleware(options: WebMirrorStaticMiddlewareOptions): RequestHandler {
  const roots = options.roots.filter((root) => fs.existsSync(root))
  const imageProxyFallback = options.imageProxyFallback ?? true

  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return next()
    }

    const relativePath = sanitizeWebRelativePath(req.path)
    if (!relativePath) {
      return next()
    }

    const resolved = resolveWebMirrorLocalFilePath(roots, relativePath)
    if (resolved) {
      res.setHeader('Content-Type', contentTypeForPath(resolved))
      res.setHeader('Cache-Control', 'public, max-age=86400')
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('X-Web-Mirror', 'local')
      if (req.method === 'HEAD') {
        return res.end()
      }
      return res.sendFile(path.resolve(resolved))
    }

    if (imageProxyFallback && shouldFallbackToImageProxy(relativePath)) {
      return res.redirect(302, buildImageProxyUrl(relativePath))
    }

    return next()
  }
}
