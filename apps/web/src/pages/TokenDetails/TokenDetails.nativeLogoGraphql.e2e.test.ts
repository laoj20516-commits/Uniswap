import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import {
  TDP_E2E_DESCRIBE_TIMEOUT_MS,
  TDP_E2E_PAGE_READY_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import {
  assertNormalizedNativeEthLogo,
  attachConsoleErrorCollector,
  expectNoUniversalImageBareSymbolError,
  stubNativeEthBareSymbolLogoGraphql,
} from 'playwright/utils/tokenLogoGraphqlE2e'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Token Details — native ETH logo (GraphQL)', () => {
  test.describe.configure({ timeout: TDP_E2E_DESCRIBE_TIMEOUT_MS })

  test('should normalize bare symbol logoUrl from TokenWeb / Token GraphQL', async ({
    page,
    graphql,
  }) => {
    const consoleErrors = attachConsoleErrorCollector(page)

    await stubNativeEthBareSymbolLogoGraphql(graphql)
    await page.goto(withEagerlyConnectDisabled('/explore/tokens/ethereum/NATIVE'), {
      waitUntil: 'domcontentloaded',
    })

    await expect(page.getByTestId(TestID.TokenDetailsHeaderText)).toContainText('Ethereum', {
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })

    await assertNormalizedNativeEthLogo(page.getByTestId(TestID.TokenInfoContainer), {
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    expectNoUniversalImageBareSymbolError(consoleErrors)
  })
})
