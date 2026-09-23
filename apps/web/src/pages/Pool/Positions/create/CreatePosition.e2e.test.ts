import { testWithAnvil as test } from 'playwright/fixtures'
import { POSITION_CREATE_E2E_DESCRIBE_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  createEthUsdtCustomRangePosition,
  createEthUsdtFullRangePosition,
} from 'pages/Pool/Positions/create/createPositionE2e'

test.describe('Create position', () => {
  test.describe.configure({ timeout: POSITION_CREATE_E2E_DESCRIBE_TIMEOUT_MS })

  test('Create position with full range', async ({ page, anvil, graphql }) => {
    await createEthUsdtFullRangePosition(page, anvil, graphql)
  })

  test('Create position with custom range', async ({ page, anvil, graphql }) => {
    await createEthUsdtCustomRangePosition(page, anvil, graphql)
  })
})
