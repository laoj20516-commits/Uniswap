/**
 * ChainId 与官方 @uniswap/sdk-core 成员顺序及数值一致（至 SONEIUM），便于与 smart-order-router 等依赖官方类型的包对齐。
 * 扩展链（MONAD / LINEA / XLAYER / TEMPO / SOLANA）仅存在于本 fork，追加在官方枚举之后。
 *
 * 官方参考：node_modules/@uniswap/sdk-core/dist/chains.d.ts
 */
export enum ChainId {
  MAINNET = 1,
  GOERLI = 5,
  SEPOLIA = 11155111,
  OPTIMISM = 10,
  OPTIMISM_GOERLI = 420,
  OPTIMISM_SEPOLIA = 11155420,
  ARBITRUM_ONE = 42161,
  ARBITRUM_GOERLI = 421613,
  ARBITRUM_SEPOLIA = 421614,
  POLYGON = 137,
  POLYGON_MUMBAI = 80001,
  CELO = 42220,
  CELO_ALFAJORES = 44787,
  GNOSIS = 100,
  MOONBEAM = 1284,
  BNB = 56,
  AVALANCHE = 43114,
  BASE_GOERLI = 84531,
  BASE_SEPOLIA = 84532,
  BASE = 8453,
  ZORA = 7777777,
  ZORA_SEPOLIA = 999999999,
  ROOTSTOCK = 30,
  BLAST = 81457,
  ZKSYNC = 324,
  WORLDCHAIN = 480,
  UNICHAIN_SEPOLIA = 1301,
  UNICHAIN = 130,
  MONAD_TESTNET = 10143,
  SONEIUM = 1868,

  // ---------------------------------------------------------------------------
  // Fork extensions（不在 npm @uniswap/sdk-core 中）
  // ---------------------------------------------------------------------------
  /** Monad 主网（路由 / 接口用） */
  MONAD = 143,
  LINEA = 59144,
  /** OKX X Layer 主网 */
  XLAYER = 196,
  /** Tempo 主网 */
  TEMPO = 4217,
  /** UniverseChainId.Solana；无 EVM CHAIN_TO_ADDRESSES_MAP 条目 */
  SOLANA = 101,
  /** MegaETH 主网 */
  MEGAETH = 4326,
}

/**
 * 与官方 @uniswap/sdk-core SUPPORTED_CHAINS 顺序与成员完全一致。
 */
export const SUPPORTED_CHAINS = [
  ChainId.MAINNET,
  ChainId.OPTIMISM,
  ChainId.OPTIMISM_GOERLI,
  ChainId.OPTIMISM_SEPOLIA,
  ChainId.ARBITRUM_ONE,
  ChainId.ARBITRUM_GOERLI,
  ChainId.ARBITRUM_SEPOLIA,
  ChainId.POLYGON,
  ChainId.POLYGON_MUMBAI,
  ChainId.GOERLI,
  ChainId.SEPOLIA,
  ChainId.CELO_ALFAJORES,
  ChainId.CELO,
  ChainId.BNB,
  ChainId.AVALANCHE,
  ChainId.BASE,
  ChainId.BASE_GOERLI,
  ChainId.BASE_SEPOLIA,
  ChainId.ZORA,
  ChainId.ZORA_SEPOLIA,
  ChainId.ROOTSTOCK,
  ChainId.BLAST,
  ChainId.ZKSYNC,
  ChainId.WORLDCHAIN,
  ChainId.UNICHAIN_SEPOLIA,
  ChainId.UNICHAIN,
  ChainId.MONAD_TESTNET,
  ChainId.SONEIUM,
] as const

export type SupportedChainsType = (typeof SUPPORTED_CHAINS)[number]

/** 有 CHAIN_TO_ADDRESSES_MAP 条目的扩展 EVM 链（不含 SOLANA） */
export const EXTENSION_CHAINS_WITH_ADDRESSES = [
  ChainId.MONAD,
  ChainId.LINEA,
  ChainId.XLAYER,
  ChainId.TEMPO,
  ChainId.MEGAETH,
] as const

export type ExtendedSupportedChainsType = SupportedChainsType | (typeof EXTENSION_CHAINS_WITH_ADDRESSES)[number]

/**
 * Canonical supported mainnet chain ID order — single source of truth for backend and any consumer.
 * Order matches packages/uniswap/src/constants/supportedChainIds.ts (frontend SUPPORTED_CHAIN_IDS).
 */
export const SUPPORTED_MAINNET_CHAIN_IDS_ORDER: readonly number[] = [
  ChainId.MAINNET,
  ChainId.UNICHAIN,
  ChainId.POLYGON,
  ChainId.ARBITRUM_ONE,
  ChainId.OPTIMISM,
  ChainId.BASE,
  ChainId.BNB,
  ChainId.BLAST,
  ChainId.AVALANCHE,
  ChainId.CELO,
  ChainId.WORLDCHAIN,
  ChainId.SONEIUM,
  ChainId.ZORA,
  ChainId.ZKSYNC,
  ChainId.MONAD,
  ChainId.SOLANA,
]

export enum NativeCurrencyName {
  // Strings match input for CLI — 与官方 @uniswap/sdk-core 一致
  ETHER = 'ETH',
  MATIC = 'MATIC',
  CELO = 'CELO',
  GNOSIS = 'XDAI',
  MOONBEAM = 'GLMR',
  BNB = 'BNB',
  AVAX = 'AVAX',
  ROOTSTOCK = 'RBTC',
  /** Fork / Uniswap sdks extension */
  MONAD = 'MON',
}
