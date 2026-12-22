import { expect, testWithAnvil as test } from 'playwright/fixtures/testWithAnvil'
import { SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  executeSendFlow,
  getSendAmountInput,
  getSendRecipientInput,
} from 'pages/Swap/Send/sendE2e'
import { USDT } from 'uniswap/src/constants/tokens'
import { assume0xAddress } from 'utils/wagmi'
import { parseUnits } from 'viem'

const SEND_UI_TIMEOUT_MS = SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS

test.describe('Send form — on-chain execution', () => {
  test.describe.configure({ timeout: SEND_UI_TIMEOUT_MS * 2 })

  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  test('sends ETH on Anvil and decreases wallet balance', async ({ page, anvil }) => {
    const rpcMonitor = await executeSendFlow(page, anvil)
    const methods = rpcMonitor.methods
    expect(methods).toContain('eth_sendTransaction')
    rpcMonitor.dispose()
  })

  test('sends ERC-20 on Anvil and decreases wallet token balance', async ({ page, anvil }) => {
    const usdtAddress = assume0xAddress(USDT.address)
    await anvil.setErc20Balance(usdtAddress, parseUnits('1000', 6))

    const rpcMonitor = await executeSendFlow(page, anvil, {
      sendPath: `/send?inputCurrency=${USDT.address}`,
      amount: '10',
      erc20Address: usdtAddress,
    })
    expect(rpcMonitor.methods).toContain('eth_sendTransaction')
    rpcMonitor.dispose()
  })

  test('recipient field clears after successful send', async ({ page, anvil }) => {
    const rpcMonitor = await executeSendFlow(page, anvil, { amount: '0.001' })
    rpcMonitor.dispose()

    await expect(getSendRecipientInput(page)).toHaveValue('', {
      timeout: SEND_UI_TIMEOUT_MS,
    })
    await expect(getSendAmountInput(page)).toHaveValue('')
  })
})
