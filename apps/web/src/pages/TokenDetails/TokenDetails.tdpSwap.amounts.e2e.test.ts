import { expect, test } from 'playwright/fixtures'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import {
  openTokenSelector,
  prepareUniTdpSwapPage,
  selectTokenFromOpenPicker,
} from 'pages/TokenDetails/TokenDetails.tdpSwap.e2e.shared'

test.describe('Token details swapping — amounts', () => {
  test('input amount accept / zero / invalid in one TDP session', async ({ page, graphql }) => {
    await prepareUniTdpSwapPage(page, graphql)
    await openTokenSelector(page, 'input')
    await selectTokenFromOpenPicker(page, 1, 'USDT')

    const input = page.getByTestId(TestID.AmountInputIn)
    await input.clear()
    await input.fill('0.001')
    await expect(input).toHaveValue('0.001')

    await input.clear()
    await input.fill('0.0')
    await expect(input).toHaveValue('0.0')

    await input.clear()
    await input.fill('\\')
    await expect(input).toHaveValue('')
  })

  test('output amount accept / zero in one TDP session', async ({ page, graphql }) => {
    await prepareUniTdpSwapPage(page, graphql)
    const output = page.getByTestId(TestID.AmountInputOut)
    await output.clear()
    await output.fill('0.001')
    await expect(output).toHaveValue('0.001')

    await output.clear()
    await output.fill('0.0')
    await expect(output).toHaveValue('0.0')
  })
})
