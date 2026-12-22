import { useSyncExternalStore } from 'react'
import { useMedia } from 'ui/src'
import { useAccount } from 'hooks/useAccount'
import { addMediaQueryListener, removeMediaQueryListener } from 'utils/matchMedia'

// when company menu dropdown transitions to a bottom sheet
export function useIsMobileDrawer(): boolean {
  const media = useMedia()
  return media.sm
}

/**
 * Production Uniswap: disconnected nav includes PreferenceMenu next to Connect/Sign-up,
 * so tabs crowd before shared Tamagui `md` (640). One-off query — not a new global token.
 */
export const DISCONNECTED_TABS_COLLAPSED_MAX_WIDTH_PX = 680

const DISCONNECTED_TABS_COLLAPSED_QUERY = `(max-width: ${DISCONNECTED_TABS_COLLAPSED_MAX_WIDTH_PX}px)`

function subscribeDisconnectedNavCrowded(onChange: () => void): () => void {
  const mediaQuery = window.matchMedia(DISCONNECTED_TABS_COLLAPSED_QUERY)
  addMediaQueryListener(mediaQuery, onChange)
  return () => removeMediaQueryListener(mediaQuery, onChange)
}

function useIsDisconnectedNavCrowded(): boolean {
  return useSyncExternalStore(
    subscribeDisconnectedNavCrowded,
    () => window.matchMedia(DISCONNECTED_TABS_COLLAPSED_QUERY).matches,
    () => false,
  )
}

// When tabs are visible in the top level of nav (not in dropdown)
export function useTabsVisible(): boolean {
  const media = useMedia()
  const account = useAccount()
  const isConnected = Boolean(account.address)
  const isDisconnectedNavCrowded = useIsDisconnectedNavCrowded()

  if (media.md) {
    return false
  }
  return isConnected || !isDisconnectedNavCrowded
}
