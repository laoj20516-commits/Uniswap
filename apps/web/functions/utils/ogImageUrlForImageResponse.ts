import { resolveAbsoluteAssetUrl } from './resolveAbsoluteAssetUrl'

/**
 * `@vercel/og` / Satori embed remote images in SVG then rasterize; **WebP is still unsupported** end-to-end
 * (see https://github.com/vercel/satori/issues/273 — upstream PR https://github.com/vercel/satori/pull/622 remains open).
 * Passing a WebP URL can yield blank output or runtime errors during render.
 *
 * Returns the URL when it is likely safe for `ImageResponse`; otherwise `undefined` so callers use placeholders.
 */
export function ogImageUrlForImageResponse(imageUrl: string | undefined | null): string | undefined {
  if (imageUrl == null) {
    return undefined
  }
  const trimmed = imageUrl.trim()
  if (trimmed === '') {
    return undefined
  }
  if (urlLooksLikeWebp(trimmed)) {
    return undefined
  }
  return trimmed
}

function urlLooksLikeWebp(url: string): boolean {
  const lower = url.toLowerCase()

  let pathname = ''
  try {
    pathname = new URL(url).pathname
  } catch {
    pathname = url.split(/[?#]/)[0] ?? ''
  }

  if (/\.webp(?:[/?#]|$)/i.test(pathname)) {
    return true
  }

  if (/[?&]format=webp(?:&|$|#)/i.test(lower)) {
    return true
  }
  if (/[?&]fm=webp(?:&|$|#)/i.test(lower)) {
    return true
  }
  if (/[?&]f=webp(?:&|$|#)/i.test(lower)) {
    return true
  }

  return false
}

/** Root-relative GraphQL logo paths → absolute origin, then WebP-safe filter for Satori. */
export function resolveOgImageUrlForImageResponse(
  origin: string,
  imageUrl: string | undefined | null,
): string | undefined {
  return ogImageUrlForImageResponse(resolveAbsoluteAssetUrl(origin, imageUrl))
}
