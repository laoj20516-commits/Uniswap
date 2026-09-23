import type { Locator } from '@playwright/test'
import { E2E_DOM_CLICK_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'

/**
 * Reliable click for Tamagui `TouchableArea` (needs pointer events, not `element.click()`)
 * and react-feather SVG icons (no `.click()` on SVG nodes).
 */
export async function domClick(locator: Locator): Promise<void> {
  await locator.scrollIntoViewIfNeeded().catch(() => undefined)
  await locator.click({ force: true, timeout: E2E_DOM_CLICK_TIMEOUT_MS })
}
