import { wagmiConfig } from 'components/Web3Provider/wagmiConfig'
import type {
  PlaywrightEthereumProviderRequestArgs,
  PlaywrightWalletRequestStubMode,
} from 'components/Web3Provider/playwrightEip5792MockProvider'
import { isPlaywrightWagmiDiagnosticsEnabled } from 'components/Web3Provider/playwrightWagmiDiagnostics'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { getAccount, switchChain, connect, disconnect } from 'wagmi/actions'

export type { PlaywrightEthereumProviderRequestArgs, PlaywrightWalletRequestStubMode }

const CHAIN_HEX_TO_ID: Record<string, UniverseChainId> = {
  '0x1': UniverseChainId.Mainnet,
  '0x89': UniverseChainId.Polygon,
  '0xa': UniverseChainId.Optimism,
  '0xa4b1': UniverseChainId.ArbitrumOne,
}

async function switchEthereumChain(chainIdHex: string): Promise<void> {
  const chainId = CHAIN_HEX_TO_ID[chainIdHex.toLowerCase()]
  if (chainId == null) {
    throw new Error(`Playwright wagmi E2E bridge: unsupported chainId ${chainIdHex}`)
  }
  await switchChain(wagmiConfig, { chainId })
}

async function patchConnectedProviderRequest(stubMode: PlaywrightWalletRequestStubMode): Promise<void> {
  window.__pwWalletRequestStubMode = stubMode
  window.__pwWalletRequestStubState = { chainAdded: false }
  window.__pwWalletRequestCalls = []
}

function readWalletRequestCalls(): PlaywrightEthereumProviderRequestArgs[] {
  return window.__pwWalletRequestCalls ?? []
}

async function emitAccountsChanged(address: string): Promise<void> {
  const normalized = address as `0x${string}`
  const { setPlaywrightMockWalletAccounts } = await import('components/Web3Provider/playwrightMockConnector')
  setPlaywrightMockWalletAccounts([normalized])

  const connector = wagmiConfig.connectors.find((c) => c.id === CONNECTION_PROVIDER_IDS.MOCK_CONNECTOR_ID)
  if (!connector) {
    throw new Error('Playwright wagmi E2E bridge: mock connector missing from wagmiConfig')
  }

  await disconnect(wagmiConfig)
  await connect(wagmiConfig, { connector })

  const account = getAccount(wagmiConfig)
  if (account.address?.toLowerCase() !== normalized.toLowerCase()) {
    throw new Error(
      `Playwright wagmi E2E bridge: emitAccountsChanged expected ${normalized}, got ${account.address ?? 'null'}`,
    )
  }
}

export function registerPlaywrightWagmiE2eBridgeOnWindow(): () => void {
  window.__playwrightSwitchEthereumChain__ = switchEthereumChain
  window.__playwrightPatchWalletRequestStub__ = patchConnectedProviderRequest
  window.__playwrightGetWalletRequestCalls__ = readWalletRequestCalls
  window.__playwrightEmitAccountsChanged__ = emitAccountsChanged

  return () => {
    delete window.__playwrightSwitchEthereumChain__
    delete window.__playwrightPatchWalletRequestStub__
    delete window.__playwrightGetWalletRequestCalls__
    delete window.__playwrightEmitAccountsChanged__
  }
}

export function isPlaywrightWagmiE2eBridgeEnabled(): boolean {
  return isPlaywrightWagmiDiagnosticsEnabled()
}
