import { WETH_ADDRESS } from '@uniswap/universal-router-sdk'
import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { installSwapWalletRpcMonitor } from 'playwright/fixtures/walletRpcMonitor'
import {
  confirmInterfaceWrapFromForm,
  fillSwapInputAmount,
  gotoSwapPage,
} from 'pages/Swap/swapExecutionE2e'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { assume0xAddress } from 'utils/wagmi'
import { parseEther } from 'viem'

const ETH_TO_WETH_PATH = `/swap?inputCurrency=ETH&outputCurrency=${WETH_ADDRESS(UniverseChainId.Mainnet)}`
const WETH_TO_ETH_PATH = `/swap?inputCurrency=${WETH_ADDRESS(UniverseChainId.Mainnet)}&outputCurrency=ETH`

test.describe('Wrap', () => {
  test('should wrap ETH', async ({ page, anvil }) => {
    const wethAddress = assume0xAddress(WETH_ADDRESS(UniverseChainId.Mainnet))
    const wethBefore = await anvil.getErc20Balance(wethAddress)
    const ethBefore = await anvil.getBalance({ address: TEST_WALLET_ADDRESS })

    await gotoSwapPage(page, ETH_TO_WETH_PATH, anvil)
    // Interface wrap executes from the form CTA (INTERFACE_WRAP) — no "Wrap ETH" review modal.
    await fillSwapInputAmount(page, '0.01', { waitForQuote: false })
    await confirmInterfaceWrapFromForm(page, anvil, {
      formCta: /^Wrap$/i,
      walletRpcMonitor: await installSwapWalletRpcMonitor(page),
    })

    const wethAfter = await anvil.getErc20Balance(wethAddress)
    const ethAfter = await anvil.getBalance({ address: TEST_WALLET_ADDRESS })
    expect(wethAfter - wethBefore).toBe(parseEther('0.01'))
    expect(ethAfter).toBeLessThan(ethBefore)
  })

  test('should unwrap WETH', async ({ page, anvil }) => {
    const wethAddress = assume0xAddress(WETH_ADDRESS(UniverseChainId.Mainnet))
    const wethBefore = await anvil.getErc20Balance(wethAddress)
    expect(wethBefore).toBeGreaterThanOrEqual(parseEther('0.01'))

    await gotoSwapPage(page, WETH_TO_ETH_PATH, anvil, { requireEthBalanceText: false })
    await fillSwapInputAmount(page, '0.01', { waitForQuote: false })
    await confirmInterfaceWrapFromForm(page, anvil, {
      formCta: /^Unwrap$/i,
      walletRpcMonitor: await installSwapWalletRpcMonitor(page),
    })

    const wethAfter = await anvil.getErc20Balance(wethAddress)
    expect(wethBefore - wethAfter).toBe(parseEther('0.01'))
  })
})
