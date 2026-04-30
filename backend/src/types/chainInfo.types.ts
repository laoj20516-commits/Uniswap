/**
 * Backend Chain Info Types
 *
 * 🎯 完全匹配前端 UniverseChainInfo 接口结构
 * Fully matches frontend UniverseChainInfo interface structure
 *
 * ─── 与前端保持一致性（Source of truth）────────────────────────────────────────
 * Frontend source of truth: packages/uniswap/src/features/chains/types.ts
 *
 * 本文件必须与前端 types.ts 中以下定义保持一致：
 * - RPCType, NetworkLayer, RetryOptions（枚举/接口字面量一致）
 * - BackendChain → BackendChainConfig（chain, backendSupported, isSecondaryChain, nativeTokenBackendAddress）
 * - UniverseChainInfo 相关形状：explorer { name, url, apiURL? }, nativeCurrency.address, wrappedNativeCurrency.address
 * - GqlChainId = Exclude<Chain, UnknownChain | EthereumGoerli>（由 GraphQL 生成与 client 映射保证）
 *
 * 另见：chainInfo.ts (UNIVERSE_CHAIN_INFO)、addresses.ts (getNativeAddress)、tokens.ts (WRAPPED_NATIVE_CURRENCY)
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Key fields that MUST match frontend:
 * - nativeCurrency.address: Frontend-expected native token address (usually DEFAULT_NATIVE_ADDRESS)
 * - wrappedNativeCurrency.address: Wrapped native token contract address (e.g., WETH)
 */

import type { Chain } from './chain.js'
import { Chain as ChainEnum } from './chain.js'
import type { ChainId } from './tradingApi.js'
import {
  getNativeAddress,
  getWrappedNativeAddressByChain,
  getChainAddressInfo,
  getWeth9ForChainId,
  getStablecoinAddressByChain,
  NativeCurrencyName,
} from '../constants/chainAddresses.js'
import { TokenKey } from '../constants/tokenKeys.js'
// ✅ chainId → Chain 统一使用 chainAddresses（与 convertNativeAddressInRoute、localDataService、quoteService 一致）
import { getChainFromChainId as getChainFromChainIdFromChainAddresses } from '../constants/chainAddresses.js'
// ✅ 使用 getChainId 函数来获取 chainId（Chain → chainId）
import { getChainId } from '../graphql/client.js'
// ✅ 与前端 chainInfo 一致：RPC 列表为 [QuickNode, fallback].filter(Boolean)，无空串
import { getResolvedRpcUrlList } from '../utils/rpcConfig.js'

// ============================================================================
// Enums (matching frontend)
// ============================================================================

/**
 * RPC Type Enum
 * ✅ 完全匹配前端 RPCType
 */
export enum RPCType {
  Public = 'public',
  Private = 'private',
  PublicAlt = 'public_alternative',
  Interface = 'interface',
  Fallback = 'fallback',
  Default = 'default',
}

/**
 * Network Layer Enum
 * ✅ 完全匹配前端 NetworkLayer
 */
export enum NetworkLayer {
  L1 = 0,
  L2 = 1,
}

/**
 * Retry Options Interface
 * ✅ 完全匹配前端 RetryOptions
 * Frontend: interface RetryOptions { n: number, minWait: number, maxWait: number }
 */
export interface RetryOptions {
  n: number
  minWait: number
  maxWait: number
}

// ============================================================================
// Supporting Types
// ============================================================================

/**
 * Chain RPC URLs
 * ✅ 完全匹配前端 ChainRPCUrls
 * Frontend: type ChainRPCUrls = { http: string[] }
 */
type ChainRPCUrls = {
  http: string[] // ✅ 完全匹配前端：http 是 string[]，没有 readonly
}

/**
 * Backend Chain Configuration
 * ✅ 完全匹配前端 BackendChain
 * Frontend: interface BackendChain { chain: GqlChainId, backendSupported: boolean, ... }
 * Note: Frontend fields are not readonly, but we use readonly for immutability best practices
 */
export interface BackendChainConfig {
  /** GraphQL Chain ID (backend Chain enum, maps to frontend GqlChainId) */
  readonly chain: Chain
  /**
   * Set to false if the chain is not available on Explore.
   */
  readonly backendSupported: boolean
  /**
   * Set to true if the chain does not have a specific GQLChain. Eg: Optimism-Goerli.
   */
  readonly isSecondaryChain: boolean
  /**
   * Used for spot token prices
   */
  readonly nativeTokenBackendAddress: string | undefined
}

/**
 * Explorer Information
 * ✅ 完全匹配前端 UniverseChainInfo.explorer
 */
export interface ExplorerInfo {
  readonly name: string
  readonly url: `${string}/`
  readonly apiURL?: string
}

/**
 * Explorer mapping by Chain enum
 * ✅ 同步前端 UNIVERSE_CHAIN_INFO.explorer 配置
 */
export const EXPLORER_INFO_BY_CHAIN: Partial<Record<ChainEnum, ExplorerInfo>> = {
  [ChainEnum.Ethereum]: {
    name: 'Etherscan',
    url: 'https://etherscan.io/',
    apiURL: 'https://api.etherscan.io',
  },
  [ChainEnum.Arbitrum]: {
    name: 'Arbiscan',
    url: 'https://arbiscan.io/',
    apiURL: 'https://api.arbiscan.io',
  },
  [ChainEnum.Avalanche]: {
    name: 'Snowtrace',
    url: 'https://snowtrace.io/',
    apiURL: 'https://api.snowscan.xyz',
  },
  [ChainEnum.Base]: {
    name: 'BaseScan',
    url: 'https://basescan.org/',
    apiURL: 'https://api.basescan.org',
  },
  [ChainEnum.Blast]: {
    name: 'BlastScan',
    url: 'https://blastscan.io/',
    apiURL: 'https://api.blastscan.io',
  },
  [ChainEnum.Bnb]: {
    name: 'BscScan',
    url: 'https://bscscan.com/',
    apiURL: 'https://api.bscscan.com',
  },
  [ChainEnum.Celo]: {
    name: 'Celoscan',
    url: 'https://celoscan.io/',
    apiURL: 'https://api.celoscan.io',
  },
  [ChainEnum.Optimism]: {
    name: 'Etherscan',
    url: 'https://optimistic.etherscan.io/',
    apiURL: 'https://api-optimistic.etherscan.io',
  },
  [ChainEnum.Polygon]: {
    name: 'Polygonscan',
    url: 'https://polygonscan.com/',
    apiURL: 'https://api.polygonscan.com',
  },
  [ChainEnum.Worldchain]: {
    name: 'OKX',
    url: 'https://www.okx.com/web3/explorer/world-chain/',
  },
  [ChainEnum.Zksync]: {
    name: 'zkSync Era Explorer',
    url: 'https://explorer.zksync.io/',
  },
  [ChainEnum.Zora]: {
    name: 'Zora Explorer',
    url: 'https://explorer.zora.energy/',
  },
  [ChainEnum.Unichain]: {
    name: 'Uniscan',
    url: 'https://uniscan.xyz/',
  },
  [ChainEnum.Soneium]: {
    name: 'Soneium Explorer',
    url: 'https://explorer.soneium.org/',
  },
  // For chains not explicitly listed, getBackendChainInfo will fall back to a generic explorer
}

/**
 * Network layer mapping by Chain enum
 * ✅ 同步前端 UNIVERSE_CHAIN_INFO.networkLayer 配置（L1 / L2）
 */
export const CHAIN_NETWORK_LAYER_BY_CHAIN: Partial<Record<ChainEnum, NetworkLayer>> = {
  // L1 mainnets
  [ChainEnum.Ethereum]: NetworkLayer.L1,
  [ChainEnum.Avalanche]: NetworkLayer.L1,
  [ChainEnum.Bnb]: NetworkLayer.L1,
  [ChainEnum.Celo]: NetworkLayer.L1,
  [ChainEnum.Polygon]: NetworkLayer.L1,

  // L1 testnets
  [ChainEnum.EthereumGoerli]: NetworkLayer.L1,
  [ChainEnum.EthereumSepolia]: NetworkLayer.L1,
  [ChainEnum.MonadTestnet]: NetworkLayer.L1,

  // L2 mainnets
  [ChainEnum.Arbitrum]: NetworkLayer.L2,
  [ChainEnum.Base]: NetworkLayer.L2,
  [ChainEnum.Blast]: NetworkLayer.L2,
  [ChainEnum.Optimism]: NetworkLayer.L2,
  [ChainEnum.Soneium]: NetworkLayer.L2,
  [ChainEnum.Unichain]: NetworkLayer.L2,
  [ChainEnum.XLayer]: NetworkLayer.L2,
  [ChainEnum.Worldchain]: NetworkLayer.L2,
  [ChainEnum.Zksync]: NetworkLayer.L2,
  [ChainEnum.Zora]: NetworkLayer.L2,
  [ChainEnum.Solana]: NetworkLayer.L2, // 与 chainInfo[Solana].networkLayer 一致

  // L2 testnets
  [ChainEnum.ArbitrumSepolia]: NetworkLayer.L2,
  [ChainEnum.AstrochainSepolia]: NetworkLayer.L2,
  [ChainEnum.BaseSepolia]: NetworkLayer.L2,

  // UnknownChain: treat as L1 by default (can be refined later if needed)
  [ChainEnum.UnknownChain]: NetworkLayer.L1,
}

