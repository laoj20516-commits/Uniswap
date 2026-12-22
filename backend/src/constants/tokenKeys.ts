/**
 * 统一键命名常量（Token / Symbol Keys）
 *
 * 用于 ERC20_ADDRESSES、STABLECOIN_ADDRESSES 的内层 key，以及任何需要按「tokens.ts 导出名」引用代币的场景。
 * 与 packages/uniswap/src/constants/tokens.ts 导出名、chainInfo.nativeCurrency.symbol、wrappedNativeCurrency.symbol 一致。
 *
 * 使用方式：
 * - chainAddresses: ERC20_ADDRESSES[chain][TokenKey.USDC_ARBITRUM]
 * - validation / 其他: getErc20AddressByChain(chain, TokenKey.USDC_ARBITRUM)
 * - CacheKeyBuilder: 缓存键由「链 + 规范化地址」生成，不直接使用键名；符号解析见 validation.normalizeToken → getErc20AddressByChain
 *
 * @module constants/tokenKeys
 */

/** 原生货币 symbol（chainInfo.nativeCurrency.symbol） */
export const NATIVE_SYMBOLS = {
  ETH: 'ETH',
  POL: 'POL',
  BNB: 'BNB',
  AVAX: 'AVAX',
  CELO: 'CELO',
  SOL: 'SOL',
  MON: 'MON',
} as const

/** 包装原生货币 symbol（chainInfo.wrappedNativeCurrency.symbol） */
export const WRAPPED_SYMBOLS = {
  WETH: 'WETH',
  WPOL: 'WPOL',
  WBNB: 'WBNB',
  WAVAX: 'WAVAX',
  WSOL: 'WSOL',
  WMON: 'WMON',
  CELO: 'CELO', // Celo 链上 wrapped 与 native 同地址
} as const

/**
 * ERC20 / 稳定币 键名常量（与 tokens.ts 导出名、ERC20_ADDRESSES / STABLECOIN_ADDRESSES 内层 key 一致）
 * 全量键名见 chainAddresses.ERC20_ADDRESSES 各链的 key；此处集中定义便于引用、避免拼写错误。
 */
export const TokenKey = {
  // Native & Wrapped（与 NATIVE_SYMBOLS / WRAPPED_SYMBOLS 一致）
  ...NATIVE_SYMBOLS,
  ...WRAPPED_SYMBOLS,

  // Mainnet (tokens.ts)
  USDC: 'USDC',
  USDT: 'USDT',
  DAI: 'DAI',
  WBTC: 'WBTC',
  MATIC_MAINNET: 'MATIC_MAINNET',
  UNI: 'UNI',
  LDO: 'LDO',
  NMR: 'NMR',
  MNW: 'MNW',

  // Arbitrum
  USDC_ARBITRUM: 'USDC_ARBITRUM',
  USDT_ARBITRUM_ONE: 'USDT_ARBITRUM_ONE',
  DAI_ARBITRUM_ONE: 'DAI_ARBITRUM_ONE',
  WBTC_ARBITRUM_ONE: 'WBTC_ARBITRUM_ONE',
  ARB: 'ARB',

  // Base
  USDC_BASE: 'USDC_BASE',
  WBTC_BASE: 'WBTC_BASE',

  // Optimism
  USDC_OPTIMISM: 'USDC_OPTIMISM',
  USDT_OPTIMISM: 'USDT_OPTIMISM',
  DAI_OPTIMISM: 'DAI_OPTIMISM',
  WBTC_OPTIMISM: 'WBTC_OPTIMISM',
  OP: 'OP',

  // Polygon
  USDC_POLYGON: 'USDC_POLYGON',
  USDT_POLYGON: 'USDT_POLYGON',
  DAI_POLYGON: 'DAI_POLYGON',
  WBTC_POLYGON: 'WBTC_POLYGON',
  WETH_POLYGON: 'WETH_POLYGON',

  // Bnb / BSC
  USDC_BNB: 'USDC_BNB',
  USDT_BNB: 'USDT_BNB',
  BTC_BSC: 'BTC_BSC',
  ETH_BSC: 'ETH_BSC',
  BUSD_BSC: 'BUSD_BSC',
  DAI_BSC: 'DAI_BSC',

  // Avalanche
  USDC_AVALANCHE: 'USDC_AVALANCHE',
  USDT_AVALANCHE: 'USDT_AVALANCHE',
  WETH_AVALANCHE: 'WETH_AVALANCHE',
  DAI_AVALANCHE: 'DAI_AVALANCHE',

  // Celo
  USDC_CELO: 'USDC_CELO',
  CUSD_CELO: 'CUSD_CELO',
  CELO_CELO: 'CELO_CELO',
  PORTAL_ETH_CELO: 'PORTAL_ETH_CELO',

  // ZkSync, Zora, World Chain, Soneium, Unichain
  USDC_ZKSYNC: 'USDC_ZKSYNC',
  USDC_ZORA: 'USDC_ZORA',
  USDC_WORLD_CHAIN: 'USDC_WORLD_CHAIN',
  USDC_SONEIUM: 'USDC_SONEIUM',
  USDC_UNICHAIN: 'USDC_UNICHAIN',

  // Solana
  USDC_SOLANA: 'USDC_SOLANA',

  // Blast
  USDB_BLAST: 'USDB_BLAST',

  // Testnets
  USDC_SEPOLIA: 'USDC_SEPOLIA',
  USDC_MONAD: 'USDC_MONAD',
  AUSD_MONAD: 'AUSD_MONAD',
  USDC_UNICHAIN_SEPOLIA: 'USDC_UNICHAIN_SEPOLIA',
} as const

