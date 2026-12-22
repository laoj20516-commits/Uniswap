/** Playwright E2E wagmi diagnostics shape — types only (safe for global Window augmentation). */
/** Window hooks: see `playwright/playwrightE2eWindow.types.ts`. */
export type PlaywrightWagmiConnectDiagnostics = {
  timestamp: number
  account: {
    address: string | null
    isConnected: boolean
    isConnecting: boolean
    isReconnecting: boolean
    status: string
    chainId: number | null
    connectorId: string | null
    connectorName: string | null
  }
  connectors: { id: string; name: string; type: string }[]
  env: {
    playwrightBinding: boolean
    reactAppPlaywrightE2e: string | null
    isPlaywrightEnv: boolean
  }
  dom: {
    navbarConnectCount: number
    web3StatusConnectedCount: number
    walletModalVisible: boolean
    shortAddressVisible: boolean
  }
}

export type PlaywrightMockConnectAttemptDiagnostics = {
  ok: boolean
  error?: string
  after: PlaywrightWagmiConnectDiagnostics
}
