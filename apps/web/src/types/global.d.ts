// Web3 Provider 类型定义（统一管理，可导出供其他模块使用）
// EthereumProvider shape matches official apps/web/src/lib/ethereum.d.ts;
// injected-wallet flags merge via Window.ethereum in react-app-env.d.ts (official pattern).

// Aptos Provider 类型定义
export interface AptosProvider {
  connect(): Promise<{ address?: string }>
  signAndSubmitTransaction(payload: unknown): Promise<{ signature?: string }>
  disconnect?: () => Promise<void>
  on?: (event: string, handler: (...args: unknown[]) => void) => void
  removeListener?: (event: string, handler: (...args: unknown[]) => void) => void
  account?: () => Promise<{ address?: string }>
}

// Re-export official EthereumProvider for modules that import from types/global
export type { EthereumProvider } from '../lib/ethereum'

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
  /** Upstream Uniswap/interface uses a global `Maybe<T>` helper for optional values. */
  type Maybe<T> = T | null | undefined

  interface Window {
    // Build and environment info
    GIT_COMMIT_HASH?: string
    __DEV__?: boolean

    // Cypress: declared in repo root index.d.ts (shared across workspaces).
    // Web3 Providers (ethereum flags + Binance: see react-app-env.d.ts, matching official)
    aptos?: AptosProvider
    solana?: SolanaProvider
    tronWeb?: import('tronweb').TronWeb

    // Polyfills: `Window.Buffer` is declared in `polyfills.ts` (upstream pattern).
    BroadcastChannel?: {
      prototype: BroadcastChannel
      new (name: string): BroadcastChannel
    }

    // Application-specific
    __PERMIT2_STORAGE_LISTENER__?: boolean
    /** Cypress E2E: set in `onBeforeLoad` before `window.Cypress` is guaranteed to exist. */
    __UNISWAP_E2E_EAGERLY_CONNECT__?: boolean
  }

  /**
   * Jest-only: phased mocks in SendReviewModal.test read/write this on globalThis.
   * Declared here so tests avoid unsafe casts on globalThis.
   */
  // eslint-disable-next-line no-var -- global mutable binding for Jest tests
  var __sendReviewModalTestState__:
    | {
        unitagLoading: boolean
        ensAvatarLoading: boolean
        usdcGasSettled: boolean
      }
    | undefined

  /**
   * Jest/jsdom: `globalThis` may omit idle scheduling APIs; setup assigns when missing.
   * Intersect with `typeof globalThis` in tests instead of `as unknown as { ... }`.
   */
  type GlobalThisWithOptionalIdleScheduling = typeof globalThis & {
    requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number
    cancelIdleCallback?: (handle: number) => void
  }
}

export {}