export type TokenKeyType = (typeof TokenKey)[keyof typeof TokenKey]

/**
 * 稳定币 TokenKey 集合，用于从 ERC20_ADDRESSES 派生 STABLECOIN_ADDRESSES
 * 保持与 ERC20_ADDRESSES 单一数据源一致
 */
export const STABLECOIN_KEYS = new Set<string>([
  TokenKey.USDC,
  TokenKey.USDT,
  TokenKey.DAI,
  TokenKey.USDC_ARBITRUM,
  TokenKey.USDT_ARBITRUM_ONE,
  TokenKey.DAI_ARBITRUM_ONE,
  TokenKey.USDC_BASE,
  TokenKey.USDC_OPTIMISM,
  TokenKey.USDT_OPTIMISM,
  TokenKey.DAI_OPTIMISM,
  TokenKey.USDC_POLYGON,
  TokenKey.USDT_POLYGON,
  TokenKey.DAI_POLYGON,
  TokenKey.USDC_BNB,
  TokenKey.USDT_BNB,
  TokenKey.BUSD_BSC,
  TokenKey.DAI_BSC,
  TokenKey.USDC_AVALANCHE,
  TokenKey.USDT_AVALANCHE,
  TokenKey.DAI_AVALANCHE,
  TokenKey.USDC_CELO,
  TokenKey.CUSD_CELO,
  TokenKey.USDC_ZKSYNC,
  TokenKey.USDC_ZORA,
  TokenKey.USDC_WORLD_CHAIN,
  TokenKey.USDC_SONEIUM,
  TokenKey.USDC_UNICHAIN,
  TokenKey.USDC_SOLANA,
  TokenKey.USDB_BLAST,
  TokenKey.USDC_SEPOLIA,
  TokenKey.USDC_MONAD,
  TokenKey.AUSD_MONAD,
  TokenKey.USDC_UNICHAIN_SEPOLIA,
])

/**
 * 稳定币 decimals 按 TokenKey 映射（与 packages/uniswap/src/constants/tokens.ts 一致）。
 * 用于 route 中 decimals 为 0 时的修正：先通过 getStablecoinSymbolByChain(chain, address) 得到 key，再取此处 decimals。
 */
export const STABLECOIN_DECIMALS_BY_KEY: Readonly<Record<string, number>> = {
  [TokenKey.USDC]: 6,
  [TokenKey.USDT]: 6,
  [TokenKey.DAI]: 18,
  [TokenKey.USDC_ARBITRUM]: 6,
  [TokenKey.USDT_ARBITRUM_ONE]: 6,
  [TokenKey.DAI_ARBITRUM_ONE]: 18,
  [TokenKey.USDC_BASE]: 6,
  [TokenKey.USDC_OPTIMISM]: 6,
  [TokenKey.USDT_OPTIMISM]: 6,
  [TokenKey.DAI_OPTIMISM]: 18,
  [TokenKey.USDC_POLYGON]: 6,
  [TokenKey.USDT_POLYGON]: 6,
  [TokenKey.DAI_POLYGON]: 18,
  [TokenKey.USDC_BNB]: 18,
  [TokenKey.USDT_BNB]: 18,
  [TokenKey.BUSD_BSC]: 18,
  [TokenKey.DAI_BSC]: 18,
  [TokenKey.USDC_AVALANCHE]: 6,
  [TokenKey.USDT_AVALANCHE]: 6,
  [TokenKey.DAI_AVALANCHE]: 18,
  [TokenKey.USDC_CELO]: 6,
  [TokenKey.CUSD_CELO]: 18,
  [TokenKey.USDC_ZKSYNC]: 6,
  [TokenKey.USDC_ZORA]: 6,
  [TokenKey.USDC_WORLD_CHAIN]: 6,
  [TokenKey.USDC_SONEIUM]: 6,
  [TokenKey.USDC_UNICHAIN]: 6,
  [TokenKey.USDC_SOLANA]: 6,
  [TokenKey.USDB_BLAST]: 18,
  [TokenKey.USDC_SEPOLIA]: 6,
  [TokenKey.USDC_MONAD]: 6,
  [TokenKey.AUSD_MONAD]: 6,
  [TokenKey.USDC_UNICHAIN_SEPOLIA]: 6,
} as const

/** ERC20 常规默认小数位（非稳定币或未知 key 时使用，与 token-lists/sdk-core 语义一致） */
export const DEFAULT_ERC20_DECIMALS = 18

/**
 * 可扩展对象类型，用于 route 中 token / pool 等允许额外字段的形状。
 * 与 [key: string]: unknown 等价，集中定义便于复用（如 convertNativeAddressInRoute、quoteService.types 等）。
 *
 * 与前端 Trading API 类型对应一致：
 * - packages/uniswap/src/data/tradingApi/__generated__/models/TokenInRoute.ts（address, chainId, symbol, decimals, buyFeeBps, sellFeeBps）
 * - V2PoolInRoute / V3PoolInRoute：tokenIn, tokenOut, reserve0/reserve1（V2 的 token + quotient）
 * 使用 ExtensibleRecord 的 TokenInRouteLike / PoolLike 与上述生成类型形状兼容，并允许 API 扩展字段。
 */
export type ExtensibleRecord = Record<string, unknown>
