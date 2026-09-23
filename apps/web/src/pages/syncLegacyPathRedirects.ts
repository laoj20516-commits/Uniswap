const VOTE_SITE_URL = 'https://vote.uniswapfoundation.org'

// Same-origin bookmark redirects that must run before React/Statsig gates mount.
//  Keep in sync with `public/legacy-path-redirect.js` (loaded from index.html). 
const EXACT_PATH_REDIRECTS: Readonly<Record<string, string>> = {
  '/pool': '/positions',
  '/pools': '/positions',
  '/tokens': '/explore/tokens',
  '/create-proposal': VOTE_SITE_URL,
}

/**
 * Synchronous redirects for legacy bookmark paths (production + E2E).
 * React Router `<Navigate>` still handles parameterized legacy URLs after hydration.
 */
export function applySyncLegacyPathRedirects(): void {
  if (typeof window === 'undefined') {
    return
  }

  const { pathname, search, origin } = window.location
  const target = EXACT_PATH_REDIRECTS[pathname]
  if (!target) {
    return
  }

  if (target.startsWith('http://') || target.startsWith('https://')) {
    window.location.replace(target)
    return
  }

  window.location.replace(`${origin}${target}${search}`)
}