/**
 * Additional per-chain metadata to mirror frontend UNIVERSE_CHAIN_INFO
 * ✅ 同步前端的 docs/helpCenterUrl/infoLink/urlParam/supports* 等关键字段
 */
export interface ChainMetaInfo {
  readonly assetRepoNetworkName?: string
  readonly docs?: string
  readonly helpCenterUrl?: string
  readonly infoLink?: string
  readonly infuraPrefix?: string
  readonly interfaceName?: string
  readonly label?: string
  readonly logo?: string
  readonly statusPage?: string
  readonly supportsInterfaceClientSideRouting?: boolean
  readonly supportsGasEstimates?: boolean
  readonly supportsV4?: boolean
  readonly urlParam?: string
  readonly blockPerMainnetEpochForChainId?: number
  readonly blockWaitMsBeforeWarning?: number
}

export const CHAIN_META_BY_CHAIN: Partial<Record<ChainEnum, ChainMetaInfo>> = {
  [ChainEnum.Ethereum]: {
    assetRepoNetworkName: 'ethereum',
    docs: 'https://docs.uniswap.org/',
    helpCenterUrl: undefined,
    infoLink: 'https://app.uniswap.org/explore',
    infuraPrefix: 'mainnet',
    interfaceName: 'mainnet',
    label: 'Ethereum',
    // logo 由前端资源决定，这里保持空字符串占位
    statusPage: undefined,
    supportsInterfaceClientSideRouting: true,
    supportsGasEstimates: true,
    supportsV4: true,
    urlParam: 'ethereum',
    blockPerMainnetEpochForChainId: 1,
    // Frontend: isInterface ? DEFAULT_MS_BEFORE_WARNING : ONE_MINUTE_MS
    // Backend 使用默认 10 分钟预警时间，与 DEFAULT_MS_BEFORE_WARNING 保持一致
    blockWaitMsBeforeWarning: 10 * 60_000,
  },
  [ChainEnum.Arbitrum]: {
    assetRepoNetworkName: 'arbitrum',
    docs: 'https://offchainlabs.com/',
    helpCenterUrl: 'https://help.uniswap.org/en/collections/3137787-uniswap-on-arbitrum',
    infoLink: 'https://app.uniswap.org/explore/tokens/arbitrum',
    infuraPrefix: 'arbitrum-mainnet',
    interfaceName: 'arbitrum',
    label: 'Arbitrum',
    statusPage: undefined,
    supportsInterfaceClientSideRouting: true,
    supportsGasEstimates: true,
    supportsV4: true,
    urlParam: 'arbitrum',
    blockPerMainnetEpochForChainId: 46,
    blockWaitMsBeforeWarning: 10 * 60_000, // DEFAULT_MS_BEFORE_WARNING
  },
  [ChainEnum.Avalanche]: {
    assetRepoNetworkName: 'avalanchec',
    docs: 'https://docs.avax.network/',
    helpCenterUrl: undefined,
    infoLink: 'https://app.uniswap.org/explore/tokens/avalanche',
    infuraPrefix: 'avalanche-mainnet',
    interfaceName: 'avalanche',
    label: 'Avalanche',
    statusPage: undefined,
    supportsInterfaceClientSideRouting: true,
    supportsGasEstimates: true,
    supportsV4: true,
    urlParam: 'avalanche',
    blockPerMainnetEpochForChainId: 6,
    blockWaitMsBeforeWarning: 600_000,
  },
  [ChainEnum.Base]: {
    assetRepoNetworkName: 'base',
    docs: 'https://docs.base.org/docs/',
    helpCenterUrl: undefined,
    infoLink: 'https://app.uniswap.org/explore/tokens/base',
    infuraPrefix: 'base-mainnet',
    interfaceName: 'base',
    label: 'Base',
    statusPage: 'https://status.base.org/',
    supportsInterfaceClientSideRouting: true,
    supportsGasEstimates: true,
    supportsV4: true,
    urlParam: 'base',
    blockPerMainnetEpochForChainId: 6,
    // Frontend: isInterface ? 1500000 : 600000，这里采用后者（服务端场景）
    blockWaitMsBeforeWarning: 600_000,
  },
  [ChainEnum.Blast]: {
    assetRepoNetworkName: 'blast',
    docs: 'https://docs.blast.io',
    helpCenterUrl: undefined,
    infoLink: 'https://app.uniswap.org/explore/tokens/blast',
    infuraPrefix: 'blast-mainnet',
    interfaceName: 'blast',
    label: 'Blast',
    statusPage: undefined,
    supportsInterfaceClientSideRouting: false,
    supportsGasEstimates: true,
    supportsV4: true,
    urlParam: 'blast',
    blockPerMainnetEpochForChainId: 1,
    blockWaitMsBeforeWarning: undefined,
  },
  [ChainEnum.Bnb]: {
    assetRepoNetworkName: 'smartchain',
    docs: 'https://docs.bnbchain.org/',
    helpCenterUrl: undefined,
    infoLink: 'https://app.uniswap.org/explore/tokens/bnb',
    infuraPrefix: undefined,
    interfaceName: 'bnb',
    label: 'BNB Chain',
    statusPage: undefined,
    supportsInterfaceClientSideRouting: true,
    supportsGasEstimates: true,
    supportsV4: true,
    urlParam: 'bnb',
    blockPerMainnetEpochForChainId: 4,
    blockWaitMsBeforeWarning: 600_000,
  },
  [ChainEnum.Celo]: {
    assetRepoNetworkName: 'celo',
    docs: 'https://docs.celo.org/',
    helpCenterUrl: undefined,
    infoLink: 'https://app.uniswap.org/explore/tokens/celo',
    infuraPrefix: 'celo-mainnet',
    interfaceName: 'celo',
    label: 'Celo',
    statusPage: undefined,
    supportsInterfaceClientSideRouting: true,
    supportsGasEstimates: true,
    supportsV4: false,
    urlParam: 'celo',
    blockPerMainnetEpochForChainId: 2,
    blockWaitMsBeforeWarning: 600_000,
  },
  [ChainEnum.EthereumSepolia]: {
    docs: 'https://docs.uniswap.org/',
    helpCenterUrl: undefined,
    infoLink: 'https://app.uniswap.org/explore',
    infuraPrefix: 'sepolia',
    interfaceName: 'sepolia',
    label: 'Sepolia',
    statusPage: undefined,
    supportsInterfaceClientSideRouting: true,
    supportsGasEstimates: false,
    supportsV4: true,
    urlParam: 'ethereum_sepolia',
    blockPerMainnetEpochForChainId: 1,
    blockWaitMsBeforeWarning: undefined,
  },
  [ChainEnum.MonadTestnet]: {
    docs: 'https://docs.monad.xyz/',
    helpCenterUrl: undefined,
    infoLink: 'https://app.uniswap.org/explore',
    interfaceName: 'monad',
    label: 'Monad Testnet',
    statusPage: undefined,
    supportsInterfaceClientSideRouting: true,
    supportsGasEstimates: true,
    supportsV4: false,
    urlParam: 'monad_testnet',
    blockPerMainnetEpochForChainId: 1,
    blockWaitMsBeforeWarning: undefined,
  },
  [ChainEnum.Optimism]: {
    assetRepoNetworkName: 'optimism',
    docs: 'https://optimism.io/',
    helpCenterUrl: 'https://help.uniswap.org/en/collections/3137778-uniswap-on-optimistic-ethereum-oξ',
    infoLink: 'https://app.uniswap.org/explore/tokens/optimism',
    infuraPrefix: 'optimism-mainnet',
    interfaceName: 'optimism',
    label: 'OP Mainnet',
    statusPage: 'https://optimism.io/status',
    supportsInterfaceClientSideRouting: true,
    supportsGasEstimates: true,
    supportsV4: true,
    urlParam: 'optimism',
    blockPerMainnetEpochForChainId: 6,
    // Frontend: isInterface ? 1500000 : 1200000，这里采用 1200000
    blockWaitMsBeforeWarning: 1_200_000,
  },
  [ChainEnum.Polygon]: {
    assetRepoNetworkName: 'polygon',
    docs: 'https://polygon.io/',
    helpCenterUrl: undefined,
    infoLink: 'https://app.uniswap.org/explore/tokens/polygon',
    infuraPrefix: 'polygon-mainnet',
    interfaceName: 'polygon',
    label: 'Polygon',
    statusPage: undefined,
    supportsInterfaceClientSideRouting: true,
    supportsGasEstimates: true,
    supportsV4: true,
    urlParam: 'polygon',
    blockPerMainnetEpochForChainId: 5,
    blockWaitMsBeforeWarning: 600_000,
  },
  [ChainEnum.Soneium]: {
    assetRepoNetworkName: 'soneium',
    docs: 'https://docs.soneium.org/',
    helpCenterUrl: undefined,
    infoLink: 'https://app.uniswap.org/explore/tokens/soneium',
    interfaceName: 'soneium',
    label: 'Soneium',
    statusPage: 'https://status.soneium.org/',
    supportsInterfaceClientSideRouting: true,
    supportsGasEstimates: true,
    supportsV4: true,
    urlParam: 'soneium',
    blockPerMainnetEpochForChainId: 6,
    // Frontend: isInterface ? 1500000 : 1200000，这里采用 1200000
    blockWaitMsBeforeWarning: 1_200_000,
  },
  [ChainEnum.Unichain]: {
    assetRepoNetworkName: 'unichain',
    docs: 'https://docs.unichain.org',
    helpCenterUrl: undefined,
    infoLink: 'https://app.uniswap.org/explore/tokens/unichain',
    infuraPrefix: 'unichain',
    interfaceName: 'unichain',
    label: 'Unichain',
    statusPage: undefined,
    supportsInterfaceClientSideRouting: true,
    supportsGasEstimates: true,
    supportsV4: true,
    urlParam: 'unichain',
    blockPerMainnetEpochForChainId: 6,
    blockWaitMsBeforeWarning: undefined,
  },
  [ChainEnum.Worldchain]: {
    assetRepoNetworkName: 'worldcoin',
    docs: 'https://docs.worldcoin.org/',
    helpCenterUrl: undefined,
    infoLink: 'https://app.uniswap.org/explore/tokens/ethereum/0x163f8c2467924be0ae7b5347228cabf260318753',
    interfaceName: 'worldchain',
    label: 'World Chain',
    statusPage: undefined,
    supportsInterfaceClientSideRouting: false,
    supportsGasEstimates: false,
    supportsV4: true,
    urlParam: 'worldchain',
    blockPerMainnetEpochForChainId: 6,
    blockWaitMsBeforeWarning: undefined,
  },
  [ChainEnum.Zksync]: {
    assetRepoNetworkName: 'zksync',
    docs: 'https://docs.zksync.io/',
    helpCenterUrl: undefined,
    infoLink: 'https://app.uniswap.org/explore/tokens/zksync',
    interfaceName: 'zksync',
    label: 'ZKsync',
    statusPage: undefined,
    supportsInterfaceClientSideRouting: false,
    supportsGasEstimates: false,
    supportsV4: false,
    urlParam: 'zksync',
    blockPerMainnetEpochForChainId: 12,
    blockWaitMsBeforeWarning: 600_000,
  },
  [ChainEnum.Zora]: {
    assetRepoNetworkName: 'zora',
    docs: 'https://docs.zora.co/',
    helpCenterUrl: undefined,
    infoLink: 'https://app.uniswap.org/explore/tokens/zora',
    interfaceName: 'zora',
    label: 'Zora Network',
    statusPage: undefined,
    supportsInterfaceClientSideRouting: false,
    supportsGasEstimates: true,
    supportsV4: true,
    urlParam: 'zora',
    blockPerMainnetEpochForChainId: 6,
    blockWaitMsBeforeWarning: 600_000,
  },
  [ChainEnum.Solana]: {
    assetRepoNetworkName: 'solana',
    docs: 'https://docs.solana.com/',
    helpCenterUrl: undefined,
    infoLink: 'https://app.uniswap.org/explore',
    interfaceName: 'solana',
    label: 'Solana',
    statusPage: undefined,
    supportsInterfaceClientSideRouting: false,
    supportsGasEstimates: false,
    supportsV4: false,
    urlParam: 'solana',
    blockPerMainnetEpochForChainId: 1,
    blockWaitMsBeforeWarning: undefined,
  },
}

