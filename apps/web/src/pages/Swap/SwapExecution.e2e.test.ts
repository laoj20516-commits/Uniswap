import { WETH_ADDRESS } from '@uniswap/universal-router-sdk'
import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { SWAP_EXECUTION_DESCRIBE_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { stubTradingApiEndpoint } from 'playwright/fixtures/tradingApi'
import { installSwapWalletRpcMonitor } from 'playwright/fixtures/walletRpcMonitor'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import {
  confirmInterfaceWrapFromForm,
  confirmSwapReview,
  expectSwapFormReadyAfterSuccess,
  fillSwapInputAmount,
  gotoSwapPage,
  openSwapReviewFromForm,
} from 'pages/Swap/swapExecutionE2e'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { assume0xAddress } from 'utils/wagmi'
import { parseEther } from 'viem'

const ETH_TO_USDC_SWAP_PATH = `/swap?inputCurrency=ETH&outputCurrency=${USDC_MAINNET.address}`
const ETH_TO_WETH_PATH = `/swap?inputCurrency=ETH&outputCurrency=${WETH_ADDRESS(UniverseChainId.Mainnet)}`
const WETH_TO_ETH_PATH = `/swap?inputCurrency=${WETH_ADDRESS(UniverseChainId.Mainnet)}&outputCurrency=ETH`

test.describe('Swap execution (Review → sign → form)', () => {
  test.describe.configure({ mode: 'serial', timeout: SWAP_EXECUTION_DESCRIBE_TIMEOUT_MS })

  test('swap ETH to USDC returns to form after review confirm', async ({ page, anvil }) => {
    await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.quote)
    await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.swap)
    await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.swap7702)
    const walletRpcMonitor = await installSwapWalletRpcMonitor(page)

    await gotoSwapPage(page, ETH_TO_USDC_SWAP_PATH, anvil)

    const ethBefore = await anvil.getBalance({ address: TEST_WALLET_ADDRESS })

    await fillSwapInputAmount(page, '0.01', { waitForQuote: true })
    await openSwapReviewFromForm(page)
    await confirmSwapReview(page, anvil, { walletRpcMonitor })

    await expectSwapFormReadyAfterSuccess(page, anvil)

    const ethAfter = await anvil.getBalance({ address: TEST_WALLET_ADDRESS })
    expect(ethAfter).toBeLessThan(ethBefore)
  })

  test('wrap ETH → WETH executes from form and returns to form', async ({ page, anvil }) => {
    const wethAddress = assume0xAddress(WETH_ADDRESS(UniverseChainId.Mainnet))
    const wethBefore = await anvil.getErc20Balance(wethAddress)
    const ethBefore = await anvil.getBalance({ address: TEST_WALLET_ADDRESS })

    await gotoSwapPage(page, ETH_TO_WETH_PATH, anvil)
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

  test('unwrap WETH → ETH executes from form and returns to form', async ({ page, anvil }) => {
    const wethAddress = assume0xAddress(WETH_ADDRESS(UniverseChainId.Mainnet))

    const wethBeforeUnwrap = await anvil.getErc20Balance(wethAddress)
    expect(wethBeforeUnwrap).toBeGreaterThanOrEqual(parseEther('0.01'))

    await gotoSwapPage(page, WETH_TO_ETH_PATH, anvil, { requireEthBalanceText: false })
    await fillSwapInputAmount(page, '0.01', { waitForQuote: false })
    await confirmInterfaceWrapFromForm(page, anvil, {
      formCta: /^Unwrap$/i,
      walletRpcMonitor: await installSwapWalletRpcMonitor(page),
    })

    const wethAfter = await anvil.getErc20Balance(wethAddress)
    expect(wethBeforeUnwrap - wethAfter).toBe(parseEther('0.01'))
  })
})
