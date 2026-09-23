import { test } from 'playwright/fixtures'
import { expectRedirectAfterGoto } from 'pages/Redirects.e2e.shared'

test.describe('Legacy Pool Redirects', () => {
  test('should redirect /pool to /positions', async ({ page }) => {
    await expectRedirectAfterGoto(page, '/pool', /\/positions/)
  })

  test('should redirect /pool/:tokenId with chain param', async ({ page }) => {
    await expectRedirectAfterGoto(page, '/pool/123?chain=mainnet', /\/positions\/v3\/ethereum\/123/)
  })

  test('should redirect add v2 liquidity to positions create page', async ({ page }) => {
    await expectRedirectAfterGoto(
      page,
      '/add/v2/0x318400242bFdE3B20F49237a9490b8eBB6bdB761/ETH',
      /\/positions\/create\/v2\?currencyA=0x318400242bFdE3B20F49237a9490b8eBB6bdB761&currencyB=ETH/,
    )
  })

  test('should redirect add v3 liquidity to positions create page', async ({ page }) => {
    await expectRedirectAfterGoto(
      page,
      '/add/0x318400242bFdE3B20F49237a9490b8eBB6bdB761/ETH',
      /\/positions\/create\/v3\?currencyA=0x318400242bFdE3B20F49237a9490b8eBB6bdB761&currencyB=ETH/,
    )
  })

  test('should redirect /add/ETH to positions create page', async ({ page }) => {
    await expectRedirectAfterGoto(page, '/add/ETH', /\/positions\/create\/v3\?currencyA=ETH/)
  })

  test('should redirect remove v2 liquidity to positions page', async ({ page }) => {
    await expectRedirectAfterGoto(
      page,
      '/remove/v2/0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599/0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
      /\/positions\/v2\/ethereum\/0xBb2b8038a1640196FbE3e38816F3e67Cba72D940/,
    )
  })

  test('should redirect remove v3 liquidity to positions page', async ({ page }) => {
    await expectRedirectAfterGoto(page, '/remove/825708', /\/positions\/v3\/ethereum\/825708/)
  })
})
