import { useSyncExternalStore } from 'react'
import { addMediaQueryListener, removeMediaQueryListener } from 'utils/matchMedia'

/**
 * Production Uniswap (`apps/web` upstream): inline nav search is visible only at/above this
 * width. Wider than shared Tamagui `xxl`/`xxxl` so the bar collapses before nav crowding
 * (e.g. Launches Beta pill). Do not substitute `media.xl` (1024) — that is a local defect.
 */
export const SEARCH_BAR_VISIBLE_MIN_WIDTH_PX = 1560

const SEARCH_BAR_VISIBLE_QUERY = `(min-width: ${SEARCH_BAR_VISIBLE_MIN_WIDTH_PX}px)`

function subscribe(onChange: () => void): () => void {
  const mediaQuery = window.matchMedia(SEARCH_BAR_VISIBLE_QUERY)
  addMediaQueryListener(mediaQuery, onChange)
  return () => removeMediaQueryListener(mediaQuery, onChange)
}

export function useIsSearchBarVisible(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(SEARCH_BAR_VISIBLE_QUERY).matches,
    () => true,
  )
}
