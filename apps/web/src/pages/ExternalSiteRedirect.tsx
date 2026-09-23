import { useLayoutEffect } from 'react'

/**
 * Client-side redirect to an external origin. Uses layout effect so navigation starts
 * as soon as the route mounts (before paint), which keeps E2E `toHaveURL` checks reliable.
 */
export function ExternalSiteRedirect({ href }: { href: string }): null {
  useLayoutEffect(() => {
    window.location.replace(href)
  }, [href])

  return null
}
