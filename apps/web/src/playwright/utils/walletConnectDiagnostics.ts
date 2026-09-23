import type { Page } from '@playwright/test'
import type {
  PlaywrightMockConnectAttemptDiagnostics,
  PlaywrightWagmiConnectDiagnostics,
} from 'components/Web3Provider/playwrightWagmiDiagnostics.types'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'

export type WagmiConnectDiagnostics = PlaywrightWagmiConnectDiagnostics

export type WagmiMockConnectAttemptDiagnostics = PlaywrightMockConnectAttemptDiagnostics

/** Read wagmi + DOM wallet entry state from the live page (Playwright E2E diagnostics). */
export async function readWagmiConnectDiagnosticsFromPage(page: Page): Promise<WagmiConnectDiagnostics> {
  return page.evaluate<WagmiConnectDiagnostics>(() => {
    const read = window.__playwrightReadWagmiConnectDiagnostics__
    if (!read) {
      return {
        timestamp: Date.now(),
        account: {
          address: null,
          isConnected: false,
          isConnecting: false,
          isReconnecting: false,
          status: 'hook_missing',
          chainId: null,
          connectorId: null,
          connectorName: null,
        },
        connectors: [],
        env: {
          playwrightBinding: typeof window.__playwright__binding__ !== 'undefined',
          reactAppPlaywrightE2e: null,
          isPlaywrightEnv: false,
        },
        dom: {
          navbarConnectCount: document.querySelectorAll('[data-testid="navbar-connect-wallet"]').length,
          web3StatusConnectedCount: document.querySelectorAll('[data-testid="web3-status-connected"]').length,
          walletModalVisible: Boolean(document.querySelector('[data-testid="wallet-modal"]')),
          shortAddressVisible: /0x23618e/i.test(document.body?.innerText ?? ''),
        },
      }
    }
    return read()
  })
}

/** Attempt mock connect in-page (same path as PlaywrightMockWalletAutoConnect) for diagnostics. */
export async function attemptPlaywrightMockConnectFromPage(
  page: Page,
): Promise<WagmiMockConnectAttemptDiagnostics> {
  return page.evaluate<WagmiMockConnectAttemptDiagnostics>(async () => {
    const read = window.__playwrightReadWagmiConnectDiagnostics__
    const attempt = window.__playwrightAttemptMockConnect__
    if (!read || !attempt) {
      return {
        ok: false,
        error: 'Playwright wagmi diagnostics hook missing',
        after: read?.() ?? {
          timestamp: Date.now(),
          account: {
            address: null,
            isConnected: false,
            isConnecting: false,
            isReconnecting: false,
            status: 'hook_missing',
            chainId: null,
            connectorId: null,
            connectorName: null,
          },
          connectors: [],
          env: {
            playwrightBinding: typeof window.__playwright__binding__ !== 'undefined',
            reactAppPlaywrightE2e: null,
            isPlaywrightEnv: false,
          },
          dom: {
            navbarConnectCount: document.querySelectorAll('[data-testid="navbar-connect-wallet"]').length,
            web3StatusConnectedCount: document.querySelectorAll('[data-testid="web3-status-connected"]').length,
            walletModalVisible: Boolean(document.querySelector('[data-testid="wallet-modal"]')),
            shortAddressVisible: /0x23618e/i.test(document.body?.innerText ?? ''),
          },
        },
      }
    }
    const result = await attempt()
    return { ...result, after: read() }
  })
}

export function formatWagmiConnectDiagnostics(label: string, diag: WagmiConnectDiagnostics): string {
  const hookMissing = diag.account.status === 'hook_missing'
  return [
    `[${label}]`,
    hookMissing ? '  ERROR: diagnostics hook missing (wrong frontend env / Web3Provider not mounted)' : null,
    `  wagmi: status=${diag.account.status} connected=${diag.account.isConnected} connecting=${diag.account.isConnecting} address=${diag.account.address ?? 'null'}`,
    `  connector: ${diag.account.connectorId ?? 'null'} (${diag.account.connectorName ?? 'n/a'}) chainId=${diag.account.chainId ?? 'null'}`,
    `  dom: navbar-connect=${diag.dom.navbarConnectCount} web3-connected=${diag.dom.web3StatusConnectedCount} wallet-modal=${diag.dom.walletModalVisible} shortAddrInBody=${diag.dom.shortAddressVisible}`,
    `  env: __playwright__binding__=${diag.env.playwrightBinding} REACT_APP_PLAYWRIGHT_E2E=${diag.env.reactAppPlaywrightE2e ?? 'null'} isPlaywrightEnv=${diag.env.isPlaywrightEnv}`,
    `  connectors: ${diag.connectors.map((c) => c.id).join(', ') || '(none)'} (mock registered=${diag.connectors.some((c) => c.id === CONNECTION_PROVIDER_IDS.MOCK_CONNECTOR_ID)})`,
  ]
    .filter(Boolean)
    .join('\n')
}
