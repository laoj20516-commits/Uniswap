/**
 * PR smoke: one browser page per worker (shared across App + Pool smoketest files on Windows worker=1).
 * Avoids cold full reload + duplicate Statsig bootstrap between serial specs.
 */
import type { Page } from '@playwright/test'
import { addPlaywrightBindingInitScript } from 'utilities/src/environment/playwrightBinding'
import { test as graphqlTest } from 'playwright/fixtures/graphql'

export const smokeTest = graphqlTest.extend<object, { smokePage: Page }>({
  smokePage: [
    async ({ browser }, use) => {
      const context = await browser.newContext()
      const page = await context.newPage()
      await addPlaywrightBindingInitScript(page)
      await use(page)
      await context.close()
    },
    { scope: 'worker' },
  ],
})
