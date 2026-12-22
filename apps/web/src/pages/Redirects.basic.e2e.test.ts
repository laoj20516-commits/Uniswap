import { test } from 'playwright/fixtures'
import { expectRedirectAfterGoto } from 'pages/Redirects.e2e.shared'

test.describe('Redirects', () => {
  test('should redirect to vote site when visiting /create-proposal', async ({ page }) => {
    await expectRedirectAfterGoto(page, '/create-proposal', /vote\.uniswapfoundation\.org/, {
      external: true,
    })
  })

  test('should redirect to /not-found when visiting nonexistent url', async ({ page }) => {
    await expectRedirectAfterGoto(page, '/none-exist-url', /\/not-found/)
  })
})
