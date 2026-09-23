import type { Page } from '@playwright/test'

/**
 * Marks the browser context so {@link isPlaywrightEnv} / DevFlags test branches activate.
 * Pairs with `Window.__playwright__binding__` declared in `utilities/src/index.ts`.
 */
export async function addPlaywrightBindingInitScript(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.__playwright__binding__ = true
  })
}
