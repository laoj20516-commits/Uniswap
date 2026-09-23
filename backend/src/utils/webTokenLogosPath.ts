import {
  LEGACY_PUBLIC_WEB_TOKEN_LOGOS_DIR,
  PUBLIC_WEB_TOKEN_ICONS_S3_DIR,
  WEB_TOKEN_ICONS_S3_EVM_ADDRESS_FILE_RE,
  WEB_TOKEN_LOGOS_CHAIN_ADDRESS_FILE_RE,
} from 'utilities/src/tokens/tokenLogoUrl.js'

/** Legacy root-relative prefix (`/web/token-logos/`). */
export const WEB_TOKEN_LOGOS_PATH_PREFIX = `${LEGACY_PUBLIC_WEB_TOKEN_LOGOS_DIR}/` as const

/** S3 token-icons mirror prefix (`/web/token-icons.s3.amazonaws.com/`). */
export const WEB_TOKEN_ICONS_S3_PATH_PREFIX = `${PUBLIC_WEB_TOKEN_ICONS_S3_DIR}/` as const

/**
 * Match `{@link LEGACY_PUBLIC_WEB_TOKEN_LOGOS_DIR}/{chainId}_{0x40}.{ext}` on a bare path or on the **pathname** of an absolute URL.
 */
export function matchWebTokenLogosConventionPath(decodedUrl: string): RegExpMatchArray | null {
  const t = decodedUrl.trim()
  let pathForMatch = t
  if (t.startsWith('http://') || t.startsWith('https://')) {
    try {
      pathForMatch = new URL(t).pathname
    } catch {
      return null
    }
  }
  return pathForMatch.match(WEB_TOKEN_LOGOS_CHAIN_ADDRESS_FILE_RE)
}

/**
 * Match `{@link PUBLIC_WEB_TOKEN_ICONS_S3_DIR}/{0x40}.{ext}` (S3 EVM address key mirror).
 */
export function matchWebTokenIconsS3MirrorAddressPath(decodedUrl: string): RegExpMatchArray | null {
  const t = decodedUrl.trim()
  let pathForMatch = t
  if (t.startsWith('http://') || t.startsWith('https://')) {
    try {
      pathForMatch = new URL(t).pathname
    } catch {
      return null
    }
  }
  return pathForMatch.match(WEB_TOKEN_ICONS_S3_EVM_ADDRESS_FILE_RE)
}