/**
 * RPC URLs by Chain enum (simplified mirror of frontend UNIVERSE_CHAIN_INFO.rpcUrls)
 * ✅ 只同步稳定的公共 RPC，不引入 QuickNode/Infura 等带密钥的端点
 */
export type ChainRpcConfig = Partial<{
  [RPCType.Public]: ChainRPCUrls
  [RPCType.Private]: ChainRPCUrls
  [RPCType.PublicAlt]: ChainRPCUrls
  [RPCType.Default]: ChainRPCUrls
  [RPCType.Fallback]: ChainRPCUrls
  [RPCType.Interface]: ChainRPCUrls
}>

export const CHAIN_RPC_URLS_BY_CHAIN: Partial<Record<ChainEnum, ChainRpcConfig>> = {
  [ChainEnum.Ethereum]: {
    [RPCType.Public]: { http: ['https://rpc.ankr.com/eth'] },
    [RPCType.Default]: { http: ['https://rpc.ankr.com/eth'] },
    [RPCType.Fallback]: {
      http: ['https://rpc.ankr.com/eth', 'https://eth-mainnet.public.blastapi.io'],
    },
    [RPCType.Interface]: { http: ['https://rpc.ankr.com/eth'] },
  },
  [ChainEnum.Arbitrum]: {
    [RPCType.Public]: { http: ['https://arb1.arbitrum.io/rpc'] },
    [RPCType.PublicAlt]: { http: ['https://arb1.arbitrum.io/rpc'] },
    [RPCType.Default]: { http: ['https://arb1.arbitrum.io/rpc'] },
    [RPCType.Fallback]: { http: ['https://arbitrum.public-rpc.com'] },
    [RPCType.Interface]: { http: ['https://arb1.arbitrum.io/rpc'] },
  },
  [ChainEnum.Avalanche]: {
    [RPCType.Public]: { http: ['https://api.avax.network/ext/bc/C/rpc'] },
    [RPCType.Default]: { http: ['https://api.avax.network/ext/bc/C/rpc'] },
    [RPCType.Interface]: { http: ['https://api.avax.network/ext/bc/C/rpc'] },
  },
  [ChainEnum.Base]: {
    [RPCType.Public]: { http: ['https://base-rpc.publicnode.com/'] },
    [RPCType.Default]: { http: ['https://base-rpc.publicnode.com/'] },
    [RPCType.Fallback]: { http: ['https://mainnet.base.org/', 'https://1rpc.io/base', 'https://base.meowrpc.com'] },
    [RPCType.Interface]: { http: ['https://base-rpc.publicnode.com/'] },
  },
  [ChainEnum.Blast]: {
    [RPCType.Public]: { http: ['https://rpc.blast.io/'] },
    [RPCType.Default]: { http: ['https://rpc.blast.io/'] },
    [RPCType.Interface]: { http: ['https://rpc.blast.io/'] },
  },
  [ChainEnum.Bnb]: {
    [RPCType.Public]: { http: ['https://bsc-dataseed1.bnbchain.org'] },
    [RPCType.Default]: { http: ['https://bsc-dataseed1.bnbchain.org'] },
    [RPCType.Interface]: { http: ['https://bsc-dataseed1.bnbchain.org'] },
  },
  [ChainEnum.Celo]: {
    [RPCType.Public]: { http: ['https://forno.celo.org'] },
    [RPCType.Default]: { http: ['https://forno.celo.org'] },
    [RPCType.Interface]: { http: ['https://forno.celo.org'] },
  },
  [ChainEnum.EthereumSepolia]: {
    [RPCType.Public]: { http: ['https://rpc.sepolia.org/'] },
    [RPCType.Default]: { http: ['https://rpc.sepolia.org/'] },
    [RPCType.Fallback]: {
      http: [
        'https://rpc.sepolia.org/',
        'https://rpc2.sepolia.org/',
        'https://rpc.sepolia.online/',
        'https://www.sepoliarpc.space/',
        'https://rpc-sepolia.rockx.com/',
        'https://rpc.bordel.wtf/sepolia',
      ],
    },
    [RPCType.Interface]: { http: ['https://rpc.sepolia.org/'] },
  },
  [ChainEnum.MonadTestnet]: {
    // 使用占位 RPC，前端依赖 QuickNode，这里提供简单的公共占位
    [RPCType.Public]: { http: ['https://rpc.monad-testnet.chain'] },
    [RPCType.Default]: { http: ['https://rpc.monad-testnet.chain'] },
    [RPCType.Interface]: { http: ['https://rpc.monad-testnet.chain'] },
  },
  [ChainEnum.Optimism]: {
    [RPCType.Public]: { http: ['https://mainnet.optimism.io/'] },
    [RPCType.PublicAlt]: { http: ['https://mainnet.optimism.io'] },
    [RPCType.Default]: { http: ['https://mainnet.optimism.io/'] },
    [RPCType.Fallback]: { http: ['https://rpc.ankr.com/optimism'] },
    [RPCType.Interface]: { http: ['https://mainnet.optimism.io/'] },
  },
  [ChainEnum.Polygon]: {
    [RPCType.Public]: { http: ['https://polygon-rpc.com/'] },
    [RPCType.PublicAlt]: { http: ['https://polygon-rpc.com/'] },
    [RPCType.Default]: { http: ['https://polygon-rpc.com/'] },
    [RPCType.Interface]: { http: ['https://polygon-rpc.com/'] },
  },
  [ChainEnum.Soneium]: {
    [RPCType.Public]: { http: ['https://rpc.soneium.org'] },
    [RPCType.Default]: { http: ['https://rpc.soneium.org'] },
    [RPCType.Interface]: { http: ['https://rpc.soneium.org'] },
  },
  [ChainEnum.Unichain]: {
    [RPCType.Public]: { http: ['https://mainnet.unichain.org'] },
    [RPCType.Default]: { http: ['https://mainnet.unichain.org'] },
    [RPCType.Interface]: { http: ['https://mainnet.unichain.org'] },
  },
  [ChainEnum.Worldchain]: {
    [RPCType.Public]: { http: ['https://worldchain-mainnet.g.alchemy.com/public'] },
    [RPCType.Default]: { http: ['https://worldchain-mainnet.g.alchemy.com/public'] },
    [RPCType.Interface]: { http: ['https://worldchain-mainnet.g.alchemy.com/public'] },
  },
  [ChainEnum.Zksync]: {
    [RPCType.Public]: { http: ['https://mainnet.era.zksync.io/'] },
    [RPCType.Default]: { http: ['https://mainnet.era.zksync.io/'] },
    [RPCType.Interface]: { http: ['https://mainnet.era.zksync.io/'] },
  },
  [ChainEnum.Zora]: {
    [RPCType.Public]: { http: ['https://rpc.zora.energy/'] },
    [RPCType.Default]: { http: ['https://rpc.zora.energy/'] },
    [RPCType.Interface]: { http: ['https://rpc.zora.energy/'] },
  },
  [ChainEnum.Solana]: {
    [RPCType.Public]: {
      http: ['https://api.mainnet-beta.solana.com', 'https://solana-api.projectserum.com'],
    },
    [RPCType.Default]: {
      http: ['https://api.mainnet-beta.solana.com', 'https://solana-api.projectserum.com'],
    },
    [RPCType.Interface]: {
      http: ['https://api.mainnet-beta.solana.com', 'https://solana-api.projectserum.com'],
    },
  },
}

