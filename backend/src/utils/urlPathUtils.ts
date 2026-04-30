import path from 'path'

/**
 * URL to local path utilities for token logos.
 * Converts remote URLs to deterministic local file paths for offline/cached assets.
 *
 * Example:
 *   https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xa0b8.../logo.png
 *   → baseDir/raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xa0b8.../logo.png
 *
 * Uses host + pathname (strips protocol, query, hash).
 */

/** Windows 非法文件名字符，替换为 _ */
const INVALID_FILENAME_CHARS = /[*?<>|:"\\]/g

/**
 * Sanitize path segment for Windows (removes * ? < > | : " \ from filenames)
 */
function sanitizePathSegment(segment: string): string {
  return segment.replace(INVALID_FILENAME_CHARS, '_')
}

/**
 * Convert a remote URL to a local file path.
 * Strips protocol, uses host + pathname as the relative path under baseDir.
 * Sanitizes path to avoid Windows-invalid chars (* ? < > | : " \)
 *
 * @param url - Full URL (http, https, or ipfs)
 * @param baseDir - Base directory (e.g. backend/src/web or apps/web/public/web)
 * @returns Full absolute path: baseDir/host/pathname (pathname without leading slash)
 */
export function urlToLocalPath(url: string, baseDir: string): string {
  if (!url || typeof url !== 'string') {return ''}

  // IPFS: convert to gateway URL first for path derivation
  let normalized = url.trim()
  if (normalized.startsWith('ipfs://')) {
    // ipfs://Qm... or ipfs://ipfs/Qm... -> use ipfs.io/ipfs/Qm... as canonical path
    const hash = normalized.replace(/^ipfs:\/\/?(?:ipfs\/)?/, '')
    normalized = `https://ipfs.io/ipfs/${hash}`
  }

  try {
    const u = new URL(normalized)
    const pathPart = u.pathname.startsWith('/') ? u.pathname.slice(1) : u.pathname
    // Sanitize each segment for Windows (e.g. 1*T5u1... -> 1_T5u1...)
    const sanitized = pathPart
      .split('/')
      .map(sanitizePathSegment)
      .join('/')
    const relativePath = `${sanitizePathSegment(u.host)}${sanitized ? '/' + sanitized : ''}`
    return path.join(baseDir, relativePath)
  } catch {
    return ''
  }
}

/**
 * Convert ipfs:// URL to https gateway URL for fetching (axios does not support ipfs://)
 */
export function ipfsToFetchUrl(ipfsUrl: string): string | null {
  if (!ipfsUrl || !ipfsUrl.startsWith('ipfs://')) {return null}
  try {
    const hash = ipfsUrl.replace(/^ipfs:\/\/?(?:ipfs\/)?/, '')
    const base = process.env.IPFS_GATEWAY_URL || 'https://ipfs.io'
    return `${base.replace(/\/+$/, '')}/ipfs/${hash}`
  } catch {
    return null
  }
}
