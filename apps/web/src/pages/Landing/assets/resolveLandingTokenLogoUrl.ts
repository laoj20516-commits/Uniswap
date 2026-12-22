import {
  assetsCoingeckoHttpsToWebMirrorPath,
  coinImagesCoingeckoHttpsToWebMirrorPath,
  rawGithubHttpsToWebMirrorPath,
} from 'utilities/src/format/webMirrorPath'

function isRemoteHttpUrl(url: string): boolean {
  return url.startsWith('http://') || url.startsWith('https://')
}

function isSeadnLogoUrl(url: string): boolean {
  try {
    return new URL(url).hostname.includes('seadn.io')
  } catch {
    return url.includes('seadn.io')
  }
}

/**
 * Landing TokenCloud logos: avoid direct browser fetches to blocked CDNs (i.seadn.io → ERR_CONNECTION_CLOSED).
 * - OpenSea CDN → `/api/image-proxy` (backend serves `landing-assets` when CDN unreachable)
 * - GitHub / CoinGecko → `/web/…` static mirror (setupProxy + public/web)
 */
export function resolveLandingTokenLogoUrl(logoUrl: string): string {
  if (!logoUrl || !isRemoteHttpUrl(logoUrl)) {
    return logoUrl
  }

  if (isSeadnLogoUrl(logoUrl)) {
    return `/api/image-proxy?url=${encodeURIComponent(logoUrl)}`
  }

  return (
    rawGithubHttpsToWebMirrorPath(logoUrl) ??
    coinImagesCoingeckoHttpsToWebMirrorPath(logoUrl) ??
    assetsCoingeckoHttpsToWebMirrorPath(logoUrl) ??
    logoUrl
  )
}
