import { SwapEventName } from '@uniswap/analytics-events'
import { expect, testWithAnvil as test } from 'playwright/fixtures'
import {
  SWAP_EXECUTION_DESCRIBE_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { stubTradingApiEndpoint } from 'playwright/fixtures/tradingApi'
import {
  installAmplitudeIntercept,
  resetAmplitudeHarness,
  waitForAmplitudeEvent,
} from 'playwright/utils/amplitudeHarness'
import { installSwapWalletRpcMonitor } from 'playwright/fixtures/walletRpcMonitor'
import {
  confirmSwapReview,
  fillSwapInputAmount,
  gotoSwapPage,
  openSwapReviewFromForm,
  wasSwapConfirmedActivityToastSeen,
} from 'pages/Swap/swapExecutionE2e'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { uniswapUrls } from 'uniswap/src/constants/urls'

const ETH_TO_USDC_SWAP_PATH = `/swap?inputCurrency=ETH&outputCurrency=${USDC_MAINNET.address}`

test.describe('Swap flow logging', () => {
  test.describe.configure({ mode: 'serial', timeout: SWAP_EXECUTION_DESCRIBE_TIMEOUT_MS * 2 })

  test.beforeEach(async ({ page }) => {
    resetAmplitudeHarness()
    await installAmplitudeIntercept(page)
    await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.quote)
    await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.swap)
    await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.swap7702)
  })

  test('completes two swaps and verifies TTS logging for the first swap', async ({ page, anvil }) => {
    const walletRpcMonitor = await installSwapWalletRpcMonitor(page)

    await gotoSwapPage(page, ETH_TO_USDC_SWAP_PATH, anvil)

    await fillSwapInputAmount(page, '0.01', { waitForQuote: true })

    const firstAction = await waitForAmplitudeEvent(SwapEventName.SWAP_FIRST_ACTION, { page })
    expect(firstAction.event_properties).toHaveProperty('time_to_first_swap_action')
    expect(typeof firstAction.event_properties?.time_to_first_swap_action).toBe('number')
    expect(firstAction.event_properties?.time_to_first_swap_action as number).toBeGreaterThanOrEqual(0)

    const quoteFetch = await waitForAmplitudeEvent(SwapEventName.SWAP_QUOTE_FETCH, {
      page,
      requiredProperties: ['time_to_first_quote_request'],
    })
    expect(typeof quoteFetch.event_properties?.time_to_first_quote_request).toBe('number')
    expect(quoteFetch.event_properties?.time_to_first_quote_request as number).toBeGreaterThanOrEqual(0)
    expect(typeof quoteFetch.event_properties?.time_to_first_quote_request_since_first_input).toBe('number')
    expect(
      quoteFetch.event_properties?.time_to_first_quote_request_since_first_input as number,
    ).toBeGreaterThanOrEqual(0)

    await openSwapReviewFromForm(page)
    await confirmSwapReview(page, anvil, { walletRpcMonitor })
    // confirmSwapReview hard-requires Confirmed ActivityPopup ("Swapped") within DEFAULT_TXN_DISMISS_MS.
    // TTS analytics is the durable post-dismiss signal.

    const completed = await waitForAmplitudeEvent(SwapEventName.SWAP_TRANSACTION_COMPLETED, {
      page,
      toastSeen: wasSwapConfirmedActivityToastSeen(),
    })
    expect(completed.event_properties).toHaveProperty('time_to_swap')
    expect(typeof completed.event_properties?.time_to_swap).toBe('number')
    expect(completed.event_properties?.time_to_swap as number).toBeGreaterThanOrEqual(0)
    expect(completed.event_properties).toHaveProperty('time_to_swap_since_first_input')
    expect(typeof completed.event_properties?.time_to_swap_since_first_input).toBe('number')
    expect(completed.event_properties?.time_to_swap_since_first_input as number).toBeGreaterThanOrEqual(
      0,
    )

    await fillSwapInputAmount(page, '0.02', { waitForQuote: true })

    const secondQuote = await waitForAmplitudeEvent(SwapEventName.SWAP_QUOTE_FETCH, { page })
    expect(secondQuote.event_properties?.time_to_first_quote_request).toBeUndefined()
    expect(secondQuote.event_properties?.time_to_first_quote_request_since_first_input).toBeUndefined()

    await openSwapReviewFromForm(page)
    await confirmSwapReview(page, anvil, { walletRpcMonitor })

    const secondCompleted = await waitForAmplitudeEvent(SwapEventName.SWAP_TRANSACTION_COMPLETED, {
      page,
      toastSeen: wasSwapConfirmedActivityToastSeen(),
    })
    expect(secondCompleted.event_properties).not.toHaveProperty('time_to_swap')
    expect(secondCompleted.event_properties).not.toHaveProperty('time_to_swap_since_first_input')
  })
})
