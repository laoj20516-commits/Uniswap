/** Shared redirect E2E helpers (split files for parallel workers). */

import { expect, type Page } from 'playwright/fixtures'
import { waitForPlaywrightE2eStackReady } from 'playwright/fixtures/e2eStackHealth'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import {
  E2E_DEV_STACK_RECOMPILE_TIMEOUT_MS,
  REDIRECT_E2E_URL_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'

const REDIRECT_GOTO_OPTIONS = { waitUntil: 'domcontentloaded' as const }
/** Pre-bundle `location.replace` to an external origin aborts the first navigation before DOMContentLoaded. */
const REDIRECT_EXTERNAL_GOTO_OPTIONS = { waitUntil: 'commit' as const }

/**
 * Production path: hit the legacy URL directly after stack readiness.
 * Do not warm `/swap` first — that double-nav is not a user redirect closed loop.
 */
export async function expectRedirectAfterGoto(
  page: Page,
  path: string,
  urlPattern: RegExp,
  options?: { external?: boolean },
): Promise<void> {
  const gotoOptions = options?.external ? REDIRECT_EXTERNAL_GOTO_OPTIONS : REDIRECT_GOTO_OPTIONS
  await waitForPlaywrightE2eStackReady(page, E2E_DEV_STACK_RECOMPILE_TIMEOUT_MS)
  await page.goto(withEagerlyConnectDisabled(path), gotoOptions)
  await expect(page).toHaveURL(urlPattern, { timeout: REDIRECT_E2E_URL_TIMEOUT_MS })
}
