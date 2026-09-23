import { test } from 'playwright/fixtures'
import { expectRedirectAfterGoto } from 'pages/Redirects.e2e.shared'

test.describe('RedirectExplore', () => {
  test('should redirect from /tokens/ to /explore', async ({ page }) => {
    await expectRedirectAfterGoto(page, '/tokens', /\/explore/)
    await expectRedirectAfterGoto(page, '/tokens/ethereum', /\/explore\/tokens\/ethereum/)
    await expectRedirectAfterGoto(
      page,
      '/tokens/optimism/NATIVE',
      /\/explore\/tokens\/optimism\/NATIVE/,
    )
  })
})
