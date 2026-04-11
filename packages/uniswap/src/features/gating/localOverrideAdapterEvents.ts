/** Dispatched on `window` after LocalOverrideAdapter mutates (web DevFlags sync). */
export const LOCAL_STATSIG_OVERRIDES_CHANGED_EVENT = 'uniswap:local-statsig-overrides-changed'

export function notifyLocalStatsigOverridesChanged(): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') {
    return
  }
  window.dispatchEvent(new CustomEvent(LOCAL_STATSIG_OVERRIDES_CHANGED_EVENT))
}