/**
 * Stablecoins & spot price configuration by Chain enum
 * ✅ 尽量复用 getStablecoinAddressByChain，地址与 STABLECOIN_ADDRESSES 保持一致
 * ✅ 数量与前端 UNIVERSE_CHAIN_INFO 中的 stablecoins / spotPriceStablecoinAmount 对齐（主链）
 */
export const CHAIN_STABLECOINS_BY_CHAIN: Partial<Record<ChainEnum, ChainStablecoinConfig>> = {
  [ChainEnum.Ethereum]: {
    stablecoins: [
      {
        address: getStablecoinAddressByChain(ChainEnum.Ethereum, TokenKey.USDC)!,
        symbol: 'USDC',
        decimals: 6,
        name: 'USD Coin',
      },
      {
        address: getStablecoinAddressByChain(ChainEnum.Ethereum, TokenKey.DAI)!,
        symbol: 'DAI',
        decimals: 18,
        name: 'Dai Stablecoin',
      },
      {
        address: getStablecoinAddressByChain(ChainEnum.Ethereum, TokenKey.USDT)!,
        symbol: 'USDT',
        decimals: 6,
        name: 'Tether USD',
      },
    ],
    spotPriceStablecoinAmount: {
      // Frontend: CurrencyAmount.fromRawAmount(USDC, 100_000e6)
      // 100_000 * 10^6 = 100000000000
      amount: '100000000000',
      decimals: 6,
      currency: {
        address: getStablecoinAddressByChain(ChainEnum.Ethereum, TokenKey.USDC)!,
        symbol: 'USDC',
        decimals: 6,
      },
    },
  },
  [ChainEnum.Arbitrum]: {
    stablecoins: [
      {
        address: getStablecoinAddressByChain(ChainEnum.Arbitrum, TokenKey.USDC_ARBITRUM)!,
        symbol: 'USDC',
        decimals: 6,
        name: 'USD Coin',
      },
      {
        address: getStablecoinAddressByChain(ChainEnum.Arbitrum, TokenKey.DAI_ARBITRUM_ONE)!,
        symbol: 'DAI',
        decimals: 18,
        name: 'Dai Stablecoin',
      },
    ],
    spotPriceStablecoinAmount: {
      // Frontend: CurrencyAmount.fromRawAmount(USDC_ARBITRUM, 10_000e6)
      amount: '10000000000', // 10_000 * 1e6
      decimals: 6,
      currency: {
        address: getStablecoinAddressByChain(ChainEnum.Arbitrum, TokenKey.USDC_ARBITRUM)!,
        symbol: 'USDC',
        decimals: 6,
      },
    },
  },
  [ChainEnum.Avalanche]: {
    stablecoins: [
      {
        address: getStablecoinAddressByChain(ChainEnum.Avalanche, TokenKey.USDC_AVALANCHE)!,
        symbol: 'USDC',
        decimals: 6,
        name: 'USD Coin',
      },
    ],
    spotPriceStablecoinAmount: {
      // Frontend: CurrencyAmount.fromRawAmount(USDC_AVALANCHE, 10_000e6)
      amount: '10000000000',
      decimals: 6,
      currency: {
        address: getStablecoinAddressByChain(ChainEnum.Avalanche, TokenKey.USDC_AVALANCHE)!,
        symbol: 'USDC',
        decimals: 6,
      },
    },
  },
  [ChainEnum.Base]: {
    stablecoins: [
      {
        address: getStablecoinAddressByChain(ChainEnum.Base, TokenKey.USDC_BASE)!,
        symbol: 'USDC',
        decimals: 6,
        name: 'USD Coin',
      },
    ],
    spotPriceStablecoinAmount: {
      // Frontend: CurrencyAmount.fromRawAmount(USDC_BASE, 10_000e6)
      amount: '10000000000',
      decimals: 6,
      currency: {
        address: getStablecoinAddressByChain(ChainEnum.Base, TokenKey.USDC_BASE)!,
        symbol: 'USDC',
        decimals: 6,
      },
    },
  },
  [ChainEnum.Blast]: {
    stablecoins: [
      {
        address: getStablecoinAddressByChain(ChainEnum.Blast, TokenKey.USDB_BLAST)!,
        symbol: 'USDB',
        decimals: 18,
        name: 'USDB',
      },
    ],
    spotPriceStablecoinAmount: {
      // Frontend: CurrencyAmount.fromRawAmount(USDB_BLAST, 10_000e18)
      amount: '10000000000000000000000', // 10_000 * 1e18
      decimals: 18,
      currency: {
        address: getStablecoinAddressByChain(ChainEnum.Blast, TokenKey.USDB_BLAST)!,
        symbol: 'USDB',
        decimals: 18,
      },
    },
  },
  [ChainEnum.Bnb]: {
    stablecoins: [
      {
        address: getStablecoinAddressByChain(ChainEnum.Bnb, TokenKey.USDC_BNB)!,
        symbol: 'USDC',
        decimals: 18,
        name: 'USD Coin',
      },
    ],
    spotPriceStablecoinAmount: {
      // Frontend: CurrencyAmount.fromRawAmount(USDC_BNB, 100e18)
      amount: '100000000000000000000', // 100 * 1e18
      decimals: 18,
      currency: {
        address: getStablecoinAddressByChain(ChainEnum.Bnb, TokenKey.USDC_BNB)!,
        symbol: 'USDC',
        decimals: 18,
      },
    },
  },
  [ChainEnum.Celo]: {
    stablecoins: [
      {
        address: getStablecoinAddressByChain(ChainEnum.Celo, TokenKey.CUSD_CELO)!,
        symbol: 'cUSD',
        decimals: 18,
        name: 'Celo Dollar',
      },
      {
        address: getStablecoinAddressByChain(ChainEnum.Celo, TokenKey.USDC_CELO)!,
        symbol: 'USDC',
        decimals: 6,
        name: 'USD Coin',
      },
    ],
    spotPriceStablecoinAmount: {
      // Frontend: CurrencyAmount.fromRawAmount(CUSD_CELO, 10_000e18)
      amount: '10000000000000000000000', // 10_000 * 1e18
      decimals: 18,
      currency: {
        address: getStablecoinAddressByChain(ChainEnum.Celo, TokenKey.CUSD_CELO)!,
        symbol: 'cUSD',
        decimals: 18,
      },
    },
  },
  [ChainEnum.EthereumSepolia]: {
    stablecoins: [
      {
        address: getStablecoinAddressByChain(ChainEnum.EthereumSepolia, TokenKey.USDC_SEPOLIA)!,
        symbol: 'USDC',
        decimals: 6,
        name: 'USD Coin',
      },
    ],
    spotPriceStablecoinAmount: {
      // Frontend: CurrencyAmount.fromRawAmount(USDC_SEPOLIA, 100e6)
      amount: '100000000', // 100 * 1e6
      decimals: 6,
      currency: {
        address: getStablecoinAddressByChain(ChainEnum.EthereumSepolia, TokenKey.USDC_SEPOLIA)!,
        symbol: 'USDC',
        decimals: 6,
      },
    },
  },
  [ChainEnum.MonadTestnet]: {
    stablecoins: [
      {
        address: getStablecoinAddressByChain(ChainEnum.MonadTestnet, TokenKey.USDT_MONAD_TESTNET)!,
        symbol: 'USDT',
        decimals: 6,
        name: 'Tether USD',
      },
    ],
    spotPriceStablecoinAmount: {
      // Frontend: CurrencyAmount.fromRawAmount(USDT_MONAD_TESTNET, 10_000e6)
      amount: '10000000000',
      decimals: 6,
      currency: {
        address: getStablecoinAddressByChain(ChainEnum.MonadTestnet, TokenKey.USDT_MONAD_TESTNET)!,
        symbol: 'USDT',
        decimals: 6,
      },
    },
  },
  [ChainEnum.Optimism]: {
    stablecoins: [
      {
        address: getStablecoinAddressByChain(ChainEnum.Optimism, TokenKey.USDC_OPTIMISM)!,
        symbol: 'USDC',
        decimals: 6,
        name: 'USD Coin',
      },
      {
        address: getStablecoinAddressByChain(ChainEnum.Optimism, TokenKey.DAI_OPTIMISM)!,
        symbol: 'DAI',
        decimals: 18,
        name: 'Dai Stablecoin',
      },
    ],
    spotPriceStablecoinAmount: {
      // Frontend: CurrencyAmount.fromRawAmount(USDC_OPTIMISM, 10_000e6)
      amount: '10000000000',
      decimals: 6,
      currency: {
        address: getStablecoinAddressByChain(ChainEnum.Optimism, TokenKey.USDC_OPTIMISM)!,
        symbol: 'USDC',
        decimals: 6,
      },
    },
  },
  [ChainEnum.Polygon]: {
    stablecoins: [
      {
        address: getStablecoinAddressByChain(ChainEnum.Polygon, TokenKey.USDC_POLYGON)!,
        symbol: 'USDC',
        decimals: 6,
        name: 'USD Coin',
      },
      {
        address: getStablecoinAddressByChain(ChainEnum.Polygon, TokenKey.DAI_POLYGON)!,
        symbol: 'DAI',
        decimals: 18,
        name: 'Dai Stablecoin',
      },
    ],
    spotPriceStablecoinAmount: {
      // Frontend: CurrencyAmount.fromRawAmount(USDC_POLYGON, 10_000e6)
      amount: '10000000000',
      decimals: 6,
      currency: {
        address: getStablecoinAddressByChain(ChainEnum.Polygon, TokenKey.USDC_POLYGON)!,
        symbol: 'USDC',
        decimals: 6,
      },
    },
  },
  [ChainEnum.Soneium]: {
    stablecoins: [
      {
        address: getStablecoinAddressByChain(ChainEnum.Soneium, TokenKey.USDC_SONEIUM)!,
        symbol: 'USDC',
        decimals: 6,
        name: 'USD Coin',
      },
    ],
    spotPriceStablecoinAmount: {
      // Frontend: CurrencyAmount.fromRawAmount(USDC_SONEIUM, 10_000e6)
      amount: '10000000000',
      decimals: 6,
      currency: {
        address: getStablecoinAddressByChain(ChainEnum.Soneium, TokenKey.USDC_SONEIUM)!,
        symbol: 'USDC',
        decimals: 6,
      },
    },
  },
  [ChainEnum.Unichain]: {
    stablecoins: [
      {
        address: getStablecoinAddressByChain(ChainEnum.Unichain, TokenKey.USDC_UNICHAIN)!,
        symbol: 'USDC',
        decimals: 6,
        name: 'USD Coin',
      },
    ],
    spotPriceStablecoinAmount: {
      // Frontend: CurrencyAmount.fromRawAmount(USDC_UNICHAIN, 10_000e6)
      amount: '10000000000',
      decimals: 6,
      currency: {
        address: getStablecoinAddressByChain(ChainEnum.Unichain, TokenKey.USDC_UNICHAIN)!,
        symbol: 'USDC',
        decimals: 6,
      },
    },
  },
  [ChainEnum.Worldchain]: {
    stablecoins: [
      {
        address: getStablecoinAddressByChain(ChainEnum.Worldchain, TokenKey.USDC_WORLD_CHAIN)!,
        symbol: 'USDC',
        decimals: 6,
        name: 'USD Coin',
      },
    ],
    spotPriceStablecoinAmount: {
      // Frontend: CurrencyAmount.fromRawAmount(USDC_WORLD_CHAIN, 10_000e6)
      amount: '10000000000',
      decimals: 6,
      currency: {
        address: getStablecoinAddressByChain(ChainEnum.Worldchain, TokenKey.USDC_WORLD_CHAIN)!,
        symbol: 'USDC',
        decimals: 6,
      },
    },
  },
  [ChainEnum.Zksync]: {
    stablecoins: [
      {
        address: getStablecoinAddressByChain(ChainEnum.Zksync, TokenKey.USDC_ZKSYNC)!,
        symbol: 'USDC',
        decimals: 6,
        name: 'USD Coin',
      },
    ],
    spotPriceStablecoinAmount: {
      // Frontend: CurrencyAmount.fromRawAmount(USDC_ZKSYNC, 10_000e6)
      amount: '10000000000',
      decimals: 6,
      currency: {
        address: getStablecoinAddressByChain(ChainEnum.Zksync, TokenKey.USDC_ZKSYNC)!,
        symbol: 'USDC',
        decimals: 6,
      },
    },
  },
  [ChainEnum.Zora]: {
    stablecoins: [
      {
        address: getStablecoinAddressByChain(ChainEnum.Zora, TokenKey.USDC_ZORA)!,
        symbol: 'USDC',
        decimals: 6,
        name: 'USD Coin',
      },
    ],
    spotPriceStablecoinAmount: {
      // Frontend: CurrencyAmount.fromRawAmount(USDC_ZORA, 10_000e6)
      amount: '10000000000',
      decimals: 6,
      currency: {
        address: getStablecoinAddressByChain(ChainEnum.Zora, TokenKey.USDC_ZORA)!,
        symbol: 'USDC',
        decimals: 6,
      },
    },
  },
  [ChainEnum.Solana]: {
    stablecoins: [
      {
        address: getStablecoinAddressByChain(ChainEnum.Solana, TokenKey.USDC_SOLANA)!,
        symbol: 'USDC',
        decimals: 6,
        name: 'USD Coin',
      },
    ],
    spotPriceStablecoinAmount: {
      // Frontend: CurrencyAmount.fromRawAmount(USDC_SOLANA, 10_000e6)
      amount: '10000000000',
      decimals: 6,
      currency: {
        address: getStablecoinAddressByChain(ChainEnum.Solana, TokenKey.USDC_SOLANA)!,
        symbol: 'USDC',
        decimals: 6,
      },
    },
  },
}

