import { breakpoints } from 'ui/src/theme/breakpoints'
import { media } from 'ui/src/theme/media'

/**
 * Drive Tamagui `useMedia().sm` in jsdom using the same numeric threshold as `ui/src/theme/media.ts`.
 */
export function installMatchMediaForMaxWidth(maxWidthPx: number, matches: boolean): () => void {
  const previous = window.matchMedia

  window.matchMedia = (query: string): MediaQueryList => {
    const normalized = query.replace(/\s/g, '')
    const needle = `max-width:${maxWidthPx}px`
    const matchesQuery = matches && normalized.includes(needle)

    return {
      matches: matchesQuery,
      media: query,
      onchange: null,
      addListener: (): void => undefined,
      removeListener: (): void => undefined,
      addEventListener: (): void => undefined,
      removeEventListener: (): void => undefined,
      dispatchEvent: (): boolean => false,
    }
  }

  return () => {
    window.matchMedia = previous
  }
}

/** Narrow viewport: `media.sm` / `useMedia().sm` (MOB-2526 sheet branch on interface). */
export function installNarrowViewportForTamaguiSm(): () => void {
  if (media.sm.maxWidth !== breakpoints.sm) {
    throw new Error(
      'media.sm must stay aligned with breakpoints.sm for web modal integration tests',
    )
  }
  return installMatchMediaForMaxWidth(breakpoints.sm, true)
}
