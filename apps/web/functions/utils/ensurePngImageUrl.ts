/**
 * Converts WebP image URLs to PNG for Satori/ImageResponse compatibility.
 *
 * Satori (@vercel/og) does not support WebP images as of v0.18.3:
 * https://github.com/vercel/satori/issues/273
 *
 * When a WebP URL is detected, we use an image proxy to return PNG format.
 * TODO: remove this workaround once @vercel/og supports WebP (PR vercel/satori#622).
 */

const WEBP_PROXY_BASE = 'https://wsrv.nl/'

/**
 * Returns a Satori-compatible image URL. If the URL points to a WebP image,
 * returns a proxy URL that serves PNG. Otherwise returns the original URL.
 */
export function ensurePngImageUrl(url: string | undefined): string | undefined {
  if (!url) return undefined
  if (!url.includes('.webp')) return url

  const proxyUrl = new URL(WEBP_PROXY_BASE)
  proxyUrl.searchParams.set('url', url)
  proxyUrl.searchParams.set('output', 'png')
  return proxyUrl.toString()
}
