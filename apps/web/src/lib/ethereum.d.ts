// Matches Uniswap/interface apps/web/src/lib/ethereum.d.ts (+ EIP-1193 `request` for Jest/injected stubs)
export interface EthereumProvider {
  on?: (...args: any[]) => void
  removeListener?: (...args: any[]) => void
  autoRefreshOnNetworkChange?: boolean
  /** EIP-1193 — required by injected connector stubs (`jestWagmiConnectorStub`). */
  request?: (args: { method: string; params?: unknown[] }) => Promise<unknown>
  off?: (event: string, handler: (...args: unknown[]) => void) => void
}

declare global {
  interface Window {
    ethereum?: EthereumProvider
  }
}
