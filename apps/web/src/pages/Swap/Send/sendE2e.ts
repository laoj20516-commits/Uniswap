import { expect, type Page } from '@playwright/test'
import type { ExtendedAnvilClient } from 'playwright/fixtures/anvil'
import { PLAYWRIGHT_MOCK_WALLET as TEST_WALLET_ADDRESS } from 'components/Web3Provider/playwrightMockWallet'
import {
  PORTFOLIO_E2E_ENS_NAME_TIMEOUT_MS,
  SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
  SWAP_E2E_REVIEW_CONFIRM_VISIBLE_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import {
  installSwapWalletRpcMonitor,
  type SwapWalletRpcMonitor,
} from 'playwright/fixtures/walletRpcMonitor'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import { assertPlaywrightE2eStackReady } from 'playwright/fixtures/e2eStackHealth'
import { domClick } from 'playwright/utils/domClick'
import { connectMockWalletViaModal } from 'playwright/utils/walletAutoConnect'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { parseEther } from 'viem'

/** Foundry default account #0 — distinct from {@link TEST_WALLET_ADDRESS} (account #8). */
export const SEND_E2E_RECIPIENT_ADDRESS = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'

/** Production ENS forward lookup closed loop — same Hayden as MiniPortfolio ENS E2E. */
export const SEND_E2E_ENS_RECIPIENT = 'hayden.eth'
/** Resolved mainnet address for {@link SEND_E2E_ENS_RECIPIENT} (Anvil ENS warmup SoT). */
export const SEND_E2E_ENS_RECIPIENT_ADDRESS = '0x50EC05ADe8280758E2077fcBC08D878D4aef79C3'

/** Shortened form shown under ENS name on confirmed recipient / review (production AddressDisplay). */
export function sendE2eEnsRecipientShortAddress(): string {
  return `${SEND_E2E_ENS_RECIPIENT_ADDRESS.slice(0, 6)}...${SEND_E2E_ENS_RECIPIENT_ADDRESS.slice(-4)}`
}

const SEND_PAGE_READY_TIMEOUT_MS = SWAP_E2E_PAGE_READY_TIMEOUT_MS

function buildSendPageUrl(sendPath: string): string {
  const flagOverrides = [
    'lng=en-US',
    `featureFlagOverrideOff=${getFeatureFlagName(FeatureFlags.EmbeddedWallet)}`,
    `featureFlagOverrideOff=${getFeatureFlagName(FeatureFlags.SmartWallet)}`,
  ].join('&')
  // Production closed loop: never silent PlaywrightMockWalletAutoConnect on Send.
  const path = withEagerlyConnectDisabled(sendPath)
  return path.includes('?') ? `${path}&${flagOverrides}` : `${path}?${flagOverrides}`
}

/** Disconnected smoke / default Send URL (eager connect off). */
export const SEND_E2E_DEFAULT_PATH = buildSendPageUrl('/send?inputCurrency=ETH')

function sendPageUrl(sendPath: string): string {
  return buildSendPageUrl(sendPath)
}

export function getSendAmountInput(page: Page) {
  return page.getByTestId(TestID.SendAmountInput)
}

export function getSendRecipientInput(page: Page) {
  return page.getByTestId(TestID.SelectRecipient)
}

export function getSendPrimaryButton(page: Page) {
  return page.getByTestId(TestID.Send)
}

export async function gotoSendPage(
  page: Page,
  sendPath: string,
  anvil?: ExtendedAnvilClient,
): Promise<void> {
  if (anvil) {
    await assertPlaywrightE2eStackReady(page)
    await expect
      .poll(async () => anvil.getBalance({ address: TEST_WALLET_ADDRESS }))
      .toBeGreaterThanOrEqual(parseEther('1'))
  }

  await page.goto(sendPageUrl(sendPath), { waitUntil: 'domcontentloaded' })

  // `/swap` (or other trade tabs) only needs wallet shell — Send form asserts belong on `/send`.
  const pathname = sendPath.split('?')[0] ?? sendPath
  const expectsSendForm = pathname === '/send' || pathname.endsWith('/send')

  if (expectsSendForm) {
    await expect(page.getByText(/You.re sending/i)).toBeVisible({
      timeout: SEND_PAGE_READY_TIMEOUT_MS,
    })
    await expect(getSendRecipientInput(page)).toBeVisible({
      timeout: SEND_PAGE_READY_TIMEOUT_MS,
    })
    await expect(getSendAmountInput(page)).toBeVisible({
      timeout: SEND_PAGE_READY_TIMEOUT_MS,
    })
  }

  if (anvil) {
    await connectMockWalletViaModal(page)
    await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible({
      timeout: SEND_PAGE_READY_TIMEOUT_MS,
    })
  }
}

export async function fillSendAmount(page: Page, amount: string): Promise<void> {
  // Default send state is fiat input; E2E amounts are token units (e.g. `0.01` ETH).
  const fiatToggle = page.getByTestId(TestID.SendFiatToggle)
  if (await fiatToggle.isVisible().catch(() => false)) {
    const alternateText = (await fiatToggle.innerText().catch(() => '')).trim()
    // Fiat mode: alternate line shows token units (e.g. "0 ETH").
    if (/\b(ETH|WETH|USDT|USDC|DAI)\b/i.test(alternateText)) {
      await fiatToggle.click()
    }
  }

  const input = getSendAmountInput(page)
  await input.click()
  await input.fill('')
  await input.pressSequentially(amount, { delay: 15 })
  await input.blur()
}

export async function fillSendRecipient(page: Page, recipient: string): Promise<void> {
  const input = getSendRecipientInput(page)
  await input.click()
  await input.fill('')
  // pressSequentially matches production typing + ENS/unitag query triggers (fill can miss debounce).
  await input.pressSequentially(recipient, { delay: 20 })
  await input.blur()
  // Wait until recipient validates (primary Send CTA enables).
  await expect(getSendPrimaryButton(page)).toBeEnabled({
    timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  })
  // After blur + recipientData, confirmed row may already replace the input (ENS/address).
  // Only press Enter while the editor is still mounted — otherwise press waits forever.
  const recipientEditor = page.getByTestId(TestID.SelectRecipient)
  if ((await recipientEditor.count()) > 0) {
    await recipientEditor.press('Enter')
  }
  // Confirmed recipient row replaces the input (flyout must be gone before Send).
  await expect(page.getByTestId(TestID.SelectRecipient)).toHaveCount(0, {
    timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  })
  await expect(getSendPrimaryButton(page)).toBeEnabled({
    timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  })
}

/**
 * Forward ENS closed loop: type {@link SEND_E2E_ENS_RECIPIENT}, confirm autocomplete,
 * assert confirmed row shows ENS + shortened {@link SEND_E2E_ENS_RECIPIENT_ADDRESS}.
 */
export async function fillSendEnsRecipient(page: Page): Promise<void> {
  await fillSendRecipient(page, SEND_E2E_ENS_RECIPIENT)
  await expect(page.getByText(SEND_E2E_ENS_RECIPIENT)).toBeVisible({
    timeout: PORTFOLIO_E2E_ENS_NAME_TIMEOUT_MS,
  })
  await expect(page.getByText(sendE2eEnsRecipientShortAddress())).toBeVisible({
    timeout: PORTFOLIO_E2E_ENS_NAME_TIMEOUT_MS,
  })
}

/**
 * Production Send flow: primary CTA may open Smart-contract → New-address → Review.
 * Wait for each gate (do not one-shot isVisible — dialogs mount after click) and
 * confirm with {@link domClick} (Tamagui Button onPress).
 */
async function dismissSendSpeedBumpsUntilReview(page: Page): Promise<void> {
  const reviewModal = page.getByTestId(TestID.SendReviewModal)
  const dialogOpen = page.getByTestId('Dialog-closeButton')
  const newAddressTitle = page.getByText(/New address/i)
  const smartContractTitle = page.getByText(/smart contract/i)
  const continueButton = page.getByRole('button', { name: /^Continue$/i })

  await expect
    .poll(
      async () => {
        if (await reviewModal.isVisible().catch(() => false)) {
          return true
        }
        const bumpVisible =
          (await newAddressTitle.isVisible().catch(() => false)) ||
          (await smartContractTitle.isVisible().catch(() => false)) ||
          (await dialogOpen.isVisible().catch(() => false))
        if (bumpVisible && (await continueButton.isVisible().catch(() => false))) {
          await domClick(continueButton)
        }
        return false
      },
      {
        timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
        message:
          'expected Send review modal after dismissing smart-contract / new-address speed bumps',
      },
    )
    .toBe(true)
}

export async function clickSendPrimary(page: Page): Promise<void> {
  const send = getSendPrimaryButton(page)
  const reviewModal = page.getByTestId(TestID.SendReviewModal)
  const speedBumpDialog = page.getByTestId('Dialog-closeButton')

  await expect(send).toHaveText(/^Send$/i, {
    timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
  })
  // HostTestableButtonShell mirrors loading/disabled as aria-disabled on the testID host.
  await expect(send).toBeEnabled({
    timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
  })

  // Tamagui pressable — prefer pointer click; retry until a gate mounts (loading race).
  await expect
    .poll(
      async () => {
        if (
          (await reviewModal.isVisible().catch(() => false)) ||
          (await speedBumpDialog.isVisible().catch(() => false))
        ) {
          return true
        }
        if (await send.isEnabled().catch(() => false)) {
          await domClick(send)
        }
        return false
      },
      {
        timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
        message: 'expected Send click to open review modal or smart-contract / new-address dialog',
      },
    )
    .toBe(true)
}

export async function openSendReviewModal(page: Page): Promise<void> {
  await dismissSendSpeedBumpsUntilReview(page)
  await expect(page.getByTestId(TestID.SendReviewModal)).toBeVisible({
    timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
  })
}

async function confirmSendReview(page: Page): Promise<void> {
  const confirmHost = page.getByTestId(TestID.SendReview)
  await expect(confirmHost).toBeEnabled({ timeout: SWAP_E2E_REVIEW_CONFIRM_VISIBLE_TIMEOUT_MS })
  // HostTestableButtonShell puts `data-testid` on the outer Flex — click the inner frame
  // (same contract as Create Position Review) so onPress always fires under suite load.
  const confirmButton = confirmHost.locator('button').first()
  await domClick((await confirmButton.count()) > 0 ? confirmButton : confirmHost)
}

export async function executeSendFlow(
  page: Page,
  anvil: ExtendedAnvilClient,
  options?: {
    amount?: string
    recipient?: string
    sendPath?: string
    mineAfterSend?: boolean
    /** When set, assert ERC-20 balance decreases instead of native ETH. */
    erc20Address?: `0x${string}`
  },
): Promise<SwapWalletRpcMonitor> {
  const amount = options?.amount ?? '0.01'
  const recipient = options?.recipient ?? SEND_E2E_RECIPIENT_ADDRESS
  const sendPath = options?.sendPath ?? '/send?inputCurrency=ETH'
  const mineAfterSend = options?.mineAfterSend ?? true
  const erc20Address = options?.erc20Address

  const balanceBefore = erc20Address
    ? await anvil.getErc20Balance(erc20Address)
    : await anvil.getBalance({ address: TEST_WALLET_ADDRESS })

  await gotoSendPage(page, sendPath, anvil)
  await fillSendAmount(page, amount)
  await fillSendRecipient(page, recipient)

  await clickSendPrimary(page)

  await openSendReviewModal(page)

  const rpcMonitor = await installSwapWalletRpcMonitor(page)
  await confirmSendReview(page)

  // Under full-suite Anvil load, mine+balance alone can race ahead of eth_sendTransaction.
  // Wait for wallet RPC / txpool first (diary 20260813-075524: balance stuck at balanceBefore).
  await rpcMonitor.waitForWalletActivity(
    anvil,
    TEST_WALLET_ADDRESS,
    SWAP_E2E_REVIEW_CONFIRM_VISIBLE_TIMEOUT_MS,
  )

  await expect
    .poll(
      async () => {
        await rpcMonitor.refreshFromPage()
        if (mineAfterSend) {
          await anvil.mine({ blocks: 1 })
        }
        return erc20Address
          ? anvil.getErc20Balance(erc20Address)
          : anvil.getBalance({ address: TEST_WALLET_ADDRESS })
      },
      {
        timeout: SWAP_E2E_REVIEW_CONFIRM_VISIBLE_TIMEOUT_MS,
        message: erc20Address
          ? `wallet ERC-20 balance should decrease after send confirm (before=${balanceBefore})`
          : `wallet ETH balance should decrease after send confirm (before=${balanceBefore})`,
      },
    )
    .toBeLessThan(balanceBefore)

  expect(rpcMonitor.methods).toContain('eth_sendTransaction')

  return rpcMonitor
}
