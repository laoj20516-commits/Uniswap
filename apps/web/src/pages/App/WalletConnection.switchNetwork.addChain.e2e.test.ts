import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { E2E_WALLET_CHAIN_SWITCH_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  installSwitchNetworkE2eHooks,
  visitSwapConnected,
} from 'pages/App/WalletConnection.switchNetwork.e2e.shared'
import { switchChainProgrammatic } from 'playwright/utils/chainSwitch'
import {
  getWalletRequestCalls,
  stubWalletRequestAddChainOn4902,
} from 'playwright/utils/walletProviderStub'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('network switching — add missing chain', () => {
  installSwitchNetworkE2eHooks()

  test('should add missing chain', async ({ page }) => {
    await visitSwapConnected(page)
    await stubWalletRequestAddChainOn4902(page)
    // Production: useSelectChain → wagmi connector switchChain (injected/MetaMask closed loop):
    // switch → 4902 → wallet_addEthereumChain → confirm eth_chainId.
    await switchChainProgrammatic(page, 'Polygon')

    const calls = await getWalletRequestCalls(page)
    expect(calls.some((call) => call.method === 'wallet_switchEthereumChain')).toBe(true)
    expect(calls.some((call) => call.method === 'wallet_addEthereumChain')).toBe(true)
    await page.waitForFunction(() => window.__pwMockWalletChainIdHex === '0x89', undefined, {
      timeout: E2E_WALLET_CHAIN_SWITCH_TIMEOUT_MS,
    })
    await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible()
  })
})