/**
 * Native Currency Information
 * ✅ 完全匹配前端 UniverseChainInfo.nativeCurrency
 * Frontend: { name: string, symbol: string, decimals: number, address: string, explorerLink?: string, logo: ImageSourcePropType }
 */
export interface NativeCurrencyInfo {
  readonly name: string // 'Goerli ETH',
  readonly symbol: string // 'gorETH',
  readonly decimals: number // 18,
  readonly address: string // DEFAULT_NATIVE_ADDRESS for most EVM chains
  readonly explorerLink?: string // Special override for native ETH explorer link
  readonly logo: string // Logo URL (backend uses string instead of ImageSourcePropType)
}

/**
 * Wrapped Native Currency Information
 * ✅ 完全匹配前端 UniverseChainInfo.wrappedNativeCurrency
 * Frontend: { name: string, symbol: string, decimals: number, address: string }
 */
export interface WrappedNativeCurrencyInfo {
  readonly name: string // 'Wrapped Ether',
  readonly symbol: string // 'WETH',
  readonly decimals: number // 18,
  readonly address: string // '0xb4fbf271143f4fbf7b91a5ded31805e42b2208d6'
}

/**
 * Spot Price Stablecoin Amount
 * ✅ 简化版本，匹配前端 spotPriceStablecoinAmount 的概念
 * Frontend: CurrencyAmount<Token> (from @laotl5342/sdk-core)
 * Simplified version matching frontend spotPriceStablecoinAmount concept
 */
