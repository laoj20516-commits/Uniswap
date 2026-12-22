import type { Page } from '@playwright/test'
import { expect } from 'playwright/fixtures'
import { TDP_E2E_REDIRECT_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'

/** Stable explore pathname after TokenDetails not-found redirect (query params are stripped). */
function explorePathname(url: string): string {
  return new URL(url).pathname.replace(/\/$/, '') || '/'
}

/**
 * Token TDP not-found: redirect to `/explore`, open TokenNotFound modal, strip `?result=not-found`.
 * Do not assert transient query URL — Explore clears params after dispatching the modal.
 */
export async function expectTokenNotFoundExploreModal(page: Page): Promise<void> {
  await expect(async () => {
    expect(explorePathname(page.url())).toBe('/explore')
  }).toPass({ timeout: TDP_E2E_REDIRECT_TIMEOUT_MS })

  await expect(page.getByText('Token not found', { exact: true })).toBeVisible({
    timeout: TDP_E2E_REDIRECT_TIMEOUT_MS,
  })
  await expect(page.getByText(/find any information for this token/i)).toBeVisible({
    timeout: TDP_E2E_REDIRECT_TIMEOUT_MS,
  })
}
