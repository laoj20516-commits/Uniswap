import type { Page } from '@playwright/test'

/** Spore `neutral1` resolved on web for dark / light Tamagui themes. */
export const SPORE_NEUTRAL1_DARK_RGB = 'rgb(255, 255, 255)'
export const SPORE_NEUTRAL1_LIGHT_RGB = 'rgb(19, 19, 19)'

/** Cypress `visitSwapWithColorTheme` / wallet-dropdown color-theme parity. */
export async function stubPrefersColorScheme(page: Page, prefersDark: boolean): Promise<void> {
  await page.addInitScript((dark) => {
    const nativeMatchMedia = window.matchMedia.bind(window)
    window.matchMedia = (query: string) => {
      if (query === '(prefers-color-scheme: dark)') {
        const noop = (): void => undefined
        return {
          matches: dark,
          media: query,
          onchange: null,
          addEventListener: noop,
          removeEventListener: noop,
          addListener: noop,
          removeListener: noop,
          dispatchEvent: () => false,
        } as MediaQueryList
      }
      return nativeMatchMedia(query)
    }
  }, prefersDark)
}

/** Settings slide-out title next to `wallet-back` (SlideOutMenu header). */
export function walletSettingsTitleLocator(page: Page) {
  return page.locator('[data-testid="wallet-back"]').locator('..').locator('> *').nth(1)
}
