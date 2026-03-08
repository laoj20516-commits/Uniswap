// Web3 Provider 类型定义（统一管理，可导出供其他模块使用）

// Aptos Provider 类型定义
export interface AptosProvider {
  connect(): Promise<{ address?: string }>
  signAndSubmitTransaction(payload: unknown): Promise<{ signature?: string }>
  disconnect?: () => Promise<void>
  on?: (event: string, handler: (...args: unknown[]) => void) => void
  removeListener?: (event: string, handler: (...args: unknown[]) => void) => void
  account?: () => Promise<{ address?: string }>
}

// Ethereum Provider 类型定义
export interface EthereumProvider {
  on?: (...args: unknown[]) => void
  removeListener?: (...args: unknown[]) => void
  autoRefreshOnNetworkChange?: boolean
  // Flags set by injected wallet extensions/browsers:
  isMetaMask?: true // set by MetaMask (and by some non-MetaMask wallets that inject as MetaMask)
  isCoinbaseWallet?: true
  isBraveWallet?: true
  isRabby?: true
  isTrust?: true
  isLedgerConnect?: true
}

// Solana Provider 类型定义
export interface SolanaProvider {
  isPhantom?: boolean
  isSolflare?: boolean
  connect?: (args: { onlyIfTrusted: boolean }) => Promise<{ publicKey?: import('@solana/web3.js').PublicKey | null }>
  disconnect?: () => Promise<void>
  signAndSendTransaction?: (transaction: unknown) => Promise<{ signature: string }>
  on?: (event: string, handler: (...args: unknown[]) => void) => void
  removeListener?: (event: string, handler: (...args: unknown[]) => void) => void
  publicKey?: import('@solana/web3.js').PublicKey | null
}

declare global {
  interface Window {
    // Build and environment info
    GIT_COMMIT_HASH?: string
    __DEV__?: boolean

    // Web3 Providers
    ethereum?: EthereumProvider
    aptos?: AptosProvider
    solana?: SolanaProvider
    tronWeb?: import('tronweb').TronWeb

    // Polyfills
    Buffer?: typeof import('buffer').Buffer
    BroadcastChannel?: {
      prototype: BroadcastChannel
      new (name: string): BroadcastChannel
    }

    // Application-specific
    __PERMIT2_STORAGE_LISTENER__?: boolean
  }
}

export {}