export interface SpotPriceStablecoinAmount {
  readonly amount: string // Amount as string (e.g., "10000000000")
  readonly decimals: number // Decimals (usually 6 for USDC)
  readonly currency: {
    readonly address: string // Stablecoin address
    readonly symbol: string // Stablecoin symbol (e.g., "USDC")
    readonly decimals: number
  }
}

/**
 * Stablecoin Token Info
 * ✅ 简化版本，匹配前端 stablecoins 数组的概念
 * Frontend: Token[] (from @laotl5342/sdk-core)
 * Simplified version matching frontend stablecoins array concept
 */
export interface StablecoinTokenInfo {
  readonly address: string
  readonly symbol: string
  readonly decimals: number
  readonly name: string
}

/**
 * Stablecoin configuration per chain (mirrors frontend stablecoins & spotPriceStablecoinAmount)
 */
export interface ChainStablecoinConfig {
  readonly stablecoins: StablecoinTokenInfo[]
  readonly spotPriceStablecoinAmount: SpotPriceStablecoinAmount
}

// ============================================================================
// Main Interface: UniverseChainInfo (Backend Version)
// ============================================================================

/**
 * Universe Chain Info (Backend Version)
 *
 * 🎯 完全匹配前端 UniverseChainInfo 接口结构
 * Fully matches frontend UniverseChainInfo interface structure
 *
 * This interface is a complete copy of the frontend UniverseChainInfo interface,
 * adapted for backend use (replacing frontend-specific types with backend equivalents).
 *
 * Frontend interface extends WagmiChain, which includes fields like:
 * - id (number - chainId)
 * - name (string)
 * - network (string)
 * - nativeCurrency (basic info)
 * - rpcUrls (basic structure)
 * - blockExplorers
 * - testnet (boolean)
 * - etc.
 *
 * We include all WagmiChain fields plus the additional UniverseChainInfo fields.
 * Note: nativeCurrency and rpcUrls are extended versions that replace the basic WagmiChain versions.
 *
 * ✅ 字段完全匹配前端（按顺序）：
 * 1. id: UniverseChainId → number ✅
 * 2. sdkId: UniswapSDKChainId → number ✅
 * 3. assetRepoNetworkName: string | undefined ✅
 * 4. backendChain: BackendChain → BackendChainConfig ✅
 * 5. blockPerMainnetEpochForChainId: number ✅
 * 6. blockWaitMsBeforeWarning: number | undefined ✅
 * 7. bridge?: string ✅
 * 8. docs: string ✅
 * 9. elementName: ElementNameType → string ✅
 * 10. explorer: { name, url, apiURL? } ✅
 * 11. rpcUrls: { [RPCType.Default]: ChainRPCUrls, ... } ✅
 * 12. helpCenterUrl: string | undefined ✅
 * 13. infoLink: string ✅
 * 14. infuraPrefix: string | undefined ✅
 * 15. interfaceName: string ✅
 * 16. label: string ✅
 * 17. logo: ImageSourcePropType → string ✅
 * 18. nativeCurrency: { name, symbol, decimals, address, explorerLink?, logo } ✅
 * 19. networkLayer: NetworkLayer ✅
 * 20. pendingTransactionsRetryOptions: RetryOptions | undefined ✅
 * 21. spotPriceStablecoinAmount: CurrencyAmount<Token> → SpotPriceStablecoinAmount ✅
 * 22. stablecoins: Token[] → StablecoinTokenInfo[] ✅
 * 23. statusPage?: string ✅
 * 24. supportsInterfaceClientSideRouting: boolean ✅
 * 25. supportsGasEstimates: boolean ✅
 * 26. supportsV4: boolean ✅
 * 27. urlParam: string ✅
 * 28. wrappedNativeCurrency: { name, symbol, decimals, address } ✅
 */
export interface UniverseChainInfo {
  // ============================================================================
  // WagmiChain fields (from extends WagmiChain)
  // ============================================================================
  /**
   * Chain ID (number) - from WagmiChain
   * ✅ 完全匹配前端：id: UniverseChainId (enum value is number)
   */
  readonly id: number
  /** Chain name - from WagmiChain */
  readonly name: string
  /** Network name - from WagmiChain */
  readonly network?: string
  /** Block explorers - from WagmiChain */
  readonly blockExplorers?: {
    readonly default: {
      readonly name: string
      readonly url: string
    }
  }
  /** Testnet flag - from WagmiChain */
  readonly testnet?: boolean

