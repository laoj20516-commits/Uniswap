import type { Page } from '@playwright/test'
import type {
  PlaywrightEthereumProviderRequestArgs,
  PlaywrightWalletRequestStubMode,
} from 'components/Web3Provider/playwrightWagmiE2eBridge'

export type EthereumProviderRequestArgs = PlaywrightEthereumProviderRequestArgs

export type WalletRequestStubMode = PlaywrightWalletRequestStubMode

async function invokeWalletRequestStub(page: Page, stubMode: WalletRequestStubMode): Promise<void> {
  await page.waitForFunction(() => typeof window.__playwrightPatchWalletRequestStub__ === 'function')
  await page.evaluate((mode) => {
    const patch = window.__playwrightPatchWalletRequestStub__
    if (!patch) {
      throw new Error('patchConnectedProviderRequest: Playwright wagmi E2E bridge missing')
    }
    patch(mode)
  }, stubMode)
}

/** Stub survives the next navigation (`page.goto`) — use before URL-driven chain switches. */
export async function installWalletRequestStubForNextNavigation(
  page: Page,
  stubMode: WalletRequestStubMode,
): Promise<void> {
  await page.addInitScript((mode) => {
    window.__pwWalletRequestStubMode = mode
    window.__pwWalletRequestStubState = { chainAdded: false }
    window.__pwWalletRequestCalls = []
  }, stubMode)
}

export async function clearWalletRequestStub(page: Page): Promise<void> {
  await page.evaluate(() => {
    delete window.__pwWalletRequestStubMode
    delete window.__pwWalletRequestStubState
    window.__pwWalletRequestCalls = []
  })
}

/** Clears navigation-persisted stub globals on every subsequent load in this context. */
export async function installWalletRequestStubClearOnNavigation(page: Page): Promise<void> {
  await page.addInitScript(() => {
    delete window.__pwWalletRequestStubMode
    delete window.__pwWalletRequestStubState
    window.__pwWalletRequestCalls = []
  })
}

export async function stubWalletRequestRejectSwitch(
  page: Page,
  rejection: { code: number } | { message: string },
): Promise<void> {
  if ('code' in rejection) {
    await invokeWalletRequestStub(page, { type: 'rejectSwitch', code: rejection.code })
    return
  }
  await invokeWalletRequestStub(page, { type: 'rejectSwitch', message: rejection.message })
}

export async function stubWalletRequestAddChainOn4902(page: Page): Promise<void> {
  await invokeWalletRequestStub(page, { type: 'addChainOn4902' })
}

export async function stubWalletRequestHangSwitch(page: Page): Promise<void> {
  await invokeWalletRequestStub(page, { type: 'hangSwitch' })
}

export async function getWalletRequestCalls(page: Page): Promise<EthereumProviderRequestArgs[]> {
  return page.evaluate(() => window.__playwrightGetWalletRequestCalls__?.() ?? [])
}

/** Emit `accountsChanged` on the connected wallet provider, or reconnect mock with a new account. */
export async function emitAccountsChanged(page: Page, address: string): Promise<void> {
  await page.waitForFunction(() => typeof window.__playwrightEmitAccountsChanged__ === 'function')
  await page.evaluate(async (addr) => {
    const emit = window.__playwrightEmitAccountsChanged__
    if (!emit) {
      throw new Error('emitAccountsChanged: Playwright wagmi E2E bridge missing')
    }
    await emit(addr)
  }, address)
}
