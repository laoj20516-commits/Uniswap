// Module declarations for packages without @types are in the packages that use them
// (e.g. packages/sdk-core/src/declarations.d.ts for 'toformat') to avoid
// TS2665 "cannot augment untyped module" when the package resolves from node_modules.

// Global type definitions for import.meta (ES2020 module metadata)
// Used for compatibility with Vite and other build tools that use import.meta.env
declare global {
  type Address = `0x${string}`
  type AddressTo<T> = Record<Address, T>

  type Nullable<T> = T | null
  type Maybe<T> = Nullable<T> | undefined
  type PossiblyUndefined<T> = T | undefined

  type Primitive = number | string | boolean | bigint | symbol | null | undefined

  type ValuesOf<T extends readonly unknown[]> = T[number]

  type ArrayOfLength<L extends number, T, Acc extends T[] = []> = Acc['length'] extends L
    ? Acc extends []
      ? L extends 0
        ? []
        : T[]
      : Acc
    : ArrayOfLength<L, T, [...Acc, T]>

  type Require<T, K extends keyof T> = T & Required<Pick<T, K>>

  type RequireNonNullable<T, K extends keyof T> = T & { [P in K]-?: NonNullable<T[P]> }

  // Utility type to create a range of numbers (inclusive of start but exclusive of end -- python style)
  type NumberRange<
    Start extends number,
    End extends number,
    Acc extends number[] = [],
  > = Acc['length'] extends End ? Acc[number] : NumberRange<Start, End, [...Acc, Acc['length'] & number]>

  interface ImportMetaEnv {
    readonly [key: string]: string | boolean | undefined
    readonly VITE_API_BASE?: string
    readonly NODE_ENV:
      | 'development'
      | 'production'
      | 'test'
      | 'beta'
      | 'staging'
      | 'development_mobile'
      | 'production_mobile'
      | 'test_mobile'
      | 'beta_mobile'
      | 'staging_mobile'
    readonly PUBLIC_URL?: string
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv
  }

  // Cypress test runner — minimal shape for code that reads `window.Cypress` (see wagmiConfig, utilities/env)
  interface Window {
    Cypress?: {
      eagerlyConnect?: boolean
    }
  }

  // Node.js process.env type definitions for Create React App
  // Extends NodeJS.ProcessEnv to include all REACT_APP_* environment variables
  namespace NodeJS {
    interface ProcessEnv {
      readonly NODE_ENV: 'development' | 'production' | 'test'
      readonly PUBLIC_URL?: string

      // WalletConnect & Reown
      readonly REACT_APP_WALLET_CONNECT_PROJECT_ID?: string
      readonly REACT_APP_REOWN_CLIENT_ID?: string
      /** Optional: HTTPS base for Uniswap-Wallet WC universal link `{base}/wc?uri=…`. Omit to use `https://uniswap.org/app` (required for official Uniswap Wallet App Links). */
      readonly REACT_APP_UNISWAP_WC_UNIVERSAL_LINK_BASE?: string

      // Domain & API Configuration
      readonly REACT_APP_DOMAIN?: string
      readonly REACT_APP_HOST?: string
      readonly REACT_APP_FRONTEND_URL?: string
      readonly REACT_APP_API_BASE?: string
      readonly REACT_APP_API_BASE_URL?: string
      readonly REACT_APP_UNISWAP_BASE_API_URL?: string
      readonly REACT_APP_UNISWAP_GATEWAY_DNS?: string
      readonly REACT_APP_AWS_API_ENDPOINT?: string

      // Environment & Routing Configuration
      readonly REACT_APP_STAGING?: string
      readonly REACT_APP_USE_HASH_ROUTER?: string
      readonly REACT_APP_USE_BROWSER_ROUTER?: string
      /** When `1`, `packages/routing-api` quote handler simulates decommission 500s (see `lib/handlers/index.ts`). */
      readonly ROUTING_API_SIMULATE_DECOMMISSION?: string

      // RPC Providers
      readonly REACT_APP_INFURA_KEY?: string
      readonly REACT_APP_ALCHEMY_KEY?: string
      readonly REACT_APP_QUICKNODE_ENDPOINT_NAME?: string
      readonly REACT_APP_QUICKNODE_ENDPOINT_TOKEN?: string
      readonly REACT_APP_RPC_URL?: string
      readonly REACT_APP_MAINNET_RPC_URL?: string
      readonly REACT_APP_PUBLIC_RPC_URL?: string
      readonly REACT_APP_BSC_RPC?: string
      readonly REACT_APP_POLYGON_RPC?: string
      readonly REACT_APP_ARBITRUM_RPC?: string
      readonly REACT_APP_OPTIMISM_RPC?: string
      readonly REACT_APP_SOLANA_RPC_URL?: string

      // Block Explorer API Keys
      readonly REACT_APP_ETHERSCAN_API_KEY?: string
      readonly REACT_APP_BSCSCAN_API_KEY?: string
      readonly REACT_APP_SNOWNTRACE_API_KEY?: string
      readonly REACT_APP_ARBISCAN_API_KEY?: string
      readonly REACT_APP_OPTIMISM_API_KEY?: string

      // Analytics & Monitoring
      readonly REACT_APP_DATADOG_CLIENT_TOKEN?: string
      readonly REACT_APP_DATADOG_APPLICATION_ID?: string
      readonly REACT_APP_ANALYTICS_ENABLED?: string
      readonly REACT_APP_ANALYTICS_API_KEY?: string
      readonly REACT_APP_ANALYTICS_URL?: string
      readonly REACT_APP_ANALYTICS_PROXY_URL?: string
      readonly REACT_APP_ANALYTICS_API_URL?: string
      readonly REACT_APP_AMPLITUDE_PROXY_URL?: string

      // Statsig
      readonly REACT_APP_STATSIG_API_KEY?: string
      readonly REACT_APP_STATSIG_PROXY_URL?: string
      readonly REACT_APP_STATSIG_DISABLED?: string

      // Trading API
      readonly REACT_APP_TRADING_API_KEY?: string
      readonly REACT_APP_TRADING_API_URL_OVERRIDE?: string
      readonly REACT_APP_UNISWAP_X_API_KEY?: string

      // Permit2
      readonly REACT_APP_SPENDER_ADDRESS?: string
      readonly REACT_APP_DEFAULT_PERMIT2_DEADLINE?: string

      // Aptos
      readonly REACT_APP_APTOS_NODE_URL?: string
      readonly REACT_APP_APTOS_SPENDER?: string
      readonly REACT_APP_APTOS_EXTRA_TOKENS?: string

      // Tron
      readonly REACT_APP_TRON_USDT?: string
      readonly REACT_APP_TRON_SPENDER?: string
      readonly REACT_APP_TRON_EXTRA_TOKENS?: string
      readonly REACT_APP_TRON_EXTRA_TOKENS_LIST?: string

      // MoonPay
      readonly REACT_APP_MOONPAY_API?: string
      readonly REACT_APP_MOONPAY_LINK?: string
      readonly REACT_APP_MOONPAY_PUBLISHABLE_KEY?: string

      // Other
      readonly REACT_APP_GIT_COMMIT_HASH?: string
      readonly REACT_APP_IS_UNISWAP_INTERFACE?: string
      readonly REACT_APP_TEMP_API_URL?: string

      // Allow other REACT_APP_* variables (fallback for any additional variables)
      readonly [key: `REACT_APP_${string}`]: string | undefined
    }
  }
}

// Make this file an external module so declare global works
export {}