  // ============================================================================
  // UniverseChainInfo specific fields (extended versions replace WagmiChain basic versions)
  // ============================================================================
  /**
   * Backend Chain enum value
   * ✅ 完全匹配前端：chain 字段在后端使用 Chain 枚举（对应前端的 BackendChain.chain: GqlChainId）
   * Note: Frontend doesn't have this field directly, but it's in backendChain.chain
   */
  readonly chain: Chain
  /**
   * Chain ID (number) - same as id but explicit
   * ✅ 完全匹配前端：chainId 字段（前端没有此字段，但 id 就是 chainId）
   */
  readonly chainId: number
  /**
   * SDK Chain ID (number)
   * ✅ 完全匹配前端：sdkId: UniswapSDKChainId (enum value is number)
   */
  readonly sdkId: number
  /** Asset repo network name - Name used to index the network on this repo: https://github.com/Uniswap/assets/ */
  readonly assetRepoNetworkName: string | undefined
  /** Backend chain configuration */
  readonly backendChain: BackendChainConfig
  /** Block per mainnet epoch for chain ID */
  readonly blockPerMainnetEpochForChainId: number
  /** Block wait milliseconds before warning */
  readonly blockWaitMsBeforeWarning: number | undefined
  /** Bridge URL */
  readonly bridge?: string
  /** Documentation URL */
  readonly docs: string
  /** Element name for telemetry */
  readonly elementName: string // Maps to frontend ElementNameType
  /** Explorer information */
  readonly explorer: ExplorerInfo
  /** RPC URLs (extended version - replaces WagmiChain basic rpcUrls) */
  readonly rpcUrls: {
    readonly [RPCType.Default]: ChainRPCUrls
    readonly [RPCType.Private]?: ChainRPCUrls
    readonly [RPCType.Public]?: ChainRPCUrls
    readonly [RPCType.PublicAlt]?: ChainRPCUrls
    readonly [RPCType.Interface]: ChainRPCUrls
    readonly [RPCType.Fallback]?: ChainRPCUrls
  }
  /** Help center URL */
  readonly helpCenterUrl: string | undefined
  /** Info link */
  readonly infoLink: string
  /** Infura prefix */
  readonly infuraPrefix: string | undefined
  /** Interface name */
  readonly interfaceName: string
  /** Chain label */
  readonly label: string
  /** Logo URL (backend uses string instead of ImageSourcePropType) */
  readonly logo: string
  /** Native currency (extended version - replaces WagmiChain basic nativeCurrency) */
  readonly nativeCurrency: NativeCurrencyInfo
  /** Network layer */
  readonly networkLayer: NetworkLayer
  /** Pending transactions retry options */
  readonly pendingTransactionsRetryOptions: RetryOptions | undefined
  /** Spot price stablecoin amount */
  readonly spotPriceStablecoinAmount: SpotPriceStablecoinAmount
  /** Stablecoins array */
  readonly stablecoins: readonly StablecoinTokenInfo[]
  /** Status page URL */
  readonly statusPage?: string
  /** Supports interface client-side routing */
  readonly supportsInterfaceClientSideRouting: boolean
  /** Supports gas estimates */
  readonly supportsGasEstimates: boolean
  /** Supports V4 */
  readonly supportsV4: boolean
  /** URL parameter */
  readonly urlParam: string
  /** Wrapped native currency */
  readonly wrappedNativeCurrency: WrappedNativeCurrencyInfo
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Native Currency Symbol Mapping
 *
 * Maps chain to native currency symbol (ETH, MATIC, BNB, etc.)
 * ✅ 完全匹配前端配置
 */
const NATIVE_CURRENCY_SYMBOLS: Record<Chain, string> = {
  [ChainEnum.Ethereum]: NativeCurrencyName.ETHER,
  [ChainEnum.Arbitrum]: NativeCurrencyName.ETHER,
  [ChainEnum.Optimism]: NativeCurrencyName.ETHER,
  [ChainEnum.Base]: NativeCurrencyName.ETHER,
  [ChainEnum.Blast]: NativeCurrencyName.ETHER,
  [ChainEnum.Zora]: NativeCurrencyName.ETHER,
  [ChainEnum.Zksync]: NativeCurrencyName.ETHER,
  [ChainEnum.Worldchain]: NativeCurrencyName.ETHER,
  [ChainEnum.Soneium]: NativeCurrencyName.ETHER,
  [ChainEnum.Unichain]: NativeCurrencyName.ETHER,
  [ChainEnum.XLayer]: NativeCurrencyName.ETHER,
  [ChainEnum.Avalanche]: NativeCurrencyName.AVAX, // ✅ 完全匹配前端 chainInfo.ts nativeCurrency.symbol
  [ChainEnum.Polygon]: 'POL', // ✅ 完全匹配前端：Polygon 使用 POL 符号
  [ChainEnum.Bnb]: NativeCurrencyName.BNB,
  [ChainEnum.Celo]: NativeCurrencyName.CELO,
  [ChainEnum.Solana]: NativeCurrencyName.SOL,
  [ChainEnum.ArbitrumSepolia]: NativeCurrencyName.ETHER,
  [ChainEnum.BaseSepolia]: NativeCurrencyName.ETHER,
  [ChainEnum.EthereumSepolia]: NativeCurrencyName.ETHER,
  [ChainEnum.EthereumGoerli]: NativeCurrencyName.ETHER,
  [ChainEnum.AstrochainSepolia]: NativeCurrencyName.ETHER,
  [ChainEnum.MonadTestnet]: 'MON',
  [ChainEnum.UnknownChain]: NativeCurrencyName.ETHER,
} as const

/**
 * Native Currency Name Mapping
 *
 * Maps chain to native currency name
 * ✅ 完全匹配前端配置
 */
const NATIVE_CURRENCY_NAMES: Record<Chain, string> = {
  [ChainEnum.Ethereum]: 'Ethereum',
  [ChainEnum.Arbitrum]: 'Arbitrum ETH',
  [ChainEnum.Optimism]: 'Optimistic ETH', // ✅ 完全匹配前端
  [ChainEnum.Base]: 'Base ETH',
  [ChainEnum.Blast]: 'Blast ETH',
  [ChainEnum.Zora]: 'Zora ETH',
  [ChainEnum.Zksync]: 'ZKsync ETH', // ✅ 完全匹配前端 chainInfo.ts nativeCurrency.name
  [ChainEnum.Worldchain]: 'World Chain ETH',
  [ChainEnum.Soneium]: 'Soneium ETH',
  [ChainEnum.Unichain]: 'Unichain ETH',
  [ChainEnum.XLayer]: 'X Layer ETH',
  [ChainEnum.Avalanche]: 'AVAX', // ✅ 完全匹配前端 chainInfo.ts nativeCurrency.name
  [ChainEnum.Polygon]: 'Polygon POL', // ✅ 完全匹配前端
  [ChainEnum.Bnb]: 'Binance Coin',
  [ChainEnum.Celo]: 'Celo',
  [ChainEnum.Solana]: 'Solana',
  [ChainEnum.ArbitrumSepolia]: 'Arbitrum Sepolia ETH',
  [ChainEnum.BaseSepolia]: 'Base Sepolia ETH',
  [ChainEnum.EthereumSepolia]: 'Ethereum Sepolia ETH',
  [ChainEnum.EthereumGoerli]: 'Ethereum Goerli ETH',
  [ChainEnum.AstrochainSepolia]: 'Unichain Sepolia ETH',
  [ChainEnum.MonadTestnet]: 'Monad Testnet MON',
  [ChainEnum.UnknownChain]: 'Ethereum',
} as const

/**
 * Wrapped Native Currency Name Mapping
 * ✅ 完全匹配前端配置
 */
const WRAPPED_NATIVE_CURRENCY_NAMES: Record<Chain, string> = {
  [ChainEnum.Ethereum]: 'Wrapped Ether',
  [ChainEnum.Arbitrum]: 'Wrapped Ether',
  [ChainEnum.Optimism]: 'Wrapped Ether',
  [ChainEnum.Base]: 'Wrapped Ether',
  [ChainEnum.Blast]: 'Wrapped Ether',
  [ChainEnum.Zora]: 'Wrapped Ether',
  [ChainEnum.Zksync]: 'Wrapped Ether',
  [ChainEnum.Worldchain]: 'Wrapped Ether',
  [ChainEnum.Soneium]: 'Wrapped Ether',
  [ChainEnum.Unichain]: 'Wrapped Ether',
  [ChainEnum.XLayer]: 'Wrapped Ether',
  [ChainEnum.Avalanche]: 'Wrapped AVAX',
  [ChainEnum.Polygon]: 'Wrapped POL', // ✅ 完全匹配前端
  [ChainEnum.Bnb]: 'Wrapped BNB',
  [ChainEnum.Celo]: 'CELO', // Celo uses native CELO as wrapped
  [ChainEnum.Solana]: 'Wrapped SOL',
  [ChainEnum.ArbitrumSepolia]: 'Wrapped Ether',
  [ChainEnum.BaseSepolia]: 'Wrapped Ether',
  [ChainEnum.EthereumSepolia]: 'Wrapped Ether',
  [ChainEnum.EthereumGoerli]: 'Wrapped Ether',
  [ChainEnum.AstrochainSepolia]: 'Wrapped Ether',
  [ChainEnum.MonadTestnet]: 'Wrapped Monad',
  [ChainEnum.UnknownChain]: 'Wrapped Ether',
} as const

/**
 * Wrapped Native Currency Symbol Mapping
 * ✅ 完全匹配前端配置
 */
const WRAPPED_NATIVE_CURRENCY_SYMBOLS: Record<Chain, string> = {
  [ChainEnum.Ethereum]: 'WETH',
  [ChainEnum.Arbitrum]: 'WETH',
  [ChainEnum.Optimism]: 'WETH',
  [ChainEnum.Base]: 'WETH',
  [ChainEnum.Blast]: 'WETH',
  [ChainEnum.Zora]: 'WETH',
  [ChainEnum.Zksync]: 'WETH',
  [ChainEnum.Worldchain]: 'WETH',
  [ChainEnum.Soneium]: 'WETH',
  [ChainEnum.Unichain]: 'WETH',
  [ChainEnum.XLayer]: 'WETH',
  [ChainEnum.Avalanche]: 'WAVAX',
  [ChainEnum.Polygon]: 'WPOL', // ✅ 完全匹配前端
  [ChainEnum.Bnb]: 'WBNB',
  [ChainEnum.Celo]: 'CELO',
  [ChainEnum.Solana]: 'WSOL',
  [ChainEnum.ArbitrumSepolia]: 'WETH',
  [ChainEnum.BaseSepolia]: 'WETH',
  [ChainEnum.EthereumSepolia]: 'WETH',
  [ChainEnum.EthereumGoerli]: 'WETH',
  [ChainEnum.AstrochainSepolia]: 'WETH',
  [ChainEnum.MonadTestnet]: 'WMON',
  [ChainEnum.UnknownChain]: 'WETH',
} as const

/**
 * Get native currency information for a chain
 *
 * ✅ 完全匹配前端 nativeCurrency 结构；需要整条链信息时使用 getChainAddressInfo(chain) 与 SDK 一致
 * Fully matches frontend nativeCurrency structure; uses getChainAddressInfo(chain) when full chain info is needed
 *
 * @param chain - Chain enum value
 * @returns Native currency information matching frontend UniverseChainInfo.nativeCurrency
 */
export function getNativeCurrencyInfo(chain: Chain): NativeCurrencyInfo {
  const chainInfo = getChainAddressInfo(chain)
  const address = chainInfo?.nativeAddress ?? getNativeAddress(chain)
  const symbol = NATIVE_CURRENCY_SYMBOLS[chain] || NativeCurrencyName.ETHER
  const name = NATIVE_CURRENCY_NAMES[chain] || 'Ethereum'
  const decimals = chainInfo?.decimals ?? (chain === ChainEnum.Solana ? 9 : 18)

  return {
    name,
    symbol,
    decimals,
    address, // ✅ 完全匹配前端 nativeCurrency.address
    logo: '', // Logo URL (can be populated from chain-specific data if needed)
  }
}

/**
 * Get wrapped native currency information for a chain
 *
 * ✅ 完全匹配前端 wrappedNativeCurrency 结构；需要整条链信息时使用 getChainAddressInfo(chain) 与 SDK 一致
 * Fully matches frontend wrappedNativeCurrency structure; uses getChainAddressInfo(chain) when full chain info is needed
 *
 * @param chain - Chain enum value
 * @returns Wrapped native currency information matching frontend UniverseChainInfo.wrappedNativeCurrency
 */
export function getWrappedNativeCurrencyInfo(chain: Chain): WrappedNativeCurrencyInfo {
  const chainId = getChainId(chain)
  const weth9 = getWeth9ForChainId(chainId)
  if (weth9) {
    return { name: weth9.name, symbol: weth9.symbol, decimals: weth9.decimals, address: weth9.address }
  }
  const chainInfo = getChainAddressInfo(chain)
  const address = chainInfo?.wrappedAddress ?? getWrappedNativeAddressByChain(chain)
  const symbol = chainInfo?.wrappedSymbol ?? (WRAPPED_NATIVE_CURRENCY_SYMBOLS[chain] || 'WETH')
  const name = WRAPPED_NATIVE_CURRENCY_NAMES[chain] || 'Wrapped Ether'
  const decimals = chainInfo?.decimals ?? (chain === ChainEnum.Solana ? 9 : 18)

  return {
    name,
    symbol,
    decimals,
    address, // ✅ 完全匹配前端 wrappedNativeCurrency.address
  }
}

/**
 * Get complete backend chain info for a chain
 *
 * 🎯 完全匹配前端 UniverseChainInfo 接口结构
 * Fully matches frontend UniverseChainInfo interface structure
 *
 * This function returns a UniverseChainInfo object that mirrors the frontend
 * UniverseChainInfo structure, ensuring complete consistency.
 *
 * Note: This is a simplified implementation that provides the core fields.
 * Full implementation would require additional data sources for all fields.
 *
 * @param chain - Chain enum value
 * @param chainId - Chain ID (number, optional - will be derived from chain if not provided)
 * @returns Backend chain info matching frontend UniverseChainInfo structure
 */
export function getBackendChainInfo(chain: Chain, chainId?: number): Partial<UniverseChainInfo> {
  // ✅ 使用 getChainId 函数来获取 chainId，而不是直接使用 CHAIN_ID_TO_CHAIN 进行反向查找
  // Use getChainId function to get chainId, instead of directly using CHAIN_ID_TO_CHAIN for reverse lookup
  let actualChainId = chainId
  if (actualChainId === undefined) {
    try {
      // ✅ 使用 getChainId 函数（从 client.js 导出）来获取 chainId
      const chainIdValue = getChainId(chain)
      if (chainIdValue !== null && chainIdValue !== undefined) {
        actualChainId = Number(chainIdValue)
      } else {
        // Fallback: use chain enum value as number (not ideal, but better than undefined)
        actualChainId = 0
      }
    } catch (error) {
      // If getChainId fails, fallback to 0
      actualChainId = 0
    }
  }

  const meta = CHAIN_META_BY_CHAIN[chain]
  const rpcConfig = CHAIN_RPC_URLS_BY_CHAIN[chain]
  const stablecoinConfig = CHAIN_STABLECOINS_BY_CHAIN[chain]

  // ✅ 与前端 chainInfo 一致：Default/Interface 使用 [QuickNode, fallback].filter(Boolean)，避免空串
  const resolvedList = getResolvedRpcUrlList(actualChainId)
  const defaultRpc: ChainRPCUrls =
    resolvedList.length > 0 ? { http: resolvedList } : (rpcConfig?.[RPCType.Default] ?? { http: [] })
  const interfaceRpc: ChainRPCUrls =
    resolvedList.length > 0 ? { http: resolvedList } : (rpcConfig?.[RPCType.Interface] ?? { http: [] })

  return {
    // WagmiChain fields
    id: actualChainId,
    name: NATIVE_CURRENCY_NAMES[chain] || 'Unknown Chain',
    testnet: false, // Can be enhanced to detect testnets

    // UniverseChainInfo specific fields
    chain,
    chainId: actualChainId,
    sdkId: actualChainId, // Simplified: same as chainId
    assetRepoNetworkName: meta?.assetRepoNetworkName,
    backendChain: {
      chain,
      backendSupported: true,
      isSecondaryChain: false,
      nativeTokenBackendAddress: undefined,
    },
    blockPerMainnetEpochForChainId: meta?.blockPerMainnetEpochForChainId ?? 1,
    blockWaitMsBeforeWarning: meta?.blockWaitMsBeforeWarning,
    docs: meta?.docs ?? '',
    elementName: chain, // Simplified: use chain enum as element name (frontend使用 ElementNameType，这里用 Chain 字符串占位)
    explorer: EXPLORER_INFO_BY_CHAIN[chain] ?? {
      name: 'Explorer',
      url: 'https://example.com/' as `${string}/`,
    },
    rpcUrls: {
      [RPCType.Default]: defaultRpc,
      ...(rpcConfig?.[RPCType.Public] && { [RPCType.Public]: rpcConfig[RPCType.Public]! }),
      ...(rpcConfig?.[RPCType.Private] && { [RPCType.Private]: rpcConfig[RPCType.Private]! }),
      ...(rpcConfig?.[RPCType.PublicAlt] && { [RPCType.PublicAlt]: rpcConfig[RPCType.PublicAlt]! }),
      ...(rpcConfig?.[RPCType.Fallback] && { [RPCType.Fallback]: rpcConfig[RPCType.Fallback]! }),
      [RPCType.Interface]: interfaceRpc,
    },
    helpCenterUrl: meta?.helpCenterUrl,
    infoLink: meta?.infoLink ?? '',
    infuraPrefix: meta?.infuraPrefix,
    interfaceName: meta?.interfaceName ?? chain.toLowerCase(),
    label: meta?.label ?? chain,
    logo: meta?.logo ?? '', // Logo URL（后端暂时不加载前端图片资源）
    nativeCurrency: getNativeCurrencyInfo(chain), // ✅ 完全匹配前端 nativeCurrency
    networkLayer: CHAIN_NETWORK_LAYER_BY_CHAIN[chain] ?? NetworkLayer.L1, // ✅ 使用按链定义的实际 L1/L2
    pendingTransactionsRetryOptions: undefined,
    spotPriceStablecoinAmount:
      stablecoinConfig?.spotPriceStablecoinAmount ??
      ({
        amount: '10000000000',
        decimals: 6,
        currency: {
          address: '',
          symbol: 'USDC',
          decimals: 6,
        },
      } as SpotPriceStablecoinAmount),
    stablecoins: stablecoinConfig?.stablecoins ?? [],
    supportsInterfaceClientSideRouting: meta?.supportsInterfaceClientSideRouting ?? false,
    supportsGasEstimates: meta?.supportsGasEstimates ?? false,
    supportsV4: meta?.supportsV4 ?? false,
    urlParam: meta?.urlParam ?? chain.toLowerCase(),
    wrappedNativeCurrency: getWrappedNativeCurrencyInfo(chain), // ✅ 完全匹配前端 wrappedNativeCurrency
  }
}

/**
 * Get Chain enum from chainId
 *
 * ✅ 与 chainAddresses.getChainFromChainId 一致（单一数据源）
 * Delegates to constants/chainAddresses.js so chainId↔Chain 与 convertNativeAddressInRoute、localDataService、quoteService 一致
 *
 * @param chainId - Chain ID (number or ChainId enum)
 * @returns Chain enum value, or null if chain not found
 */
export function getChainFromChainId(chainId: number | ChainId): Chain | null {
  const chainIdNumber = typeof chainId === 'number' ? chainId : (chainId as unknown as number)
  return getChainFromChainIdFromChainAddresses(chainIdNumber)
}

/**
 * Get complete backend chain info from chainId
 *
 * 🎯 完全匹配前端 UniverseChainInfo 接口结构
 * Fully matches frontend UniverseChainInfo interface structure
 *
 * @param chainId - Chain ID (number)
 * @returns Backend chain info matching frontend UniverseChainInfo structure, or null if chain not found
 */
export function getBackendChainInfoFromChainId(chainId: number): Partial<UniverseChainInfo> | null {
  const chain = getChainFromChainId(chainId)
  if (!chain) {
    return null
  }
  return getBackendChainInfo(chain, chainId)
}

