import { wagmiConfig } from 'components/Web3Provider/wagmiConfig'
import type {
  PlaywrightWagmiConnectDiagnostics,
} from 'components/Web3Provider/playwrightWagmiDiagnostics.types'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { isPlaywrightEnv, readReactAppEnvVar } from 'utilities/src/environment/env'
import { connect, getAccount } from 'wagmi/actions'

function readPlaywrightWagmiConnectDiagnosticsDom(): PlaywrightWagmiConnectDiagnostics['dom'] {
  return {
    navbarConnectCount: document.querySelectorAll('[data-testid="navbar-connect-wallet"]').length,
    web3StatusConnectedCount: document.querySelectorAll('[data-testid="web3-status-connected"]').length,
    walletModalVisible: Boolean(document.querySelector('[data-testid="wallet-modal"]')),
    shortAddressVisible: /0x23618e/i.test(document.body?.innerText ?? ''),
  }
}

const isPlaywrightE2EBundle = process.env.REACT_APP_PLAYWRIGHT_E2E === '1'

export function isPlaywrightWagmiDiagnosticsEnabled(): boolean {
  return isPlaywrightE2EBundle || isPlaywrightEnv()
}

function buildPlaywrightWagmiConnectDiagnostics(): PlaywrightWagmiConnectDiagnostics {
  const account = getAccount(wagmiConfig)
  return {
    timestamp: Date.now(),
    account: {
      address: account.address ?? null,
      isConnected: account.isConnected,
      isConnecting: account.isConnecting,
      isReconnecting: account.isReconnecting,
      status: account.status,
      chainId: account.chainId ?? null,
      connectorId: account.connector?.id ?? null,
      connectorName: account.connector?.name ?? null,
    },
    connectors: wagmiConfig.connectors.map((c) => ({
      id: c.id,
      name: c.name,
      type: c.type,
    })),
    env: {
      playwrightBinding: typeof window.__playwright__binding__ !== 'undefined',
      reactAppPlaywrightE2e: readReactAppEnvVar('REACT_APP_PLAYWRIGHT_E2E') ?? null,
      isPlaywrightEnv: isPlaywrightEnv(),
    },
    dom: readPlaywrightWagmiConnectDiagnosticsDom(),
  }
}

async function attemptPlaywrightMockConnect(): Promise<{
  ok: boolean
  error?: string
}> {
  const connector = wagmiConfig.connectors.find((c) => c.id === CONNECTION_PROVIDER_IDS.MOCK_CONNECTOR_ID)
  if (!connector) {
    return {
      ok: false,
      error: `mock connector missing; ids=${wagmiConfig.connectors.map((c) => c.id).join(',')}`,
    }
  }
  try {
    await connect(wagmiConfig, { connector })
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

export function registerPlaywrightWagmiDiagnosticsOnWindow(): () => void {
  window.__playwrightReadWagmiConnectDiagnostics__ = buildPlaywrightWagmiConnectDiagnostics
  window.__playwrightAttemptMockConnect__ = attemptPlaywrightMockConnect
  return () => {
    delete window.__playwrightReadWagmiConnectDiagnostics__
    delete window.__playwrightAttemptMockConnect__
  }
}
