/** Some backends still return this legacy path as a generic logo; skip loading it (use initials fallback). */
const LEGACY_PLACEHOLDER_LOGO_PATH = '/web/token-logos/logo.png'

export function normalizeTokenLogoUrl(url: string | undefined | null): string | undefined {
  if (!url?.trim()) {
    return undefined
  }
  const t = url.trim()
  try {
    const pathname = new URL(t, 'http://placeholder.local').pathname
    if (pathname === LEGACY_PLACEHOLDER_LOGO_PATH || pathname.endsWith(LEGACY_PLACEHOLDER_LOGO_PATH)) {
      return undefined
    }
  } catch {
    if (t === LEGACY_PLACEHOLDER_LOGO_PATH) {
      return undefined
    }
  }
  return t
}
