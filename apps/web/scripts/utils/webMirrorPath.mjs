/**
 * Mirror path resolution aligned with `packages/utilities/src/format/webMirrorPath.ts`.
 * Used by token-list / Cypress / dev-log logo download scripts.
 */

export const PUBLIC_WEB_ROOT_PATH_PREFIX = '/web/'

const INVALID_FILENAME_CHARS = /[*?<>|:"\\]/g

export const HOSTS_ALLOWED = new Set([
  'raw.githubusercontent.com',
  'coin-images.coingecko.com',
  'assets.coingecko.com',
  'static.coingecko.com',
  'i.seadn.io',
  'c.neevacdn.net',
  'openseauserdata.com',
  'images-currency.meld.io',
  'images-country.meld.io',
  'token-icons.s3.amazonaws.com',
  'didcmo2jyrnku.cloudfront.net',
  'app.uniswap.org',
  '464911102-files.gitbook.io',
  'etherscan.io',
  'ethereum-optimism.github.io',
  'dynamic-assets.coinbase.com',
  'cryptologos.cc',
  'ipfs.io',
])

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'ico'])

function sanitizePathSegment(segment) {
  return segment.replace(INVALID_FILENAME_CHARS, '_')
}

function hasParentDirTraversal(relativePath) {
  return relativePath.split('/').some((s) => s === '..')
}

export function isUnsafePublicWebMirrorRelativePath(rel) {
  return !rel || rel.includes('..')
}

function relativePathUnderWebMount(pathAfterWeb) {
  const normalized = pathAfterWeb.replace(/^\/+/, '')
  if (!normalized) {
    return null
  }
  if (hasParentDirTraversal(normalized)) {
    return null
  }
  const sanitized = normalized.split('/').map(sanitizePathSegment).join('/')
  return sanitized || null
}

/**
 * @param {string} input logoURI or https URL
 * @returns {string | null} path under `public/web`, e.g. `assets.coingecko.com/coins/.../x.png`
 */
export function resolveWebMirrorFilesystemRelativePath(input) {
  const trimmed = String(input).trim()
  if (!trimmed) {
    return null
  }

  if (trimmed.startsWith(PUBLIC_WEB_ROOT_PATH_PREFIX)) {
    return relativePathUnderWebMount(trimmed.slice(PUBLIC_WEB_ROOT_PATH_PREFIX.length))
  }

  let normalized = trimmed
  if (normalized.startsWith('ipfs://')) {
    const hash = normalized.replace(/^ipfs:\/\/?(?:ipfs\/)?/, '')
    normalized = `https://ipfs.io/ipfs/${hash}`
  }
  if (normalized.startsWith('//')) {
    normalized = `https:${normalized}`
  }

  if (!normalized.startsWith('http://') && !normalized.startsWith('https://')) {
    return null
  }

  try {
    const u = new URL(normalized)
    if (u.pathname.startsWith(PUBLIC_WEB_ROOT_PATH_PREFIX)) {
      return relativePathUnderWebMount(u.pathname.slice(PUBLIC_WEB_ROOT_PATH_PREFIX.length))
    }
    const pathPart = u.pathname.startsWith('/') ? u.pathname.slice(1) : u.pathname
    const sanitized = pathPart.split('/').map(sanitizePathSegment).join('/')
    const host = sanitizePathSegment(u.hostname)
    if (!host) {
      return null
    }
    if (hasParentDirTraversal(sanitized)) {
      return null
    }
    return sanitized ? `${host}/${sanitized}` : host
  } catch {
    return null
  }
}

export function pathnameExtensionLower(urlStr) {
  try {
    const p = new URL(urlStr).pathname.toLowerCase()
    const m = p.match(/\.([a-z0-9]+)$/)
    return m ? m[1] : ''
  } catch {
    return ''
  }
}

export function shouldDownloadLogoUri(logoUri, includeNonImages = false) {
  const trimmed = String(logoUri).trim()
  if (!trimmed) {
    return false
  }
  const rel = resolveWebMirrorFilesystemRelativePath(trimmed)
  if (!rel) {
    return false
  }
  const host = rel.split('/')[0]?.toLowerCase()
  if (!host || !HOSTS_ALLOWED.has(host)) {
    return false
  }
  if (includeNonImages) {
    return true
  }
  const ext = pathnameExtensionLower(trimmed.startsWith('http') ? trimmed : `https://${rel}`)
  if (!ext) {
    return host === 'ipfs.io'
  }
  return IMAGE_EXT.has(ext)
}

/**
 * @param {string} logoUri
 * @returns {{ rel: string, tryUrls: string[] } | null}
 */
export function mirrorJobFromLogoUri(logoUri) {
  const trimmed = String(logoUri).trim()
  if (!shouldDownloadLogoUri(trimmed)) {
    return null
  }
  const rel = resolveWebMirrorFilesystemRelativePath(trimmed)
  if (!rel || isUnsafePublicWebMirrorRelativePath(rel)) {
    return null
  }
  const tryUrls = []
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    tryUrls.push(trimmed)
  } else if (trimmed.startsWith('ipfs://')) {
    tryUrls.push(`https://ipfs.io/ipfs/${trimmed.replace(/^ipfs:\/\/?(?:ipfs\/)?/, '')}`)
  }
  tryUrls.push(`https://${rel}`)
  return { rel, tryUrls: [...new Set(tryUrls)] }
}
