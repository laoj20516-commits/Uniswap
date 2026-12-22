/**
 * Satori / `@vercel/og` and Worker-side `fetch` require absolute http(s) URLs for remote assets.
 * GraphQL often returns root-relative paths (`/web/token-logos/…`, `/images/logos/…`).
 */
export function resolveAbsoluteAssetUrl(
  origin: string,
  url: string | undefined | null,
): string | undefined {
  if (url == null) {
    return undefined
  }
  const trimmed = url.trim()
  if (trimmed === '') {
    return undefined
  }

  if (trimmed.startsWith('data:')) {
    return trimmed
  }

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed
  }

  const normalizedOrigin = origin.endsWith('/') ? origin.slice(0, -1) : origin

  if (trimmed.startsWith('//')) {
    try {
      const base = new URL(normalizedOrigin)
      return `${base.protocol}${trimmed}`
    } catch {
      return `https:${trimmed}`
    }
  }

  if (trimmed.startsWith('/')) {
    return `${normalizedOrigin}${trimmed}`
  }

  return trimmed
}
