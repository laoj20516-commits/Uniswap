import type { Page } from '@playwright/test'
import { outageBannerCloseTestIds } from 'components/Banner/Outage/outageBannerTestIds'

export type OutageBannerCloseVariant = keyof typeof outageBannerCloseTestIds

/**
 * Preferred locator for the outage close control (matches app `data-testid-close`).
 *
 * @example
 * await outageBannerCloseLocator(page, 'uniswap').click()
 */
export function outageBannerCloseLocator(page: Page, variant: OutageBannerCloseVariant = 'uniswap') {
  return page.locator(`[data-testid-close="${outageBannerCloseTestIds[variant].close}"]`)
}

/** Legacy suites that still target `data-testid` only. */
export function outageBannerCloseLegacyLocator(page: Page, variant: OutageBannerCloseVariant = 'uniswap') {
  return page.locator(`[data-testid="${outageBannerCloseTestIds[variant].legacy}"]`)
}
