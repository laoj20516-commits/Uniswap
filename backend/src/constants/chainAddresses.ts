/**
 * Chain Address Constants
 *
 * ✅ 后端与 SDK 类型对齐：本文件中的 chainId、原生/包装地址与 packages/sdk-core/src/entities/types.ts 的
 *    ICurrency / IToken / INativeCurrency 接口一致（chainId 与 SDK ChainId 一致，地址与 WETH9/native 一致）。
 * ✅ 后端与前端完全一致：以以下前端文件为唯一事实来源，任何地址/常量变更须与前端同步
 * Backend MUST match frontend; frontend is source of truth:
 * - packages/uniswap/src/constants/addresses.ts (NATIVE_TOKEN_PLACEHOLDER, BRIDGED_BASE_ADDRESSES_BY_CHAIN / getBridgedBaseAddressesFlat, getNativeAddress/getWrappedNativeAddress)
 * - packages/uniswap/src/constants/tokens.ts (WRAPPED_NATIVE_CURRENCY, stablecoin tokens)
 * - packages/uniswap/src/features/chains/types.ts (UniverseChainId, GqlChainId, BackendChain)
 * - packages/uniswap/src/features/chains/chainInfo.ts (UNIVERSE_CHAIN_INFO.nativeCurrency.address, wrappedNativeCurrency.address)
 *
 * Centralized definitions for native token addresses and wrapped native token addresses across all chains.
 * This file serves as the single source of truth for chain-specific addresses to avoid duplication
 * and ensure consistency across the codebase.
 *
 * 使用约定：地址解析、原生/包装/桥接判断均从本文件导入（getNativeAddress、getBridgeTokenAddressByChainTypeSafe、
 * isBridgedBaseAddress、isBridgeTokenAddress、isKnownBridgeRelatedAddress 等），Trading API、GraphQL、imageProxy 等统一依赖此处。
 *
 * 桥接数据约定：桥接 base / 桥接代币地址的唯一数据源为 packages/token-list-bridge-utils（constants/bridgeLookup）。
 * 本文件从 @laotl5342/token-list-bridge-utils 导入，后端必须与该包保持一致，不得在本文件内硬编码桥接地址。
 *
 * @module constants/chainAddresses
 *
 * ## 原生代币（Native Token）概念
 *
 * ✅ 原生代币是区块链网络本身的原生货币，由区块链协议本身支持，不需要智能合约
 * Native tokens are the native currency of the blockchain network itself, supported by the blockchain protocol, not requiring smart contracts
 *
 * 每个区块链都有自己的原生代币：
 * - Ethereum: ETH（以太币）
 * - Polygon: POL（前端 chainInfo nativeCurrency.symbol）
 * - BNB Chain: BNB
 * - Avalanche: AVAX
 * - Arbitrum: ETH（与以太坊共享）
 * - Base: ETH（与以太坊共享）
 * - Optimism: ETH（与以太坊共享）
 * - Blast: ETH（与以太坊共享）
 * - zkSync Era: ETH（与以太坊共享）
 * - Zora: ETH（与以太坊共享）
 * - World Chain: ETH（与以太坊共享）
 * - Soneium: ETH（与以太坊共享）
 * - Unichain: ETH（与以太坊共享）
 * - Celo: CELO
 * - Solana: SOL
 *
 * 原生代币的特点：
 * - 由区块链协议本身支持，不需要智能合约
 * - 用于支付交易费用（Gas Fee）
 * - 可以直接在链上转账，无需合约调用
 * - 与 ERC-20 等标准代币不同，原生代币是区块链的基础货币
 *
 * ## 包装原生代币（Wrapped Native Token）
 *
 * 为了在 DeFi 协议中使用原生代币，需要将其"包装"成 ERC-20 标准代币：
 * - WETH (Wrapped ETH): 包装的以太币
 * - WPOL (Wrapped POL): 包装的 Polygon POL（前端 chainInfo 使用 symbol WPOL）
 * - WBNB (Wrapped BNB): 包装的 BNB
 * - WAVAX (Wrapped AVAX): 包装的 Avalanche AVAX
 *
 * ## Currency vs Token（概念层 vs 实现层）
 *
 * - **Currency**：抽象层，「能被表示为“钱”的抽象单位」；不关心是否有合约/地址。入口（swap、quote、GraphQL token 查询）都以 Currency 语义处理。
 * - **NativeCurrency**：链原生资产（ETH/POL/BNB…），**没有**链上合约 address；用占位地址在 API 里表示。
 * - **Token**：实现层，有 address 的 Currency（ERC20 / WETH / USDC 等）。WETH = ETH 的 ERC20 形态，Router 内用 WETH 进池子。
 *
 * 本文件中的两个「原生」常量角色：
 *
 * | 常量 | 值 | 角色 |
 * |------|-----|------|
 * | **DEFAULT_NATIVE_ADDRESS** | 见常量定义 | 表示 NativeCurrency 的占位地址（GraphQL、链信息、前端 nativeCurrency.address）。用于「查/表示」原生货币，不是合约地址。 |
 * | **NATIVE_ADDRESS_FOR_TRADING_API** | 0x0000... | Trading API 请求/响应中表示「原生货币」的约定地址。收到此值时与 address 为 undefined 等价，统一按 getNativeAddress(chain) 解析并返回该链原生代币（含 market）。 |
 *
 * 收拢约定：`token(chain, address: undefined)` 与 `token(chain, address: 0x0000...)` 均视为同一条链的 **NativeCurrency**，解析与缓存统一使用 getNativeAddress(chain)（DEFAULT_NATIVE_ADDRESS）。详见 utils/validation.ts 的 parseCurrency。
 *
 * ## 三种原生表示的精准处理（输入→内部→输出）
 * | 输入/场景 | 内部解析/缓存键 | GraphQL Token 返回 address | Trading API 返回 address |
 * |----------|-----------------|----------------------------|--------------------------|
 * | 'ETH' / 符号 | getNativeAddress(chain) | NATIVE_CHAIN_ID ('NATIVE') | 0x0000... |
 * | DEFAULT_NATIVE_ADDRESS | getNativeAddress(chain) | NATIVE_CHAIN_ID ('NATIVE') | 0x0000... |
 * | 0x0000... | getNativeAddress(chain) | NATIVE_CHAIN_ID ('NATIVE') | 0x0000... |
 * | 'NATIVE' | getNativeAddress(chain) | NATIVE_CHAIN_ID ('NATIVE') | 0x0000... |
 * 前端用 token.address === NATIVE_CHAIN_ID 判断原生；Trading API 用 0x0000 表示原生。
 *
 * ## token(chain, address) GraphQL 查询约定
 *
 * | 类型 | 标识方式 | GraphQL 调用示例 | 说明 |
 * |------|----------|------------------|------|
 * | 原生代币 | 仅有 chain | token(chain: ETHEREUM, address: null) | ETH |
 * | 原生代币 | 仅有 chain | token(chain: SOLANA, address: null) | SOL |
 * | ERC20 代币 | chain + 合约地址 | token(chain: BASE, address: "0x833589...") | USDC |
 *
 * 前端 **NATIVE_CHAIN_ID**：表示「这是原生代币」的常量，调用 GraphQL 时传 `address: undefined`，只传 chain，
 * 后端根据 chain 返回对应链的原生代币（parseCurrency 收拢为 isNative + getNativeAddress(chain)）。
 *
 * ## Frontend–Backend 对应表（精准命名与映射）
 *
 * 以下与前端三处定义一一对应，修改时须同步：
 *
 * - packages/uniswap/src/features/chains/types.ts  → UniverseChainId 枚举、SUPPORTED_CHAIN_IDS、GqlChainId
 * - packages/uniswap/src/features/chains/chainInfo.ts → UNIVERSE_CHAIN_INFO[id].nativeCurrency、wrappedNativeCurrency、stablecoins
 * - packages/uniswap/src/constants/tokens.ts       → WRAPPED_NATIVE_CURRENCY[chainId]、所有导出 Token 常量名与地址
 * - backend/src/constants/tokenKeys.ts              → 统一键命名常量（TokenKey、NATIVE_SYMBOLS、WRAPPED_SYMBOLS），与 tokens.ts 键名一致，供引用避免拼写错误
 *
 * 对照检查（前端 → 后端）：
 * - chainInfo[id].stablecoins（Token[]）→ STABLECOIN_ADDRESSES[chain] 键名与 tokens.ts 导出名一致，且包含 chainInfo 未列但 tokens 有的稳定币（如 USDT_OPTIMISM、USDT_POLYGON、USDT_BNB、USDT_AVALANCHE、DAI_AVALANCHE、CUSD_CELO）
 * - chainInfo[id].nativeCurrency.symbol/address → NATIVE_CURRENCY_BY_CHAIN、NATIVE_ADDRESSES、ERC20_ADDRESSES[chain][ETH|POL|BNB|…]
 * - chainInfo[id].wrappedNativeCurrency.symbol/address → WRAPPED_NATIVE_CURRENCY_ADDRESSES、ERC20_ADDRESSES[chain][WETH|WPOL|WBNB|…]
 * - tokens.ts 全部导出（USDC_*、WBTC、UNI、OP、ARB 等）→ ERC20_ADDRESSES 按链覆盖，键名与导出名一致
 *
 * tokens.ts 常用 ERC20 命名（与 STABLECOIN_ADDRESSES / ERC20_ADDRESSES 键名一致）：
 * - STABLECOIN_ADDRESSES：仅稳定币；ERC20_ADDRESSES：全量普通 ERC20（含稳定币、WBTC、UNI、OP、ARB 等）。
 * - Mainnet: USDC, USDC_MAINNET, USDT, DAI, WBTC, MATIC_MAINNET, UNI, LDO, NMR, MNW
 * - Optimism: USDC_OPTIMISM, USDT_OPTIMISM, DAI_OPTIMISM, WBTC_OPTIMISM, OP, UNI
 * - Arbitrum: USDC_ARBITRUM, USDT_ARBITRUM_ONE, DAI_ARBITRUM_ONE, WBTC_ARBITRUM_ONE, ARB
 * - Base: USDC_BASE
 * - Bnb/BSC: USDC_BNB, USDT_BNB, BTC_BSC, ETH_BSC, BUSD_BSC, DAI_BSC
 * - Polygon: USDC_POLYGON, USDT_POLYGON, DAI_POLYGON, WBTC_POLYGON, WETH_POLYGON
 * - Blast: USDB_BLAST
 * - Avalanche: USDC_AVALANCHE, USDT_AVALANCHE, WETH_AVALANCHE, DAI_AVALANCHE
 * - Celo: USDC_CELO, CUSD_CELO, CELO_CELO, PORTAL_ETH_CELO
 * - Zora: USDC_ZORA | World Chain: USDC_WORLD_CHAIN | ZkSync: USDC_ZKSYNC | Solana: USDC_SOLANA
 * - 测试网/扩展: USDC_MONAD, AUSD_MONAD, USDC_SEPOLIA, USDC_UNICHAIN, USDC_UNICHAIN_SEPOLIA, USDC_SONEIUM
 * 链对应的原生货币：NATIVE_CURRENCY_BY_CHAIN[chain] / getNativeCurrencyByChain(chain)，symbol 与 chainInfo.nativeCurrency 一致（ETH/POL/BNB/AVAX/CELO/SOL/MON 等）。
 * WRAPPED_NATIVE_CURRENCY: chainId → WETH/WPOL/WBNB/WAVAX/WSOL 等，与 chainInfo.wrappedNativeCurrency 一致；Polygon 为 WPOL。
 *
 * 链 ID 与 Chain 枚举对应（chainId = UniverseChainId = 后端 ChainId）：
 *
 * | chainId | UniverseChainId (types.ts) | backendChain.chain (GqlChainId) | nativeCurrency.address (chainInfo) | wrappedNativeCurrency.address (chainInfo) |
 * |---------|----------------------------|----------------------------------|-------------------------------------|--------------------------------------------|
 * | 1       | Mainnet                    | Ethereum                        | DEFAULT_NATIVE_ADDRESS              | 0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2 (WETH) |
 * | 137     | Polygon                    | Polygon                         | 0x000...1010 (POL)                  | 0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270 (WPOL) |
 * | 56      | Bnb                        | Bnb                             | 0xb8c77482e45f1f44de1745f52c74426c631bdd52 (BNB) | 0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c (WBNB) |
 * | 42220   | Celo                       | Celo                            | 0x471EcE3750Da237f93B8E339c536989b8978a438 (CELO) | 同上 (CELO) |
 * | 其他 EVM | 见 types.ts                | 见 CHAIN_ID_TO_CHAIN            | DEFAULT_NATIVE_ADDRESS              | 见 WRAPPED_NATIVE_CURRENCY_ADDRESSES / tokens.ts WRAPPED_NATIVE_CURRENCY |
 * | 101     | Solana                     | Solana                          | DEFAULT_NATIVE_ADDRESS             | So11111111111111111111111111111111111111112 (WSOL) |
 *
 * ## 主链 (chainId 1) 与 QuickNode
 *
 * 前端 getQuicknodeChainId(Mainnet) 返回 `''`，**仅用于 QuickNode RPC URL 拼接**（主网无子域名）。后端实现见 `backend/src/utils/rpc.ts`（getQuicknodeChainId 仅在该文件的 getQuicknodeEndpointUrl 中使用）。价格、token、convert 等业务逻辑一律使用 **ChainEnum.Ethereum / getNativeAddress(Ethereum)**，勿使用 QuickNode 的 chain id 字符串。
 *
 * ## 主要导出（与前端命名一致）
 *
 * ### 占位符（与前端同一名称与值）
 * - **NATIVE_CHAIN_ID**：'NATIVE'（apps/web 主名，见 constants/tokens.ts）
 * - **NATIVE_TOKEN_PLACEHOLDER**：同上（packages/uniswap 主名，见 constants/addresses.ts）
 * - **isNativePlaceholder(value)**：是否为 NATIVE_CHAIN_ID
 * - **mapNativePlaceholderToAddress(address, chain)** / **resolveToNativeAddress**：将 NATIVE_CHAIN_ID 解析为 getNativeAddress(chain)（与前端“传 NATIVE 时解析为 nativeCurrency.address”一致）
 *
 * ### 按 chain 取地址（唯一实现，与前端一致）
 * - **getNativeAddress(chain)**：按链取原生地址，对应 packages/uniswap getNativeAddress(chainId) 与 chainInfo(chainId).nativeCurrency.address
 *
 * ### 主网 1 ETH（显式定义，便于语义化引用）
 * - **MAINNET_CHAIN_ID**：1
 * - **MAINNET_CHAIN**：ChainEnum.Ethereum
 * - **MAINNET_ETH_ADDRESS**：主网原生 ETH 占位地址（= getNativeAddress(Ethereum) = DEFAULT_NATIVE_ADDRESS）
 *
 * ### 桥接服务（Bridge）— 本文件集成所有桥接相关地址与判断
 * - **BRIDGED_BASE_ADDRESSES_BY_CHAIN** / **BRIDGED_BASE_ADDRESSES_CONST**：按链的桥接 base 地址（POL/BNB/MATIC 等）
 * - **getBridgedBaseAddressesFlat()** / **isBridgedBaseAddress(address)**：扁平列表与「是否为桥接 base」判断
 * - **BRIDGE_TOKEN_LOOKUP**（内部）/ **getBridgeTokenAddressByChainTypeSafe(chain, tokenType)**：按链+符号取桥接代币地址（USDC/USDT/WETH 等）
 * - **getBridgeTokenAddressesFlat()** / **isBridgeTokenAddress(address)**：桥接代币列表与「是否为桥接代币」判断
 * - **isKnownBridgeRelatedAddress(address)**：是否为任意已知桥接相关地址（桥接 base 或桥接代币），统一入口
 *
 * ### 其它
 * - **NATIVE_ADDRESSES** / **DEFAULT_NATIVE_ADDRESS**：原生代币地址（前端 nativeCurrency.address）
 * - **NATIVE_CURRENCY_BY_CHAIN** / **getNativeCurrencyByChain(chain)**：链对应的原生货币（symbol、name、address），与 ERC20_ADDRESSES 的「按链」视图一致
 * - **WRAPPED_NATIVE_CURRENCY_ADDRESSES** / **getWrappedNativeAddressByChain**：包装原生代币（WETH/WPOL/WBNB 等）
 *
 * @note Special Chain IDs:
 * - chainId 143: Monad 主网（与前端 UniverseChainId.Monad / sdk-core ChainId.MONAD 对齐）
 *   USDC 等可通过 Wormhole 从以太坊桥接至 Monad，但 143 本身是真实链，不是虚拟链占位。
 */

import { config } from '../config/env.js'
import type { Chain } from '../types/chain.js'
import { Chain as ChainEnum } from '../types/chain.js'
// ✅ 延迟导入 NetworkLayer 以避免循环依赖
// Lazy import NetworkLayer to avoid circular dependency
// chainInfo.types.ts 导入了 chainAddresses.js，所以我们需要延迟导入 NetworkLayer
// chainInfo.types.ts imports chainAddresses.js, so we need to lazy import NetworkLayer
import type { NetworkLayer as NetworkLayerType } from '../types/chainInfo.types.js'
import { ChainId, getNativeSymbolForChainId } from '../types/tradingApi.js'
import { getLogger } from '../utils/logger.js'
// ✅ 与 packages/sdk-core/src/entities/types.ts 接口对齐：后端链/地址定义与 ICurrency、IToken、INativeCurrency 一致
import type { ICurrency, INativeCurrency, IToken } from '@laotl5342/sdk-core'
import { WETH9 } from '@laotl5342/sdk-core'
import {
  BRIDGE_L2_CHAIN_IDS,
  BRIDGED_BASE,
  BRIDGED_BASE_ADDRESSES_BY_CHAIN_ID as BRIDGED_BASE_ADDRESSES_BY_CHAIN_ID_SERVER,
  getBridgedBaseAddressesFlat,
  getBridgeTokenAddressByChainId as getBridgeTokenAddressByChainIdServer,
  getBridgeTokenAddressesFlat,
} from './bridgeLookup.js'
import { STABLECOIN_DECIMALS_BY_KEY, STABLECOIN_KEYS, TokenKey } from './tokenKeys.js'
import {
  ALL_CHAIN_IDS as ALL_CHAIN_IDS_UNIVERSE,
  SUPPORTED_CHAIN_IDS as SUPPORTED_CHAIN_IDS_UNIVERSE,
  SUPPORTED_TESTNET_CHAIN_IDS as SUPPORTED_TESTNET_CHAIN_IDS_UNIVERSE,
} from './universeChains.js'

// Re-export ChainId 供 quoteServiceConfig 等仅从 chainAddresses 统一获取链 ID
export { ChainId }
/** 桥接 L2 链 ID 列表（来自 bridgeLookup），供 chainInfoService 等使用 */
export { BRIDGE_L2_CHAIN_IDS, BRIDGED_BASE }

/** 从 SDK 复用的货币/代币类型，供后端与 SDK 一致地处理链与地址 */
export type { ICurrency, INativeCurrency, IToken }

/**
 * 安全表示「可能未知/未传」的参数：T | null | undefined
 * Use for parameters that may be omitted or unknown.
 */
export type Maybe<T> = T | null | undefined

/**
 * 安全表示「可为 null」的参数：T | null（不含 undefined）
 * Use for parameters that may be null but not undefined.
 */
export type Nullable<T> = T | null

/**
 * 后端链地址信息（与 packages/sdk-core 及前端 chainInfo 精准对齐）
 * - chainId、decimals 与 ICurrency 一致
 * - nativeAddress：getNativeAddress(chain)，与 chainInfo.nativeCurrency.address 一致
 * - wrappedAddress / wrappedSymbol：与 chainInfo.wrappedNativeCurrency.address / symbol 一致（前端 chainInfo.ts）
 * 用于 validation、quote、GraphQL、Trading API 等统一按「链 + 原生/包装地址」处理。
 */
export interface ChainAddressInfo {
  /** 与 @laotl5342/sdk-core ChainId / ICurrency.chainId 一致 */
  chainId: number
  /** 原生代币占位地址（getNativeAddress(chain)），与 chainInfo.nativeCurrency.address 一致 */
  nativeAddress: string
  /** 与 chainInfo.wrappedNativeCurrency.address 一致 */
  wrappedAddress: string
  /** 与 chainInfo.wrappedNativeCurrency.symbol 一致 */
  wrappedSymbol: string
  /** 原生代币 decimals，与 ICurrency.decimals 一致 */
  decimals: number
}

/**
 * 包装原生代币信息（与 packages/sdk-core Token / IToken 对齐：address, decimals, symbol）
 * 对应 SDK NativeCurrency.get wrapped / Ether.wrapped 的返回值形态（WETH9[chainId]）。
 * 用于 quote route、validation 等需要「代币形态」时与 token.ts 一致。
 */
export interface WrappedNativeTokenInfo {
  address: string
  symbol: string
  decimals: number
}

/**
 * 与 packages/sdk-core/src/entities/weth9.ts 中 WETH9[chainId]（Token）字段一一对应。
 * 用于后端按 chainId 取得与 SDK 完全一致的 wrapped native 信息（address / decimals / symbol / name）。
 */
export interface Weth9TokenInfo {
  chainId: number
  address: string
  decimals: number
  symbol: string
  name: string
}

/**
 * 与 packages/sdk-core/src/entities/weth9.ts 精准映射：chainId → Token 形态的包装原生代币。
 * 地址统一小写存储，比较时与 SDK Token.equals 一致（toLowerCase）；symbol/name 与 SDK 完全一致。
 * 仅包含 SDK weth9.ts 中已定义的 chainId；其余链仍用 WRAPPED_NATIVE_CURRENCY_ADDRESS_BY_CHAIN_ID 等回退。
 */
export const WETH9_BY_CHAIN_ID: Record<number, Weth9TokenInfo> = {
  [1]: {
    chainId: 1,
    address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
    decimals: 18,
    symbol: 'WETH',
    name: 'Wrapped Ether',
  },
  [3]: {
    chainId: 3,
    address: '0xc778417e063141139fce010982780140aa0cd5ab',
    decimals: 18,
    symbol: 'WETH',
    name: 'Wrapped Ether',
  },
  [4]: {
    chainId: 4,
    address: '0xc778417e063141139fce010982780140aa0cd5ab',
    decimals: 18,
    symbol: 'WETH',
    name: 'Wrapped Ether',
  },
  [5]: {
    chainId: 5,
    address: '0xb4fbf271143f4fbf7b91a5ded31805e42b2208d6',
    decimals: 18,
    symbol: 'WETH',
    name: 'Wrapped Ether',
  },
  [42]: {
    chainId: 42,
    address: '0xd0a1e359811322d97991e03f863a0c30c2cf029c',
    decimals: 18,
    symbol: 'WETH',
    name: 'Wrapped Ether',
  },
  [10]: {
    chainId: 10,
    address: '0x4200000000000000000000000000000000000006',
    decimals: 18,
    symbol: 'WETH',
    name: 'Wrapped Ether',
  },
  [69]: {
    chainId: 69,
    address: '0x4200000000000000000000000000000000000006',
    decimals: 18,
    symbol: 'WETH',
    name: 'Wrapped Ether',
  },
  [11155420]: {
    chainId: 11155420,
    address: '0x4200000000000000000000000000000000000006',
    decimals: 18,
    symbol: 'WETH',
    name: 'Wrapped Ether',
  },
  [42161]: {
    chainId: 42161,
    address: '0x82af49447d8a07e3bd95bd0d56f35241523fbab1',
    decimals: 18,
    symbol: 'WETH',
    name: 'Wrapped Ether',
  },
  [421611]: {
    chainId: 421611,
    address: '0xb47e6a5f8b33b3f17603c83a0535a9dcd7e32681',
    decimals: 18,
    symbol: 'WETH',
    name: 'Wrapped Ether',
  },
  [421614]: {
    chainId: 421614,
    address: '0x980b62da83eff3d4576c647993b0c1d7faf17c73',
    decimals: 18,
    symbol: 'WETH',
    name: 'Wrapped Ether',
  },
  [59144]: {
    chainId: 59144,
    address: '0xe5d7c2a44ffddf6b295a15c148655daa0b8b5dd8',
    decimals: 18,
    symbol: 'WETH',
    name: 'Wrapped Ether',
  },
  [8453]: {
    chainId: 8453,
    address: '0x4200000000000000000000000000000000000006',
    decimals: 18,
    symbol: 'WETH',
    name: 'Wrapped Ether',
  },
  [56]: {
    chainId: 56,
    address: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c',
    decimals: 18,
    symbol: 'WBNB',
    name: 'Wrapped BNB',
  },
  [137]: {
    chainId: 137,
    address: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270',
    decimals: 18,
    symbol: 'WPOL',
    name: 'Wrapped POL',
  }, // Frontend: chainInfo[Polygon].wrappedNativeCurrency
  [43114]: {
    chainId: 43114,
    address: '0xb31f66aa3c1e785363f0875a1b74e27b85fd66c7',
    decimals: 18,
    symbol: 'WAVAX',
    name: 'Wrapped AVAX',
  },
}

// ✅ 延迟获取 NetworkLayer 枚举值
// Lazy get NetworkLayer enum values
function getNetworkLayer(): typeof import('../types/chainInfo.types.js').NetworkLayer {
  // chainInfo.types 会 import 本文件；静态 import NetworkLayer 会形成循环依赖，故保留 require
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- break circular dep with chainInfo.types
  return require('../types/chainInfo.types.js').NetworkLayer
}

export enum NativeCurrencyName {
  // Strings match input for CLI
  ETHER = 'ETH',
  MATIC = 'MATIC',
  CELO = 'CELO',
  GNOSIS = 'XDAI',
  MOONBEAM = 'GLMR',
  BNB = 'BNB',
  AVAX = 'AVAX',
  ROOTSTOCK = 'RBTC',
  SOL = 'SOL',
}
/**
 * 前端期望的原生代币地址（按链）
 *
 * ✅ 与 packages/uniswap/src/features/chains/chainInfo.ts UNIVERSE_CHAIN_INFO[id].nativeCurrency.address 一一对应。
 * 仅列出有特殊地址的链；其余链前端均为 DEFAULT_NATIVE_ADDRESS，getNativeAddress(chain) 未命中时返回 DEFAULT_NATIVE_ADDRESS。
 *
 * chainInfo.ts nativeCurrency.address 完整对应：
 * | 链 (UniverseChainId) | chainId | nativeCurrency.address |
 * |---------------------|--------|-------------------------|
 * | Mainnet             | 1      | DEFAULT_NATIVE_ADDRESS |
 * | ArbitrumOne         | 42161  | DEFAULT_NATIVE_ADDRESS |
 * | Avalanche           | 43114  | DEFAULT_NATIVE_ADDRESS |
 * | Base                | 8453   | DEFAULT_NATIVE_ADDRESS |
 * | Blast               | 81457  | DEFAULT_NATIVE_ADDRESS |
 * | Bnb                 | 56     | 0xb8c77482... (BNB)     |
 * | Celo                | 42220  | 0x471EcE37... (CELO)   |
 * | Monad               | 143    | DEFAULT_NATIVE_ADDRESS |
 * | Optimism            | 10     | DEFAULT_NATIVE_ADDRESS |
 * | Polygon             | 137    | 0x000...1010 (POL)      |
 * | Sepolia             | 11155111 | DEFAULT_NATIVE_ADDRESS |
 * | Soneium             | 1868   | DEFAULT_NATIVE_ADDRESS |
 * | Unichain            | 130    | DEFAULT_NATIVE_ADDRESS |
 * | UnichainSepolia     | 1301   | DEFAULT_NATIVE_ADDRESS |
 * | WorldChain          | 480    | DEFAULT_NATIVE_ADDRESS |
 * | Zksync              | 324    | DEFAULT_NATIVE_ADDRESS |
 * | Zora                | 7777777 | DEFAULT_NATIVE_ADDRESS |
 * | Solana              | 101    | DEFAULT_NATIVE_ADDRESS |
 */
export const NATIVE_ADDRESSES: Partial<Record<Chain, string>> = {
  [ChainEnum.Polygon]: '0x0000000000000000000000000000000000001010', // chainInfo[Polygon].nativeCurrency.address (POL)
  [ChainEnum.Celo]: '0x471ece3750da237f93b8e339c536989b8978a438', // chainInfo[Celo].nativeCurrency.address (CELO)
  [ChainEnum.Bnb]: '0xb8c77482e45f1f44de1745f52c74426c631bdd52', // chainInfo[Bnb].nativeCurrency.address (BNB)
  // Solana: Base58 格式，与前端 chainInfo[Solana].nativeCurrency.address 一致
  [ChainEnum.Solana]: 'So11111111111111111111111111111111111111112', // chainInfo[Solana].nativeCurrency.address (SOL/WSOL)
} as const

/** 原生代币占位地址（展示用）。前端 token 查询原生时传 null，不传此值。 */
export const DEFAULT_NATIVE_ADDRESS = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' as const

/**
 * Native token address used by Trading API (zero address).
 * ✅ 前端 Trading API：packages/uniswap/src/features/transactions/swap/utils/tradingApi.ts NATIVE_ADDRESS_FOR_TRADING_API
 * 当请求中 address 为此值时，后端视为「原生货币」，映射到 getNativeAddress(chain)，并返回该链原生代币数据（含 market.price）。
 * 稳定币 USDC、USDT、DAI 在 unifiedDataSource 中应包含 market 与 price，供报价与展示使用。
 *
 * ✅ L1 ETH 与跨桥语义（与 packages/token-list-bridge-utils 一致）：
 *    NATIVE_ADDRESS_FOR_TRADING_API (0x0000) + chainId 1 = **L1 ETH**（主网 1 原生，Ethereum 链上），跨桥起点。
 *    请求中保留 0x0000，不替换为符号，以便 bridge/swappable 用 bridgeInfo 解析 L2。
 *    bridgeInfo 约定（见 token-list-bridge-utils/src/verify.ts、types.d.ts）：
 *    token.extensions.bridgeInfo[destChainId].tokenAddress = 同代币在 destChainId 上的地址（L1→L2 或 L2→L1 双向）。
 */
export const NATIVE_ADDRESS_FOR_TRADING_API = '0x0000000000000000000000000000000000000000' as const

/**
 * Placeholder address for swapper/recipient when wallet is not connected.
 * ✅ 与前端一致：packages/uniswap/src/features/transactions/swap/hooks/useTrade.ts UNCONNECTED_ADDRESS
 * 0x0000 仅表示原生代币，不再用于 swapper/recipient 回退；未连接钱包时使用此占位符。
 */
export const UNCONNECTED_ADDRESS = '0xAAAA44272dc658575Ba38f43C438447dDED45358' as const

/** 主网 chainId（= frontend UniverseChainId.Mainnet）；"eth" 等默认原生符号指此链 */
export const MAINNET_CHAIN_ID = ChainId._1
/** 主网对应的 GraphQL Chain 枚举 */
export const MAINNET_CHAIN = ChainEnum.Ethereum
/**
 * 主网 (chainId 1) 原生 ETH 的占位地址。
 * 与 getNativeAddress(MAINNET_CHAIN) / DEFAULT_NATIVE_ADDRESS 一致，便于语义化引用「主网 ETH」。
 */
export const MAINNET_ETH_ADDRESS = DEFAULT_NATIVE_ADDRESS

/** Convert 语义下「有默认链」的 chainId 列表（仅链 1 与 Polygon），与 Schema Currency 一致。供下方 CURRENCY_SYMBOL_TO_DEFAULT_CHAIN 派生。 */
const CONVERT_DEFAULT_CHAIN_IDS: readonly ChainId[] = [ChainId._1, ChainId._137]

/**
 * Wrapped native token addresses by chain
 *
 * ✅ 对应前端 chainInfo.ts 中的 wrappedNativeCurrency.address
 * These addresses correspond to wrappedNativeCurrency.address in chainInfo.ts
 *
 * 🎯 这是包装原生代币的实际合约地址（如 WETH、WPOL、WBNB 等）
 * This is the actual wrapped native token contract address (e.g., WETH, WPOL, WBNB)
 *
 * IMPORTANT: This is different from nativeCurrency.address!
 * - nativeCurrency.address = DEFAULT_NATIVE_ADDRESS - 用于表示原生代币
 * - wrappedNativeCurrency.address = actual contract address (e.g., 0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2 for WETH)
 *
 * These addresses are used for:
 * - Fetching price data (CoinGecko, subgraph, etc.) since native tokens don't have direct price feeds
 * - Token queries and market data resolution
 * - Price conversion and swap calculations
 *
 * 前端来源（须完全一致）：
 * - packages/uniswap/src/features/chains/chainInfo.ts → UNIVERSE_CHAIN_INFO[id].wrappedNativeCurrency.address
 * - packages/uniswap/src/constants/tokens.ts          → WRAPPED_NATIVE_CURRENCY[chainId].address
 * - packages/uniswap/src/constants/addresses.ts       → getWrappedNativeAddress(chainId)
 *
 * Addresses are stored in lowercase for consistency (EVM); Solana is Base58 and case-sensitive.
 */
export const WRAPPED_NATIVE_CURRENCY_ADDRESSES: Partial<Record<Chain, string>> = {
  // ============================================================================
  // Mainnet Chains（与 chainInfo.ts wrappedNativeCurrency.address 一一对应）
  // ============================================================================

  [MAINNET_CHAIN]: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2', // Frontend: chainInfo[Mainnet].wrappedNativeCurrency.address (WETH)
  [ChainEnum.Arbitrum]: '0x82af49447d8a07e3bd95bd0d56f35241523fbab1', // Frontend: chainInfo[ArbitrumOne].wrappedNativeCurrency.address (WETH)

  // ✅ Avalanche - matches frontend: WRAPPED_NATIVE_CURRENCY[UniverseChainId.Avalanche]
  // Frontend: '0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7'
  [ChainEnum.Avalanche]: '0xb31f66aa3c1e785363f0875a1b74e27b85fd66c7', // WAVAX

  // ✅ Base - matches frontend: WRAPPED_NATIVE_CURRENCY[UniverseChainId.Base]
  // Frontend: '0x4200000000000000000000000000000000000006'
  [ChainEnum.Base]: '0x4200000000000000000000000000000000000006', // WETH

  // ✅ Blast - matches frontend: WRAPPED_NATIVE_CURRENCY[UniverseChainId.Blast]
  // Frontend: '0x4300000000000000000000000000000000000004'
  [ChainEnum.Blast]: '0x4300000000000000000000000000000000000004', // WETH

  // ✅ BNB Chain (BSC) - matches frontend: WRAPPED_NATIVE_CURRENCY[UniverseChainId.Bnb]
  // Frontend: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c'
  [ChainEnum.Bnb]: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', // WBNB

  // ✅ Celo - matches frontend: WRAPPED_NATIVE_CURRENCY[UniverseChainId.Celo]
  // Frontend: '0x471ece3750da237f93b8e339c536989b8978a438'
  // Note: Celo uses its native asset (CELO) as the wrapped token, not a separate wrapped contract
  [ChainEnum.Celo]: '0x471ece3750da237f93b8e339c536989b8978a438', // CELO (native, not wrapped)

  // ✅ Optimism - matches frontend: WRAPPED_NATIVE_CURRENCY[UniverseChainId.Optimism]
  // Frontend: '0x4200000000000000000000000000000000000006'
  [ChainEnum.Optimism]: '0x4200000000000000000000000000000000000006', // WETH

  [ChainEnum.Polygon]: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270', // Frontend: chainInfo[Polygon].wrappedNativeCurrency.address (WPOL)

  // ✅ zkSync Era - matches frontend: WRAPPED_NATIVE_CURRENCY[UniverseChainId.Zksync]
  // Frontend: '0x5AEa5775959fBC2557Cc8789bC1bf90A239D9a91'
  [ChainEnum.Zksync]: '0x5aea5775959fbc2557cc8789bc1bf90a239d9a91', // WETH

  // ✅ Zora - matches frontend: WRAPPED_NATIVE_CURRENCY[UniverseChainId.Zora]
  // Frontend: '0x4200000000000000000000000000000000000006'
  [ChainEnum.Zora]: '0x4200000000000000000000000000000000000006', // WETH

  // ✅ World Chain - matches frontend: WRAPPED_NATIVE_CURRENCY[UniverseChainId.WorldChain]
  // Frontend: '0x4200000000000000000000000000000000000006'
  [ChainEnum.Worldchain]: '0x4200000000000000000000000000000000000006', // WETH

  // ✅ Soneium - matches frontend: WRAPPED_NATIVE_CURRENCY[UniverseChainId.Soneium]
  // Frontend: '0x4200000000000000000000000000000000000006'
  [ChainEnum.Soneium]: '0x4200000000000000000000000000000000000006', // WETH

  // ✅ Unichain - matches frontend: WRAPPED_NATIVE_CURRENCY[UniverseChainId.Unichain]
  // Frontend: '0x4200000000000000000000000000000000000006'
  [ChainEnum.Unichain]: '0x4200000000000000000000000000000000000006', // WETH

  // ✅ X Layer (chainId 196) — OKX X Layer 主网；与 sdk-core ChainId.XLAYER、WETH9[196] 一致
  [ChainEnum.XLayer]: '0x4200000000000000000000000000000000000006', // WETH

  // ✅ Solana - matches frontend: WRAPPED_NATIVE_CURRENCY[UniverseChainId.Solana]
  // Frontend: 'So11111111111111111111111111111111111111112' (Base58, case-sensitive)
  [ChainEnum.Solana]: 'So11111111111111111111111111111111111111112', // Wrapped SOL (WSOL)

  // ============================================================================
  // Testnet Chains
  // ============================================================================

  // ✅ Ethereum Sepolia - matches frontend: WRAPPED_NATIVE_CURRENCY[UniverseChainId.Sepolia]
  // Frontend: '0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14'
  [ChainEnum.EthereumSepolia]: '0xfff9976782d46cc05630d1f6ebab18b2324d6b14', // WETH (Sepolia)

  // ✅ Arbitrum Sepolia - matches frontend chainInfo.ts
  // Frontend: '0x4200000000000000000000000000000000000006'
  [ChainEnum.ArbitrumSepolia]: '0x4200000000000000000000000000000000000006', // WETH (Arbitrum Sepolia)

  // ✅ Base Sepolia - matches frontend chainInfo.ts
  // Frontend: '0x4200000000000000000000000000000000000006'
  [ChainEnum.BaseSepolia]: '0x4200000000000000000000000000000000000006', // WETH (Base Sepolia)

  // ✅ Monad mainnet - matches frontend: WRAPPED_NATIVE_CURRENCY[UniverseChainId.Monad]
  // Frontend: '0x3bd359C1119dA7Da1D913D1C4D2B7c461115433A'
  [ChainEnum.Monad]: '0x3bd359c1119da7da1d913d1c4d2b7c461115433a', // WMON (Monad)

  // ✅ Unichain Sepolia（GraphQL ASTROCHAIN_SEPOLIA，chainId 1301）— 与 chainInfo[UnichainSepolia] 一致
  [ChainEnum.AstrochainSepolia]: '0x4200000000000000000000000000000000000006', // WETH

  // 前端 GqlChainId 排除的链，后端仍支持（Trading API / legacy fallbacks）
  [ChainEnum.EthereumGoerli]: '0xb4fbf271143f4fbf7b91a5ded31805e42b2208d6', // WETH (Goerli)
  [ChainEnum.UnknownChain]: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2', // UnknownChain 占位用主网 WETH
} as const

/**
 * Default wrapped native token address (Ethereum WETH)
 * Used as fallback when a chain's wrapped address is not found
 */
export const DEFAULT_WRAPPED_NATIVE_ADDRESS = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2' as const

/**
 * chainId → wrapped native address（同步回退，不依赖 Chain 枚举）
 * 当 getChainFromChainId(chainId) 为 null 时，resolveCurrencyForPoolLookup 等仍能按 chainId 解析 native→wrapped。
 * 与 WRAPPED_NATIVE_CURRENCY_ADDRESSES + CHAIN_TO_CHAIN_ID 对齐，主网与测试网均包含。
 */
export const WRAPPED_NATIVE_CURRENCY_ADDRESS_BY_CHAIN_ID: Record<number, string> = {
  [MAINNET_CHAIN_ID]: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2', // Ethereum WETH
  10: '0x4200000000000000000000000000000000000006', // Optimism WETH
  56: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', // BNB WBNB
  130: '0x4200000000000000000000000000000000000006', // Unichain WETH
  137: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270', // Polygon WPOL (chainInfo[Polygon].wrappedNativeCurrency.address)
  324: '0x5aea5775959fbc2557cc8789bc1bf90a239d9a91', // zkSync WETH
  480: '0x4200000000000000000000000000000000000006', // World Chain WETH
  1868: '0x4200000000000000000000000000000000000006', // Soneium WETH
  42161: '0x82af49447d8a07e3bd95bd0d56f35241523fbab1', // Arbitrum WETH
  43114: '0xb31f66aa3c1e785363f0875a1b74e27b85fd66c7', // Avalanche WAVAX
  42220: '0x471ece3750da237f93b8e339c536989b8978a438', // Celo CELO
  8453: '0x4200000000000000000000000000000000000006', // Base WETH
  81457: '0x4300000000000000000000000000000000000004', // Blast WETH
  7777777: '0x4200000000000000000000000000000000000006', // Zora WETH
  101: 'So11111111111111111111111111111111111111112', // Solana WSOL
  // Testnets / 扩展链（与 sdk-core：1301=UNICHAIN_SEPOLIA，143=MONAD，196=XLAYER）
  196: '0x4200000000000000000000000000000000000006', // X Layer (XLAYER) WETH
  1301: '0x4200000000000000000000000000000000000006', // Unichain Sepolia (UNICHAIN_SEPOLIA) WETH
  143: '0x3bd359c1119da7da1d913d1c4d2b7c461115433a', // Monad WMON
  10143: '0x760afe86e5de5fa0ee542fc7b7b713e1c5425701', // Monad Testnet WMON (sdk-core)
  84532: '0x4200000000000000000000000000000000000006', // Base Sepolia
  11155111: '0xfff9976782d46cc05630d1f6ebab18b2324d6b14', // Ethereum Sepolia
  421614: '0x4200000000000000000000000000000000000006', // Arbitrum Sepolia
  5: '0xb4fbf271143f4fbf7b91a5ded31805e42b2208d6', // Ethereum Goerli
  4326: '0x4200000000000000000000000000000000000006', // MegaETH WETH (OP Stack predeploy)
  59144: '0xe5d7c2a44ffddf6b295a15c148655daa0b8b5dd8', // Linea WETH (sdk-core / official cross-chain)
  4217: '0x4200000000000000000000000000000000000006', // Tempo WETH (OP Stack predeploy)
} as const

/**
 * chainId → 包装原生代币 symbol（用于 quote route 返回给前端，前端按 ERC20 解析）
 * 与 chainInfo.wrappedNativeCurrency.symbol 一致。Trading API 前端 parseTokenApi 只接受 ERC20，故 route 中原生代币需以 WETH/WPOL 等包装代币形式返回。
 */
export const WRAPPED_NATIVE_CURRENCY_SYMBOL_BY_CHAIN_ID: Record<number, string> = {
  [MAINNET_CHAIN_ID]: 'WETH',
  10: 'WETH',
  56: 'WBNB',
  130: 'WETH',
  137: 'WPOL', // Frontend: chainInfo[Polygon].wrappedNativeCurrency.symbol
  196: 'WETH',
  143: 'WMON',
  10143: 'WMON',
  324: 'WETH',
  480: 'WETH',
  1868: 'WETH',
  42161: 'WETH',
  43114: 'WAVAX',
  42220: 'CELO',
  8453: 'WETH',
  81457: 'WETH',
  7777777: 'WETH',
  84532: 'WETH',
  11155111: 'WETH',
  421614: 'WETH',
  5: 'WETH',
  1301: 'WETH',
  4326: 'WETH', // MegaETH
  59144: 'WETH', // Linea
  4217: 'WETH', // Tempo
  101: 'WSOL', // Solana wrapped SOL
}

/**
 * 按 chainId 返回包装原生代币信息（与 SDK Token/IToken 对齐），用于 quote route 等把「原生」替换为 WETH/WPOL 等包装代币。
 * 优先使用 WETH9_BY_CHAIN_ID（与 packages/sdk-core weth9.ts 精准映射），否则回退 WRAPPED_NATIVE_CURRENCY_ADDRESS_BY_CHAIN_ID。
 */
export function getWrappedNativeTokenInfoForRoute(chainId: number): WrappedNativeTokenInfo {
  const weth9 = WETH9_BY_CHAIN_ID[chainId]
  if (weth9) {
    return { address: weth9.address, symbol: weth9.symbol, decimals: weth9.decimals }
  }
  const address =
    WRAPPED_NATIVE_CURRENCY_ADDRESS_BY_CHAIN_ID[chainId] ?? DEFAULT_WRAPPED_NATIVE_ADDRESS
  const symbol = WRAPPED_NATIVE_CURRENCY_SYMBOL_BY_CHAIN_ID[chainId] ?? 'WETH'
  const decimals = NATIVE_CURRENCY_BY_CHAIN_ID[chainId]?.decimals ?? 18
  return { address, symbol, decimals }
}

/**
 * 按 chainId 返回与 SDK WETH9[chainId] 完全一致的 Token 形态（含 name）；无则 null。
 * 用于需要「包装原生代币完整信息」且与 packages/sdk-core/src/entities/weth9.ts 一致时。
 */
export function getWeth9ForChainId(chainId: number): Weth9TokenInfo | null {
  return WETH9_BY_CHAIN_ID[chainId] ?? null
}

/**
 * chainId → 原生代币展示信息（symbol / name / decimals）
 * 与 packages/uniswap/src/features/chains/chainInfo.ts UNIVERSE_CHAIN_INFO[id].nativeCurrency 一一对应。
 * 用于 getTokenInfo 在本地/缓存未命中时的回退；保证 0x0000/DEFAULT_NATIVE_ADDRESS 查询时返回该链正确的原生币符号与名称。
 *
 * 对应关系（chainInfo.ts nativeCurrency）：
 * | chainId   | symbol | name              | decimals |
 * | 1 Mainnet | ETH    | Ethereum          | 18       |
 * | 10        | ETH    | Optimistic ETH    | 18       |
 * | 56        | BNB    | Binance Coin      | 18       |
 * | 130       | ETH    | Unichain ETH      | 18       |
 * | 137       | POL    | Polygon POL       | 18       |
 * | 196       | ETH    | X Layer ETH（与 sdk-core XLAYER）| 18    |
 * | 324       | ETH    | ZKsync ETH        | 18       |
 * | 480       | ETH    | World Chain ETH   | 18       |
 * | 1868      | ETH    | Soneium ETH       | 18       |
 * | 42161     | ETH    | Arbitrum ETH      | 18       |
 * | 43114     | AVAX   | AVAX              | 18       |
 * | 42220     | CELO   | Celo              | 18       |
 * | 8453      | ETH    | Base ETH          | 18       |
 * | 81457     | ETH    | Blast ETH         | 18       |
 * | 7777777   | ETH    | Zora ETH          | 18       |
 * | 101       | SOL    | Solana            | 9        |
 * | 1301      | ETH    | Unichain Sepolia ETH | 18    |
 * | 143       | MON    | Monad               | 18       |
 * | 11155111  | ETH    | Ethereum          | 18       |
 */
export const NATIVE_CURRENCY_BY_CHAIN_ID: Record<
  number,
  { symbol: string; name: string; decimals: number }
> = {
  [MAINNET_CHAIN_ID]: { symbol: NativeCurrencyName.ETHER, name: 'Ethereum', decimals: 18 }, // chainInfo[Mainnet].nativeCurrency
  10: { symbol: NativeCurrencyName.ETHER, name: 'Optimistic ETH', decimals: 18 }, // chainInfo[Optimism]
  56: { symbol: NativeCurrencyName.BNB, name: 'Binance Coin', decimals: 18 }, // chainInfo[Bnb]
  130: { symbol: NativeCurrencyName.ETHER, name: 'Unichain ETH', decimals: 18 }, // chainInfo[Unichain]
  137: { symbol: 'POL', name: 'Polygon POL', decimals: 18 }, // chainInfo[Polygon]
  196: { symbol: NativeCurrencyName.ETHER, name: 'X Layer ETH', decimals: 18 }, // sdk-core ChainId.XLAYER（勿与 Unichain Sepolia 混淆）
  324: { symbol: NativeCurrencyName.ETHER, name: 'ZKsync ETH', decimals: 18 }, // chainInfo[Zksync]
  480: { symbol: NativeCurrencyName.ETHER, name: 'World Chain ETH', decimals: 18 }, // chainInfo[WorldChain]
  1868: { symbol: NativeCurrencyName.ETHER, name: 'Soneium ETH', decimals: 18 }, // chainInfo[Soneium]
  42161: { symbol: NativeCurrencyName.ETHER, name: 'Arbitrum ETH', decimals: 18 }, // chainInfo[ArbitrumOne]
  43114: { symbol: NativeCurrencyName.AVAX, name: 'AVAX', decimals: 18 }, // chainInfo[Avalanche]
  42220: { symbol: NativeCurrencyName.CELO, name: 'Celo', decimals: 18 }, // chainInfo[Celo]
  8453: { symbol: NativeCurrencyName.ETHER, name: 'Base ETH', decimals: 18 }, // chainInfo[Base]
  81457: { symbol: NativeCurrencyName.ETHER, name: 'Blast ETH', decimals: 18 }, // chainInfo[Blast]
  7777777: { symbol: NativeCurrencyName.ETHER, name: 'Zora ETH', decimals: 18 }, // chainInfo[Zora]
  101: { symbol: NativeCurrencyName.SOL, name: 'Solana', decimals: 9 }, // chainInfo[Solana]
  1301: { symbol: NativeCurrencyName.ETHER, name: 'Unichain Sepolia ETH', decimals: 18 }, // chainInfo[UnichainSepolia]（UNICHAIN_SEPOLIA）
  143: { symbol: 'MON', name: 'Monad', decimals: 18 }, // chainInfo[Monad]（MONAD）
  10143: { symbol: 'MON', name: 'Monad', decimals: 18 }, // sdk-core MONAD_TESTNET（legacy）
  84532: { symbol: NativeCurrencyName.ETHER, name: 'Base Sepolia ETH', decimals: 18 }, // 后端支持，无 chainInfo 主键
  11155111: { symbol: NativeCurrencyName.ETHER, name: 'Ethereum', decimals: 18 }, // chainInfo[Sepolia]
  5: { symbol: NativeCurrencyName.ETHER, name: 'Goerli Ether', decimals: 18 }, // 后端支持（已废弃）
  421614: { symbol: NativeCurrencyName.ETHER, name: 'Arbitrum Sepolia ETH', decimals: 18 }, // 后端支持
  59144: { symbol: NativeCurrencyName.ETHER, name: 'Linea ETH', decimals: 18 },
  4326: { symbol: NativeCurrencyName.ETHER, name: 'MegaETH ETH', decimals: 18 },
  4217: { symbol: NativeCurrencyName.ETHER, name: 'Tempo ETH', decimals: 18 },
  44787: { symbol: NativeCurrencyName.CELO, name: 'Celo Alfajores', decimals: 18 },
}

/**
 * Solana wrapped SOL address (used as native SOL representation)
 */
export const SOLANA_WRAPPED_SOL_ADDRESS = 'So11111111111111111111111111111111111111112' as const

/**
 * Native token placeholder string（与前端定义一致）
 * 用于 API/URL 中表示“原生代币”，与前端使用同一名称与值。
 *
 * - **NATIVE_CHAIN_ID**：与 apps/web/src/constants/tokens.ts 一致，为主要导出名
 * - **NATIVE_TOKEN_PLACEHOLDER**：与 packages/uniswap/src/constants/addresses.ts 一致，为别名
 */
export const NATIVE_CHAIN_ID = 'NATIVE' as const
/** @alias NATIVE_CHAIN_ID — 与 packages/uniswap NATIVE_TOKEN_PLACEHOLDER 同名 */
export const NATIVE_TOKEN_PLACEHOLDER = NATIVE_CHAIN_ID

/**
 * Unknown token symbol placeholder
 * Used as a placeholder for unknown or unrecognized token symbols
 * Matches frontend definition: apps/web/src/constants/tokens.ts (UNKNOWN_TOKEN_SYMBOL)
 *
 * Note: This is currently reserved for future use and may be used to represent
 * tokens that cannot be identified by their symbol.
 */
export const UNKNOWN_TOKEN_SYMBOL = 'UNKNOWN' as const

/**
 * Uniswap EIP-7702 delegation implementation address (designator target).
 *
 * Official Calibur v1.0.0 — https://developers.uniswap.org/docs/protocols/smart-wallet/deployments
 * Value from `UNISWAP_DELEGATION_ADDRESS` env; `walletCheckDelegationService` returns it as
 * `latestDelegationAddress`.
 */
export const UNISWAP_DELEGATION_ADDRESS: string = config.security.uniswapDelegationAddress

/**
 * 支持的链 ID 列表（与前端 UniverseChainId / SUPPORTED_CHAIN_IDS 完全一致）
 *
 * 🎯 Source of truth: 主网顺序来自 @laotl5342/sdk-core SUPPORTED_MAINNET_CHAIN_IDS_ORDER；backend/src/constants/universeChains.ts 引用并 re-export，与前端 types.ts / chainInfo.ts 同步。
 *    增删链或改顺序时只需更新 token-list-bridge-utils，再同步本文件 CHAIN_ID_TO_CHAIN / mapGraphqlChainToTradingApiChainId。
 */
export const SUPPORTED_CHAIN_IDS: readonly ChainId[] =
  SUPPORTED_CHAIN_IDS_UNIVERSE as readonly ChainId[]

/**
 * 支持的测试网链 ID（与前端 SUPPORTED_TESTNET_CHAIN_IDS 一致，来自 token-list-bridge-utils）
 */
export const SUPPORTED_TESTNET_CHAIN_IDS: readonly ChainId[] =
  SUPPORTED_TESTNET_CHAIN_IDS_UNIVERSE as readonly ChainId[]

/**
 * 主网 + 测试网（与前端 ALL_CHAIN_IDS 一致，来自 token-list-bridge-utils）
 */
export const ALL_CHAIN_IDS: readonly ChainId[] = ALL_CHAIN_IDS_UNIVERSE as readonly ChainId[]

/**
 * 判断 chainId 是否属于 UniverseChainId（是否在 ALL_CHAIN_IDS 中）
 *
 * 与前端 packages/uniswap/src/features/chains/types.ts 中 isUniverseChainId 一致：
 * `return !!chainId && ALL_CHAIN_IDS.includes(chainId as UniverseChainId)`
 *
 * @param chainId - 链 ID（number 或 ChainId）
 * @returns 若在 ALL_CHAIN_IDS 中则 true，并收窄类型为 ChainId
 */
export function isUniverseChainId(chainId?: number | ChainId | null): chainId is ChainId {
  if (chainId == null || (typeof chainId === 'number' && Number.isNaN(chainId))) {
    return false
  }
  const id = typeof chainId === 'number' ? chainId : (chainId as unknown as number)
  return (ALL_CHAIN_IDS as readonly number[]).includes(id)
}

/**
 * 判断 chainId 是否为测试网（以本文件 SUPPORTED_TESTNET_CHAIN_IDS 为唯一数据源）
 */
export function isTestnetChainId(chainId: number): boolean {
  return (SUPPORTED_TESTNET_CHAIN_IDS as readonly number[]).includes(chainId)
}

/**
 * chainId → Chain 枚举映射（以本文件 SUPPORTED_CHAIN_IDS + SUPPORTED_TESTNET_CHAIN_IDS 为唯一数据源，不引用其他文件）
 * 与 ALL_CHAIN_IDS 一致，供 getChainFromChainId 及全项目统一从 constants/chainAddresses 引用。
 * 同时由 graphql/client 重新导出以保持向后兼容。
 */
export const CHAIN_ID_TO_CHAIN: Readonly<Record<number, Chain>> = {
  [MAINNET_CHAIN_ID]: ChainEnum.Ethereum,
  [ChainId._130]: ChainEnum.Unichain,
  [ChainId._137]: ChainEnum.Polygon,
  [ChainId._42161]: ChainEnum.Arbitrum,
  [ChainId._10]: ChainEnum.Optimism,
  [ChainId._8453]: ChainEnum.Base,
  [ChainId._56]: ChainEnum.Bnb,
  [ChainId._81457]: ChainEnum.Blast,
  [ChainId._43114]: ChainEnum.Avalanche,
  [ChainId._42220]: ChainEnum.Celo,
  [ChainId._480]: ChainEnum.Worldchain,
  [ChainId._1868]: ChainEnum.Soneium,
  [ChainId._7777777]: ChainEnum.Zora,
  [ChainId._324]: ChainEnum.Zksync,
  [ChainId._101]: ChainEnum.Solana,
  [ChainId._11155111]: ChainEnum.EthereumSepolia,
  [ChainId._196]: ChainEnum.XLayer,
  [ChainId._1301]: ChainEnum.AstrochainSepolia,
  [ChainId._143]: ChainEnum.Monad,
  // Legacy Monad testnet (sdk-core MONAD_TESTNET); GraphQL 无独立枚举 → UNKNOWN_CHAIN
  [ChainId._10143]: ChainEnum.UnknownChain,
  // 前端 GqlChainId 排除的链，后端仍支持（Trading API / legacy fallbacks）
  // Frontend GqlChainId excludes these; backend still supports them (Trading API, etc.)
  5: ChainEnum.EthereumGoerli, // Goerli (deprecated; no ChainId._5 in frontend)
  421614: ChainEnum.ArbitrumSepolia, // Arbitrum Sepolia (no ChainId._421614 in frontend)
  [ChainId._84532]: ChainEnum.BaseSepolia,
  // Trading API / routing-api / quote 扩展链（GraphQL 无独立 Chain 枚举 → UNKNOWN_CHAIN）
  [ChainId._59144]: ChainEnum.UnknownChain, // Linea
  [ChainId._4326]: ChainEnum.UnknownChain, // MegaETH
  [ChainId._4217]: ChainEnum.UnknownChain, // Tempo
  44787: ChainEnum.UnknownChain, // Celo Alfajores (routing-api testnet)
  // 历史 tokenlist / 子图常见但不在前端 Universe 的链
  420: ChainEnum.UnknownChain, // Optimism Goerli
  80001: ChainEnum.UnknownChain, // Polygon Mumbai
  84531: ChainEnum.UnknownChain, // Base Goerli
  100: ChainEnum.UnknownChain, // Gnosis
  1284: ChainEnum.UnknownChain, // Moonbeam
  30: ChainEnum.UnknownChain, // Rootstock
  534352: ChainEnum.UnknownChain, // Scroll
  5000: ChainEnum.UnknownChain, // Mantle
  59141: ChainEnum.UnknownChain, // Linea Goerli
  // Deprecated Ethereum testnets (legacy tokenlist.json)
  3: ChainEnum.UnknownChain, // Ropsten
  4: ChainEnum.UnknownChain, // Rinkeby
  42: ChainEnum.UnknownChain, // Kovan
} as const

const CHAIN_ID_TO_CHAIN_MAP = new Map<number, Chain>(
  Object.entries(CHAIN_ID_TO_CHAIN).map(([id, chain]) => [Number(id), chain as Chain]),
)

/**
 * Inbound-only chainId aliases (token lists, legacy JSON). Not used for Chain → chainId reverse
 * mapping so canonical sdk-core ids (e.g. Solana 101) stay aligned with SUPPORTED_MAINNET_CHAIN_IDS_ORDER.
 */
const CHAIN_ID_ALIASES: Readonly<Record<number, Chain>> = {
  501000101: ChainEnum.Solana, // Uniswap default token list Solana id → canonical 101
}

/**
 * Extension / quote-supported chainId → human label when GraphQL chain is UNKNOWN_CHAIN.
 * Aligned with officialCrossChainEthBridging CHAIN_LABELS + sdk-core extension chains.
 */
export const CHAIN_ID_DISPLAY_LABEL: Readonly<Record<number, string>> = {
  143: 'Monad',
  10143: 'Monad Testnet',
  59144: 'Linea',
  4326: 'MegaETH',
  4217: 'Tempo',
  44787: 'Celo Alfajores',
  420: 'Optimism Goerli',
  80001: 'Polygon Mumbai',
  84531: 'Base Goerli',
  100: 'Gnosis',
  1284: 'Moonbeam',
  30: 'Rootstock',
  534352: 'Scroll',
  5000: 'Mantle',
  59141: 'Linea Goerli',
  501000101: 'Solana',
  3: 'Ropsten',
  4: 'Rinkeby',
  42: 'Kovan',
}

/** All chainIds with a backend Chain mapping (Universe + Trading API extensions + legacy tokenlist). */
export const BACKEND_KNOWN_CHAIN_IDS: readonly number[] = Object.freeze(
  [
    ...new Set([...CHAIN_ID_TO_CHAIN_MAP.keys(), ...Object.keys(CHAIN_ID_ALIASES).map(Number)]),
  ].sort((a, b) => a - b),
)

/**
 * Convert 语义下：无 chain 时，Currency 符号 → 默认 Chain。
 * 与 convertDataApiService.getDefaultChainAndAddressForCurrency、validation 的「主链」语义一致。
 * Schema Currency 枚举中仅有 ETH、MATIC 有默认链，供 CacheKeyBuilder.convert 等复用。
 *
 * ✅ 单一数据源：由 CONVERT_DEFAULT_CHAIN_IDS + getNativeSymbolForChainId（CHAIN_ID_TO_NATIVE_SWAP_SYMBOL 同源）+ CHAIN_ID_TO_CHAIN 派生，无重复枚举。
 */
export const CURRENCY_SYMBOL_TO_DEFAULT_CHAIN: Partial<Record<string, Chain>> = Object.fromEntries(
  CONVERT_DEFAULT_CHAIN_IDS.flatMap((chainId) => {
    const chain = getChainFromChainId(chainId)
    return chain ? [[getNativeSymbolForChainId(chainId), chain] as const] : []
  }),
) as Partial<Record<string, Chain>>

/**
 * Chain → chainId 映射（由 CHAIN_ID_TO_CHAIN 派生，与 SDK ChainId / ICurrency.chainId 一致）
 * 用于 getChainAddressInfo 等需要从 Chain 取 chainId 的场景。
 * graphql/client.ts 直接使用本映射并再导出，保证全项目一致。
 */
export const CHAIN_TO_CHAIN_ID: Readonly<Record<Chain, number>> = Object.fromEntries(
  Object.entries(CHAIN_ID_TO_CHAIN).map(([id, c]) => [c, Number(id)]),
) as Readonly<Record<Chain, number>>

const CHAIN_TO_CHAIN_ID_MAP = new Map<Chain, number>(
  Object.entries(CHAIN_TO_CHAIN_ID) as Array<[Chain, number]>,
)

/**
 * 按 Chain 返回 chainId（与 CHAIN_TO_CHAIN_ID 一致，供 graphql/client 再导出，全项目单一数据源）。
 */
export function getChainId(chain: Chain): number {
  const id = CHAIN_TO_CHAIN_ID_MAP.get(chain)
  if (id === undefined) {
    throw new Error(`Unknown chain: ${chain}. Ensure chain is in CHAIN_ID_TO_CHAIN.`)
  }
  return id
}

/**
 * chainId → Chain（Trading API / 路由等用，未知链返回 UnknownChain）。
 * 交易不依赖单独 mapping 文件，统一用本文件 CHAIN_ID_TO_CHAIN。
 */
export function mapTradingApiChainIdToGraphqlChain(chainId: number): Chain {
  return getChainFromChainId(chainId) ?? ChainEnum.UnknownChain
}

/**
 * Chain → Trading API ChainId（GraphQL Chain 转 chainId，未知返回 null）。
 */
export function mapGraphqlChainToTradingApiChainId(chain: Chain): ChainId | null {
  const id = CHAIN_TO_CHAIN_ID_MAP.get(chain)
  return id !== undefined ? (id as ChainId) : null
}

/**
 * 后端 chainId → 前端 chainId（swappable_tokens 等返回前端用）。
 * 当前与后端一致，直接返回原值；若前端 SDK 使用 999xx 等可在此扩展。
 */
export function mapBackendChainIdToFrontendChainId(backendChainId: number): number {
  return backendChainId
}

/**
 * 按 Chain 返回与 SDK ICurrency/IToken 对齐的链地址信息（chainId、原生/包装地址、decimals、symbol）。
 * 供 validation、quote、GraphQL 等统一按「链 + 地址」处理时与 packages/sdk-core 一致。
 */
export function getChainAddressInfo(chain: Chain): ChainAddressInfo | null {
  const chainId = CHAIN_TO_CHAIN_ID_MAP.get(chain)
  if (chainId === undefined) {
    return null
  }
  const nativeAddress = getNativeAddress(chain)
  const wrappedAddress = getWrappedNativeAddressByChain(chain)
  const display = NATIVE_CURRENCY_BY_CHAIN_ID[chainId]
  const wrappedSymbol = WRAPPED_NATIVE_CURRENCY_SYMBOL_BY_CHAIN_ID[chainId] ?? 'WETH'
  const decimals = display?.decimals ?? 18
  return {
    chainId,
    nativeAddress,
    wrappedAddress,
    wrappedSymbol,
    decimals,
  }
}

/**
 * 与 SDK 完全一致的相等/排序（供后端与 packages/sdk-core 精准对齐）：
 * - nativeCurrencyEquals ↔ NativeCurrency.equals / Ether.equals（同一 chainId 即等价）
 * - tokenEquals ↔ Token.equals（同一 chainId 且 address 小写相等）
 * - tokenSortsBefore ↔ Token.sortsBefore（同一 chainId 且 address 小写字典序）
 */

/**
 * 与 SDK NativeCurrency.equals / Ether.equals 一致：两条链上的「原生货币」是否等价（同一 chainId）。
 * Matches SDK: other.isNative && other.chainId === this.chainId
 *
 * @see packages/sdk-core/src/entities/nativeCurrency.ts, ether.ts
 */
export function nativeCurrencyEquals(chainId1: number, chainId2: number): boolean {
  return chainId1 === chainId2
}

/**
 * 与 SDK Token.equals 一致：两个代币是否等价（同一 chainId 且同一 address，忽略大小写）。
 * Matches SDK: isToken(other) && this.chainId === other.chainId && this.address.toLowerCase() === other.address.toLowerCase()
 *
 * @see packages/sdk-core/src/entities/token.ts
 */
export function tokenEquals(
  chainId1: number,
  address1: string,
  chainId2: number,
  address2: string,
): boolean {
  if (chainId1 !== chainId2) {
    return false
  }
  if (!address1 || !address2) {
    return address1 === address2
  }
  return address1.toLowerCase() === address2.toLowerCase()
}

/**
 * 与 SDK Token.sortsBefore 一致：同一链上代币 address 的字典序（小写比较），用于固定 token0/token1 顺序。
 * Matches SDK: this.chainId === other.chainId && this.address.toLowerCase() < other.address.toLowerCase()
 *
 * @see packages/sdk-core/src/entities/token.ts
 */
export function tokenSortsBefore(
  chainId1: number,
  address1: string,
  chainId2: number,
  address2: string,
): boolean {
  if (chainId1 !== chainId2) {
    return false
  }
  const a1 = (address1 ?? '').toLowerCase()
  const a2 = (address2 ?? '').toLowerCase()
  return a1 < a2
}

/**
 * 合法 Chain 枚举列表（GraphQL 校验用，与 CHAIN_ID_TO_CHAIN 一致）
 * Valid Chain enum list for GraphQL validation; same as CHAIN_ID_TO_CHAIN values.
 */
export const VALID_CHAINS: readonly Chain[] = [...Object.values(CHAIN_ID_TO_CHAIN)]

/**
 * 支持本地数据（token/pool）的链：SUPPORTED_CHAIN_IDS 对应的 Chain，排除 Solana（Solana 无 Uniswap 池）。
 * Supported chains for local data; derived from SUPPORTED_CHAIN_IDS, excluding Solana.
 */
export const SUPPORTED_CHAINS_FOR_LOCAL_DATA: readonly Chain[] = (
  SUPPORTED_CHAIN_IDS as readonly number[]
)
  .map((id) => getChainFromChainId(id))
  .filter((chain): chain is Chain => chain != null && chain !== ChainEnum.Solana)

/**
 * 从 chainId 解析为 Chain 枚举（以本文件 CHAIN_ID_TO_CHAIN 为唯一数据源，不引用其他文件）
 */
export function getChainFromChainId(chainId: number): Chain | null {
  const primary = CHAIN_ID_TO_CHAIN_MAP.get(chainId)
  if (primary != null) {
    return primary
  }
  return CHAIN_ID_ALIASES[chainId] ?? null
}

/**
 * generateLocalPoolsData 等脚本默认遍历的链（与前端 Universe 主网 + 支持测试网一致）：
 * - 主网：{@link SUPPORTED_CHAINS_FOR_LOCAL_DATA}
 * - 测试网：{@link SUPPORTED_TESTNET_CHAIN_IDS}（排除 Solana、UnknownChain）
 */
export function getChainsForLocalPoolGeneration(includeTestnets = true): Chain[] {
  const set = new Set<Chain>(SUPPORTED_CHAINS_FOR_LOCAL_DATA)
  if (includeTestnets) {
    for (const chainId of SUPPORTED_TESTNET_CHAIN_IDS as readonly number[]) {
      const c = getChainFromChainId(chainId)
      if (c != null && c !== ChainEnum.Solana && c !== ChainEnum.UnknownChain) {
        set.add(c)
      }
    }
  }
  return [...set]
}

/**
 * 桥接 base / 桥接代币地址：唯一数据源为 @laotl5342/token-list-bridge-utils，后端必须与其一致。
 * 与前端 BRIDGED_BASE_ADDRESSES 一致；每条链一个 key，无该链桥接地址的为空数组。
 */
export const BRIDGED_BASE_ADDRESSES_CONST = BRIDGED_BASE

/** 按 ChainId 分组，数据来自 token-list-bridge-utils（chainId 与 ChainId 枚举值一致） */
export const BRIDGED_BASE_ADDRESSES_BY_CHAIN: Readonly<
  Partial<Record<ChainId, readonly string[]>>
> = BRIDGED_BASE_ADDRESSES_BY_CHAIN_ID_SERVER as Readonly<
  Partial<Record<ChainId, readonly string[]>>
>

/** 18 条链（UniverseChainId 去重后的 ALL_CHAIN_IDS），与 BRIDGED_BASE_ADDRESSES_BY_CHAIN 的 key 一致 */
export const UNIVERSE_CHAIN_IDS_18: readonly ChainId[] = [...new Set(ALL_CHAIN_IDS)]

/** 按 chainId（number）分组的桥接 base 地址，供 chainInfoService 等使用 */
export const BRIDGED_BASE_ADDRESSES_BY_CHAIN_ID = BRIDGED_BASE_ADDRESSES_BY_CHAIN_ID_SERVER

/** 按 chainId + tokenType 查桥接代币地址（数据来自 backend constants/bridgeLookup） */
export const getBridgeTokenAddressByChainId = getBridgeTokenAddressByChainIdServer

/** 与前端 BRIDGED_BASE_ADDRESSES 语义一致（数据来自 backend constants/bridgeLookup） */
export { getBridgedBaseAddressesFlat }

/**
 * Check if an address is a bridged base token address (any chain)
 *
 * @param address - token address to check
 * @returns true if address is in BRIDGED_BASE_ADDRESSES_BY_CHAIN (case-insensitive)
 */
export function isBridgedBaseAddress(address: Maybe<string>): boolean {
  if (!address) {
    return false
  }
  const lower = address.toLowerCase()
  return getBridgedBaseAddressesFlat().some((a: string) => a.toLowerCase() === lower)
}

/**
 * Stablecoin addresses by chain
 *
 * ✅ 使用与前端完全一致的命名
 * 键名使用前端的完整常量名称（如 USDC_ARBITRUM, USDT_ARBITRUM_ONE, DAI_ARBITRUM_ONE），与 tokens.ts 导出名一一对应。
 * 每链上方注释格式为「tokens.ts: 常量名列表」，便于按链扫一眼、理解为何用长 key。
 * 与 packages/uniswap/src/constants/tokens.ts、chainInfo.ts stablecoins 完全一致。
 *
 * ✅ 注意：很多稳定币地址也是桥接代币地址
 * 这些地址应与本文件 BRIDGE_TOKEN_LOOKUP / getBridgeTokenAddressesFlat 一致
 * Note: Many stablecoin addresses are also bridged token addresses; keep in sync with BRIDGE_TOKEN_LOOKUP
 *
 * IMPORTANT: These addresses MUST match the frontend definitions in:
 * - packages/uniswap/src/constants/tokens.ts (USDC, USDC_ARBITRUM, USDT_ARBITRUM_ONE, etc.)
 * - packages/uniswap/src/features/chains/chainInfo.ts (stablecoins array)
 *
 * Addresses are stored in lowercase for consistency, but should match frontend checksummed addresses
 * when compared case-insensitively.
 *
 * @example
 * ```typescript
 * // Ethereum (主网使用简单名称)
 * STABLECOIN_ADDRESSES[MAINNET_CHAIN]['USDC'] // '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
 * STABLECOIN_ADDRESSES[MAINNET_CHAIN]['USDT'] // '0xdac17f958d2ee523a2206206994597c13d831ec7'
 * STABLECOIN_ADDRESSES[MAINNET_CHAIN]['DAI']   // '0x6b175474e89094c44da98b954eedeac495271d0f'
 *
 * // Arbitrum (使用完整的前端名称)
 * STABLECOIN_ADDRESSES[ChainEnum.Arbitrum]['USDC_ARBITRUM']     // '0xaf88d065e77c8cc2239327c5edb3a432268e5831'
 * STABLECOIN_ADDRESSES[ChainEnum.Arbitrum]['USDT_ARBITRUM_ONE'] // '0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9'
 * STABLECOIN_ADDRESSES[ChainEnum.Arbitrum]['DAI_ARBITRUM_ONE']  // '0xda10009cbd5d07dd0cecc66161fc93d7c9000da1'
 * ```
 *
 * ✅ 从 ERC20_ADDRESSES 派生，保持单一数据源（STABLECOIN_KEYS 过滤，定义在 ERC20_ADDRESSES 之后）
 */
// 定义见 ERC20_ADDRESSES 下方

/**
 * 普通 ERC20 地址按链全量映射（含稳定币 + WBTC/UNI/OP/ARB 等）
 * Common ERC20 token addresses by chain (full set: stablecoins + WBTC, UNI, OP, ARB, etc.)
 *
 * 键名与 packages/uniswap/src/constants/tokens.ts 导出名一致；每链上方注释格式为「tokens.ts: 常量名列表」。
 * Keys match tokens.ts export names; per-chain comment format: "tokens.ts: constant names".
 * 与 STABLECOIN_ADDRESSES 关系：本映射为超集，包含各链稳定币及其余 ERC20（WBTC、UNI、LDO 等）。
 * 每条链也包含该链的包装原生货币（tokens.ts WRAPPED_NATIVE_CURRENCY[chainId]，键为 symbol：WETH、WPOL、WBNB、WAVAX、WSOL、WMON 等）。
 * 每条链也包含该链的原生货币占位地址（chainInfo.nativeCurrency，键为 symbol：ETH、POL、BNB、AVAX、CELO、SOL、MON 等），与 getNativeAddress(chain) 一致。
 */
export const ERC20_ADDRESSES: Partial<Record<Chain, Record<string, string>>> = {
  // tokens.ts: USDC, USDT, DAI, WBTC, MATIC_MAINNET, UNI, LDO, NMR, MNW + native (ETH) + WRAPPED_NATIVE_CURRENCY (WETH)
  [MAINNET_CHAIN]: {
    [TokenKey.USDC]: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    [TokenKey.USDT]: '0xdac17f958d2ee523a2206206994597c13d831ec7',
    [TokenKey.DAI]: '0x6b175474e89094c44da98b954eedeac495271d0f',
    [TokenKey.WBTC]: '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599',
    [TokenKey.MATIC_MAINNET]: '0x7d1afa7b718fb893db30a3abc0cfc608aacfebb0',
    [TokenKey.UNI]: '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984',
    [TokenKey.LDO]: '0x5a98fcbea516cf06857215779fd812ca3bef1b32',
    [TokenKey.NMR]: '0x1776e1f26f98b1a5df9cd347953a26dd3cb46671',
    [TokenKey.MNW]: '0xd3e4ba569045546d09cf021ecc5dfe42b1d7f6e4',
    [TokenKey.ETH]: DEFAULT_NATIVE_ADDRESS, // native (chainInfo.nativeCurrency)
    [TokenKey.WETH]: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2', // WRAPPED_NATIVE_CURRENCY
  },

  // tokens.ts: USDC_ARBITRUM, USDT_ARBITRUM_ONE, DAI_ARBITRUM_ONE, WBTC_ARBITRUM_ONE, ARB + native (ETH) + WRAPPED_NATIVE_CURRENCY (WETH)
  [ChainEnum.Arbitrum]: {
    [TokenKey.USDC_ARBITRUM]: '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
    [TokenKey.USDT_ARBITRUM_ONE]: '0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9',
    [TokenKey.DAI_ARBITRUM_ONE]: '0xda10009cbd5d07dd0cecc66161fc93d7c9000da1',
    [TokenKey.WBTC_ARBITRUM_ONE]: '0x2f2a2543b76a4166549f7aab2e75bef0aefc5b0f',
    [TokenKey.ARB]: '0x912ce59144191c1204e64559fe8253a0e49e6548',
    [TokenKey.ETH]: DEFAULT_NATIVE_ADDRESS, // native
    [TokenKey.WETH]: '0x82af49447d8a07e3bd95bd0d56f35241523fbab1', // WRAPPED_NATIVE_CURRENCY
  },

  // tokens.ts: USDC_BASE, WBTC_BASE + native (ETH) + WRAPPED_NATIVE_CURRENCY (WETH)
  [ChainEnum.Base]: {
    [TokenKey.USDC_BASE]: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
    [TokenKey.WBTC_BASE]: '0x77852614a2ff43da832c536f847df0dafd627708',
    [TokenKey.ETH]: DEFAULT_NATIVE_ADDRESS, // native
    [TokenKey.WETH]: '0x4200000000000000000000000000000000000006', // WRAPPED_NATIVE_CURRENCY
  },

  // tokens.ts: USDC_OPTIMISM, USDT_OPTIMISM, DAI_OPTIMISM, WBTC_OPTIMISM, OP, UNI + native (ETH) + WRAPPED_NATIVE_CURRENCY (WETH)
  [ChainEnum.Optimism]: {
    [TokenKey.USDC_OPTIMISM]: '0x0b2c639c533813f4aa9d7837caf62653d097ff85',
    [TokenKey.USDT_OPTIMISM]: '0x94b008aa00579c1307b0ef2c499ad98a8ce58e58',
    [TokenKey.DAI_OPTIMISM]: '0xda10009cbd5d07dd0cecc66161fc93d7c9000da1',
    [TokenKey.WBTC_OPTIMISM]: '0x68f180fcce6836688e9084f035309e29bf0a2095',
    [TokenKey.OP]: '0x4200000000000000000000000000000000000042',
    [TokenKey.UNI]: '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984',
    [TokenKey.ETH]: DEFAULT_NATIVE_ADDRESS, // native
    [TokenKey.WETH]: '0x4200000000000000000000000000000000000006', // WRAPPED_NATIVE_CURRENCY
  },

  // tokens.ts: USDC_POLYGON, USDT_POLYGON, DAI_POLYGON, WBTC_POLYGON, WETH_POLYGON + native (POL) + WRAPPED_NATIVE_CURRENCY (WPOL)
  [ChainEnum.Polygon]: {
    [TokenKey.USDC_POLYGON]: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
    [TokenKey.USDT_POLYGON]: '0xc2132d05d31c914a87c6611c10748aeb04b58e8f',
    [TokenKey.DAI_POLYGON]: '0x8f3cf7ad23cd3cadbd9735aff958023239c6a063',
    [TokenKey.WBTC_POLYGON]: '0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6',
    [TokenKey.WETH_POLYGON]: '0x7ceb23fd6bc0add59e62ac25578270cff1b9f619',
    [TokenKey.POL]: '0x0000000000000000000000000000000000001010', // native (chainInfo.nativeCurrency.address)
    [TokenKey.WPOL]: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270', // WRAPPED_NATIVE_CURRENCY
  },

  // tokens.ts: USDC_BNB, USDT_BNB, BTC_BSC, ETH_BSC, BUSD_BSC, DAI_BSC + native (BNB) + WRAPPED_NATIVE_CURRENCY (WBNB)
  [ChainEnum.Bnb]: {
    [TokenKey.USDC_BNB]: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d',
    [TokenKey.USDT_BNB]: '0x55d398326f99059ff775485246999027b3197955',
    [TokenKey.BTC_BSC]: '0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c',
    [TokenKey.ETH_BSC]: '0x2170ed0880ac9a755fd29b2688956bd959f933f8',
    [TokenKey.BUSD_BSC]: '0xe9e7cea3dedca5984780bafc599bd69add087d56',
    [TokenKey.DAI_BSC]: '0x1af3f329e8be154074d8769d1ffa4ee058b1dbc3',
    [TokenKey.BNB]: '0xb8c77482e45f1f44de1745f52c74426c631bdd52', // native
    [TokenKey.WBNB]: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', // WRAPPED_NATIVE_CURRENCY
  },

  // tokens.ts: USDC_AVALANCHE, USDT_AVALANCHE, WETH_AVALANCHE, DAI_AVALANCHE + native (AVAX) + WRAPPED_NATIVE_CURRENCY (WAVAX)
  [ChainEnum.Avalanche]: {
    [TokenKey.USDC_AVALANCHE]: '0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e',
    [TokenKey.USDT_AVALANCHE]: '0x9702230a8ea53601f5cd2dc00fdb913d4df4a8c7',
    [TokenKey.WETH_AVALANCHE]: '0x49d5c2bdffac6ce2bfdb6640f4f80f226bc10bab',
    [TokenKey.DAI_AVALANCHE]: '0xd586e7f844cea2f87f50152665bcbc2c279d8d70',
    [TokenKey.AVAX]: DEFAULT_NATIVE_ADDRESS, // native
    [TokenKey.WAVAX]: '0xb31f66aa3c1e785363f0875a1b74e27b85fd66c7', // WRAPPED_NATIVE_CURRENCY
  },

  // tokens.ts: USDC_CELO, CUSD_CELO, CELO_CELO, PORTAL_ETH_CELO + native/wrapped (CELO，同地址)
  [ChainEnum.Celo]: {
    [TokenKey.USDC_CELO]: '0xceba9300f2b948710d2653dd7b07f33a8b32118c',
    [TokenKey.CUSD_CELO]: '0x765de816845861e75a25fca122bb6898b8b1282a',
    [TokenKey.CELO_CELO]: '0x471ece3750da237f93b8e339c536989b8978a438',
    [TokenKey.PORTAL_ETH_CELO]: '0x66803fb87abd4aac3cbb3fad7c3aa01f6f3fb207',
    [TokenKey.CELO]: '0x471ece3750da237f93b8e339c536989b8978a438', // native & WRAPPED_NATIVE_CURRENCY (同地址)
  },

  // tokens.ts: USDC_ZKSYNC + native (ETH) + WRAPPED_NATIVE_CURRENCY (WETH)
  [ChainEnum.Zksync]: {
    [TokenKey.USDC_ZKSYNC]: '0x1d17cbcf0d6d143135ae902365d2e5e2a16538d4',
    [TokenKey.ETH]: DEFAULT_NATIVE_ADDRESS, // native
    [TokenKey.WETH]: '0x5aea5775959fbc2557cc8789bc1bf90a239d9a91', // WRAPPED_NATIVE_CURRENCY
  },

  // tokens.ts: USDC_ZORA + native (ETH) + WRAPPED_NATIVE_CURRENCY (WETH)
  [ChainEnum.Zora]: {
    [TokenKey.USDC_ZORA]: '0xcccccccc7021b32ebb4e8c08314bd62f7c653ec4',
    [TokenKey.ETH]: DEFAULT_NATIVE_ADDRESS, // native
    [TokenKey.WETH]: '0x4200000000000000000000000000000000000006', // WRAPPED_NATIVE_CURRENCY
  },

  // tokens.ts: USDC_WORLD_CHAIN + native (ETH) + WRAPPED_NATIVE_CURRENCY (WETH)
  [ChainEnum.Worldchain]: {
    [TokenKey.USDC_WORLD_CHAIN]: '0x79a02482a880bce3f13e09da970dc34db4cd24d1',
    [TokenKey.ETH]: DEFAULT_NATIVE_ADDRESS, // native
    [TokenKey.WETH]: '0x4200000000000000000000000000000000000006', // WRAPPED_NATIVE_CURRENCY
  },

  // tokens.ts: USDC_SONEIUM + native (ETH) + WRAPPED_NATIVE_CURRENCY (WETH)
  [ChainEnum.Soneium]: {
    [TokenKey.USDC_SONEIUM]: '0xba9986d2381edf1da03b0b9c1f8b00dc4aacc369',
    [TokenKey.ETH]: DEFAULT_NATIVE_ADDRESS, // native
    [TokenKey.WETH]: '0x4200000000000000000000000000000000000006', // WRAPPED_NATIVE_CURRENCY
  },

  // tokens.ts: USDC_UNICHAIN + native (ETH) + WRAPPED_NATIVE_CURRENCY (WETH)
  [ChainEnum.Unichain]: {
    [TokenKey.USDC_UNICHAIN]: '0x078d782b760474a361dda0af3839290b0ef57ad6',
    [TokenKey.ETH]: DEFAULT_NATIVE_ADDRESS, // native
    [TokenKey.WETH]: '0x4200000000000000000000000000000000000006', // WRAPPED_NATIVE_CURRENCY
  },

  // tokens.ts: USDC_SOLANA + native (SOL) + WRAPPED_NATIVE_CURRENCY (WSOL)（Base58）
  [ChainEnum.Solana]: {
    [TokenKey.USDC_SOLANA]: 'EPjFWdd5AufqSSqeM2q8j6S1hF5GkR4p6P4wLhM7PthU',
    [TokenKey.SOL]: 'So11111111111111111111111111111111111111112', // native（与 getNativeAddress(Solana) 一致，Base58）
    [TokenKey.WSOL]: 'So11111111111111111111111111111111111111112', // WRAPPED_NATIVE_CURRENCY
  },

  // tokens.ts: USDB_BLAST + native (ETH) + WRAPPED_NATIVE_CURRENCY (WETH)
  [ChainEnum.Blast]: {
    [TokenKey.USDB_BLAST]: '0x4300000000000000000000000000000000000003',
    [TokenKey.ETH]: DEFAULT_NATIVE_ADDRESS, // native
    [TokenKey.WETH]: '0x4300000000000000000000000000000000000004', // WRAPPED_NATIVE_CURRENCY
  },

  // tokens.ts: USDC_SEPOLIA, UNI + native (ETH) + WRAPPED_NATIVE_CURRENCY (WETH)
  [ChainEnum.EthereumSepolia]: {
    [TokenKey.USDC_SEPOLIA]: '0x1c7d4b196cb0c7b01d743fbc6116a902379c7238',
    [TokenKey.UNI]: '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984',
    [TokenKey.ETH]: DEFAULT_NATIVE_ADDRESS, // native
    [TokenKey.WETH]: '0xfff9976782d46cc05630d1f6ebab18b2324d6b14', // WRAPPED_NATIVE_CURRENCY
  },

  // tokens.ts: USDC_MONAD, AUSD_MONAD + native (MON) + WRAPPED_NATIVE_CURRENCY (WMON)
  [ChainEnum.Monad]: {
    [TokenKey.USDC_MONAD]: '0x754704bc059f8c67012fed69bc8a327a5aafb603',
    [TokenKey.AUSD_MONAD]: '0x00000000efe302beaa2b3e6e1b18d08d69a9012a',
    [TokenKey.MON]: DEFAULT_NATIVE_ADDRESS, // native
    [TokenKey.WMON]: '0x3bd359c1119da7da1d913d1c4d2b7c461115433a', // WRAPPED_NATIVE_CURRENCY
  },

  // tokens.ts: USDC_UNICHAIN_SEPOLIA + native (ETH) + WRAPPED_NATIVE_CURRENCY (WETH)
  [ChainEnum.AstrochainSepolia]: {
    [TokenKey.USDC_UNICHAIN_SEPOLIA]: '0x31d0220469e10c4e71834a79b1f276d740d3768f',
    [TokenKey.ETH]: DEFAULT_NATIVE_ADDRESS, // native
    [TokenKey.WETH]: '0x4200000000000000000000000000000000000006', // WRAPPED_NATIVE_CURRENCY
  },

  // Base Sepolia: native (ETH) + WRAPPED_NATIVE_CURRENCY (WETH)
  [ChainEnum.BaseSepolia]: {
    [TokenKey.ETH]: DEFAULT_NATIVE_ADDRESS, // native
    [TokenKey.WETH]: '0x4200000000000000000000000000000000000006', // WRAPPED_NATIVE_CURRENCY
  },

  // Arbitrum Sepolia: native (ETH) + WRAPPED_NATIVE_CURRENCY (WETH)
  [ChainEnum.ArbitrumSepolia]: {
    [TokenKey.ETH]: DEFAULT_NATIVE_ADDRESS, // native
    [TokenKey.WETH]: '0x4200000000000000000000000000000000000006', // WRAPPED_NATIVE_CURRENCY
  },
} as const

/** 从 ERC20_ADDRESSES 派生，保持单一数据源 */
export const STABLECOIN_ADDRESSES: Partial<Record<Chain, Record<string, string>>> = (() => {
  const result: Partial<Record<Chain, Record<string, string>>> = {}
  for (const [chain, tokens] of Object.entries(ERC20_ADDRESSES)) {
    if (!tokens || typeof tokens !== 'object') {
      continue
    }
    const filtered: Record<string, string> = {}
    for (const [key, addr] of Object.entries(tokens)) {
      if (STABLECOIN_KEYS.has(key) && addr && typeof addr === 'string') {
        filtered[key] = addr
      }
    }
    if (Object.keys(filtered).length > 0) {
      result[chain as Chain] = filtered
    }
  }
  return result
})()

/**
 * Get stablecoin address by chain and symbol
 *
 * ✅ 使用与前端完全一致的命名
 * 支持两种查找方式：
 * 1. 使用完整前端名称（推荐）：'USDC_ARBITRUM', 'USDT_ARBITRUM_ONE', 'DAI_ARBITRUM_ONE', 'USDC_BASE', etc.
 * 2. 使用简单符号（向后兼容）：'USDC', 'USDT', 'DAI', 'BUSD', 'USDB', 'cUSD'
 *
 * 对于主网（Ethereum），使用简单符号；对于其他链，优先使用完整前端名称，也支持简单符号作为回退
 *
 * @param chain - Chain enum value
 * @param symbol - Stablecoin symbol (完整前端名称或简单符号)
 * @returns Stablecoin address, or undefined if not found
 *
 * @example
 * ```typescript
 * // 主网使用简单符号
 * getStablecoinAddressByChain(MAINNET_CHAIN, 'USDC') // Returns '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
 * getStablecoinAddressByChain(MAINNET_CHAIN, 'USDT') // Returns '0xdac17f958d2ee523a2206206994597c13d831ec7'
 *
 * // 其他链使用完整前端名称（推荐）
 * getStablecoinAddressByChain(ChainEnum.Arbitrum, 'USDC_ARBITRUM')     // Returns '0xaf88d065e77c8cc2239327c5edb3a432268e5831'
 * getStablecoinAddressByChain(ChainEnum.Arbitrum, 'USDT_ARBITRUM_ONE') // Returns '0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9'
 * getStablecoinAddressByChain(ChainEnum.Base, 'USDC_BASE')             // Returns '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'
 * getStablecoinAddressByChain(ChainEnum.Bnb, 'BUSD_BSC')               // Returns '0xe9e7cea3dedca5984780bafc599bd69add087d56'
 * getStablecoinAddressByChain(ChainEnum.Blast, 'USDB_BLAST')           // Returns '0x4300000000000000000000000000000000000003'
 * getStablecoinAddressByChain(ChainEnum.Celo, 'CUSD_CELO')             // Returns '0x765de816845861e75a25fca122bb6898b8b1282a'
 *
 * // 也支持简单符号作为回退（向后兼容）
 * getStablecoinAddressByChain(ChainEnum.Arbitrum, 'USDC') // 尝试查找 'USDC_ARBITRUM'，如果不存在则查找 'USDC'
 * ```
 */
/**
 * Get stablecoin symbol by chain and address (reverse lookup)
 *
 * ✅ 根据地址和链获取稳定币符号（反向查找）
 * Get stablecoin symbol by address and chain (reverse lookup)
 *
 * 支持查找完整前端名称（如 'USDC_ARBITRUM'）和简单符号（如 'USDC'）
 * Supports both full frontend names (e.g., 'USDC_ARBITRUM') and simple symbols (e.g., 'USDC')
 *
 * @param chain - Chain enum value
 * @param address - Stablecoin address to look up
 * @returns Stablecoin symbol (完整前端名称或简单符号), or undefined if not found
 *
 * @example
 * ```typescript
 * // 主网
 * getStablecoinSymbolByChain(MAINNET_CHAIN, '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48') // Returns 'USDC'
 * getStablecoinSymbolByChain(MAINNET_CHAIN, '0xdac17f958d2ee523a2206206994597c13d831ec7') // Returns 'USDT'
 *
 * // 其他链
 * getStablecoinSymbolByChain(ChainEnum.Arbitrum, '0xaf88d065e77c8cc2239327c5edb3a432268e5831') // Returns 'USDC_ARBITRUM'
 * getStablecoinSymbolByChain(ChainEnum.Base, '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913') // Returns 'USDC_BASE'
 * getStablecoinSymbolByChain(ChainEnum.Bnb, '0xe9e7cea3dedca5984780bafc599bd69add087d56') // Returns 'BUSD_BSC'
 * getStablecoinSymbolByChain(ChainEnum.Blast, '0x4300000000000000000000000000000000000003') // Returns 'USDB_BLAST'
 * getStablecoinSymbolByChain(ChainEnum.Celo, '0x765de816845861e75a25fca122bb6898b8b1282a') // Returns 'CUSD_CELO'
 * ```
 */
export function getStablecoinSymbolByChain(chain: Chain, address: string): string | undefined {
  const chainStablecoins = STABLECOIN_ADDRESSES[chain]
  if (!chainStablecoins) {
    return undefined
  }

  const lowerAddress = address.toLowerCase()

  // ✅ 遍历所有稳定币地址，找到匹配的符号
  // Iterate through all stablecoin addresses to find matching symbol
  for (const [symbol, stablecoinAddress] of Object.entries(chainStablecoins)) {
    if (stablecoinAddress && stablecoinAddress.toLowerCase() === lowerAddress) {
      return symbol
    }
  }

  return undefined
}

/**
 * Get all supported stablecoin symbols for a given chain
 *
 * ✅ 获取指定链上所有支持的稳定币符号列表
 * Get list of all supported stablecoin symbols for a given chain
 *
 * @param chain - Chain enum value
 * @returns Array of stablecoin symbols (完整前端名称或简单符号)
 *
 * @example
 * ```typescript
 * // 主网
 * getStablecoinSymbolsByChain(MAINNET_CHAIN) // Returns ['USDC', 'USDT', 'DAI']
 *
 * // 其他链
 * getStablecoinSymbolsByChain(ChainEnum.Arbitrum) // Returns ['USDC_ARBITRUM', 'USDT_ARBITRUM_ONE', 'DAI_ARBITRUM_ONE']
 * getStablecoinSymbolsByChain(ChainEnum.Base) // Returns ['USDC_BASE']
 * ```
 */
export function getStablecoinSymbolsByChain(chain: Chain): string[] {
  const chainStablecoins = STABLECOIN_ADDRESSES[chain]
  if (!chainStablecoins) {
    return []
  }

  return Object.keys(chainStablecoins)
}

export function getStablecoinAddressByChain(chain: Chain, symbol: string): string | undefined {
  const chainStablecoins = STABLECOIN_ADDRESSES[chain]
  if (!chainStablecoins) {
    return undefined
  }

  // 首先尝试直接查找（支持完整前端名称和简单符号）
  if (chainStablecoins[symbol]) {
    return chainStablecoins[symbol]
  }

  // 如果直接查找失败，尝试使用简单符号作为回退（向后兼容）
  // 对于主网，简单符号是主要方式；对于其他链，完整名称是主要方式
  if (chain === MAINNET_CHAIN) {
    // 主网只使用简单符号，如果找不到就返回 undefined
    return undefined
  }

  // 对于其他链，如果传入的是简单符号（如 'USDC'），尝试查找对应的完整名称
  // 这需要根据链和符号推断完整名称
  const symbolUpper = symbol.toUpperCase()

  // 构建可能的完整名称
  const chainName = getChainNameForStablecoin(chain)
  if (chainName) {
    // 特殊处理：BNB 链的 DAI 和 BUSD 使用 _BSC 后缀
    if (chain === ChainEnum.Bnb && (symbolUpper === 'DAI' || symbolUpper === 'BUSD')) {
      const fullName = `${symbolUpper}_BSC`
      if (chainStablecoins[fullName]) {
        return chainStablecoins[fullName]
      }
    }
    // 特殊处理：Celo 的 cUSD 使用 CUSD_CELO
    if (chain === ChainEnum.Celo && symbolUpper === 'CUSD') {
      if (chainStablecoins[TokenKey.CUSD_CELO]) {
        return chainStablecoins[TokenKey.CUSD_CELO]
      }
    }
    // 特殊处理：Blast 的 USDB 使用 USDB_BLAST
    if (chain === ChainEnum.Blast && symbolUpper === 'USDB') {
      if (chainStablecoins[TokenKey.USDB_BLAST]) {
        return chainStablecoins[TokenKey.USDB_BLAST]
      }
    }
    // 对于其他情况，尝试构建完整名称（如 USDC -> USDC_ARBITRUM）
    const fullName = `${symbolUpper}_${chainName}`
    if (chainStablecoins[fullName]) {
      return chainStablecoins[fullName]
    }
    // 特殊处理：Arbitrum 的 USDT 和 DAI 使用 _ARBITRUM_ONE 后缀
    if (chain === ChainEnum.Arbitrum && (symbolUpper === 'USDT' || symbolUpper === 'DAI')) {
      const fullName = `${symbolUpper}_ARBITRUM_ONE`
      if (chainStablecoins[fullName]) {
        return chainStablecoins[fullName]
      }
    }
  }

  return undefined
}

/**
 * Get ERC20 token address by chain and symbol (tokens.ts key naming)
 *
 * ✅ 与 getStablecoinAddressByChain 逻辑一致，但使用 ERC20_ADDRESSES（含稳定币 + WBTC/UNI/OP/ARB 等）
 * 用于 validation 的 normalizeTokenAddress，使缓存键解析统一使用 ERC20 命名键。
 *
 * @param chain - Chain enum value
 * @param symbol - tokens.ts 导出名或简单符号（如 'USDC_ARBITRUM'、'WBTC'、'UNI'）
 * @returns 合约地址，未找到返回 undefined
 */
export function getErc20AddressByChain(chain: Chain, symbol: string): string | undefined {
  const chainErc20 = ERC20_ADDRESSES[chain]
  if (!chainErc20) {
    return undefined
  }

  if (chainErc20[symbol]) {
    return chainErc20[symbol]
  }

  if (chain === MAINNET_CHAIN) {
    return undefined
  }

  const symbolUpper = symbol.toUpperCase()
  const chainName = getChainNameForStablecoin(chain)
  if (chainName) {
    if (chain === ChainEnum.Bnb && (symbolUpper === 'DAI' || symbolUpper === 'BUSD')) {
      const fullName = `${symbolUpper}_BSC`
      if (chainErc20[fullName]) {
        return chainErc20[fullName]
      }
    }
    if (chain === ChainEnum.Celo && symbolUpper === 'CUSD') {
      if (chainErc20[TokenKey.CUSD_CELO]) {
        return chainErc20[TokenKey.CUSD_CELO]
      }
    }
    if (chain === ChainEnum.Blast && symbolUpper === 'USDB') {
      if (chainErc20[TokenKey.USDB_BLAST]) {
        return chainErc20[TokenKey.USDB_BLAST]
      }
    }
    if (
      chain === ChainEnum.Arbitrum &&
      (symbolUpper === 'USDT' || symbolUpper === 'DAI' || symbolUpper === 'WBTC')
    ) {
      const fullName = `${symbolUpper}_ARBITRUM_ONE`
      if (chainErc20[fullName]) {
        return chainErc20[fullName]
      }
    }
    const fullName = `${symbolUpper}_${chainName}`
    if (chainErc20[fullName]) {
      return chainErc20[fullName]
    }
  }

  return undefined
}

/**
 * 按 (chain, address) 反查 ERC20 符号：当地址在 ERC20_ADDRESSES[chain] 中时返回对应 symbol（TokenKey）。
 * 用于 getLocalToken 等需要「仅知地址、从 chainAddresses 补全 token 信息」的场景。
 *
 * @param chain - Chain enum value
 * @param address - Token contract address (case-insensitive)
 * @returns Symbol key (e.g. 'MNW', 'USDC') when found, undefined otherwise
 */
export function getErc20SymbolByChainAndAddress(chain: Chain, address: string): string | undefined {
  const chainErc20 = ERC20_ADDRESSES[chain]
  if (!chainErc20 || typeof address !== 'string') {
    return undefined
  }
  const lower = address.toLowerCase()
  for (const [symbol, addr] of Object.entries(chainErc20)) {
    if (addr?.toLowerCase() === lower) {
      return symbol
    }
  }
  return undefined
}

/**
 * Chain (string enum) → chainId 映射，仅用于 getBridgeTokenAddressByChainTypeSafe 入参规范化，避免依赖 client。
 * 与 graphql/client.ts CHAIN_TO_CHAIN_ID 中桥接相关链保持一致。
 */
const CHAIN_TO_CHAIN_ID_BRIDGE: Partial<Record<Chain, number>> = {
  [MAINNET_CHAIN]: MAINNET_CHAIN_ID,
  [ChainEnum.Arbitrum]: ChainId._42161,
  [ChainEnum.Base]: ChainId._8453,
  [ChainEnum.Optimism]: ChainId._10,
  [ChainEnum.Polygon]: ChainId._137,
  [ChainEnum.Avalanche]: ChainId._43114,
  [ChainEnum.Bnb]: ChainId._56,
  [ChainEnum.Celo]: ChainId._42220,
  [ChainEnum.Zksync]: ChainId._324,
  [ChainEnum.Zora]: ChainId._7777777,
  [ChainEnum.Worldchain]: ChainId._480,
  [ChainEnum.Soneium]: ChainId._1868,
  [ChainEnum.Unichain]: ChainId._130,
  [ChainEnum.Blast]: ChainId._81457,
  [ChainEnum.EthereumSepolia]: ChainId._11155111,
}

/** 所有桥接代币地址列表（数据来自 backend constants/bridgeLookup） */
export { getBridgeTokenAddressesFlat }

/**
 * Get bridge token address by chain and token type
 * 数据来自 @laotl5342/token-list-bridge-utils，后端必须与其一致。
 */
export function getBridgeTokenAddressByChainTypeSafe(
  chain: Chain | ChainId,
  tokenType: string,
): string | undefined {
  const chainIdNum: number | undefined =
    typeof chain === 'number'
      ? Number.isInteger(chain)
        ? chain
        : undefined
      : CHAIN_TO_CHAIN_ID_BRIDGE[chain as Chain]
  if (chainIdNum === undefined) {
    return undefined
  }
  return getBridgeTokenAddressByChainIdServer(chainIdNum, tokenType)
}

/**
 * 判断地址是否为已知桥接代币地址（BRIDGE_TOKEN_LOOKUP 中的任一代币）
 * 用于 Trading API、swappable tokens 等统一从本文件做桥接地址校验。
 *
 * @param address - 待检查地址
 * @returns true 当且仅当地址在 getBridgeTokenAddressesFlat() 中（忽略大小写）
 */
export function isBridgeTokenAddress(address: Maybe<string>): boolean {
  if (!address) {
    return false
  }
  const lower = address.toLowerCase()
  return getBridgeTokenAddressesFlat().some((a: string) => a.toLowerCase() === lower)
}

/**
 * 判断地址是否为「桥接相关」地址：桥接 base（POL/BNB/MATIC 等跨链）或桥接代币（USDC/USDT/WETH 等 L2 版）。
 * 统一入口：Trading API、token list、bridgeInfo 校验等只需调用本函数即可判断是否需按桥接逻辑处理。
 *
 * @param address - 待检查地址
 * @returns true 当 isBridgedBaseAddress(address) 或 isBridgeTokenAddress(address)
 */
export function isKnownBridgeRelatedAddress(address: Maybe<string>): boolean {
  return isBridgedBaseAddress(address) || isBridgeTokenAddress(address)
}

/**
 * Get chain name for stablecoin naming
 * 用于构建稳定币的完整前端名称（如 USDC_ARBITRUM）
 *
 * MAINNET_CHAIN (Ethereum) 有意不包含：主网稳定币用简单符号（USDC、USDT、DAI），无 _ETHEREUM 后缀
 */
function getChainNameForStablecoin(chain: Chain): string | undefined {
  const chainNameMap: Partial<Record<Chain, string>> = {
    [ChainEnum.Arbitrum]: 'ARBITRUM',
    [ChainEnum.Base]: 'BASE',
    [ChainEnum.Optimism]: 'OPTIMISM',
    [ChainEnum.Polygon]: 'POLYGON',
    [ChainEnum.Bnb]: NativeCurrencyName.BNB,
    [ChainEnum.Avalanche]: 'AVALANCHE',
    [ChainEnum.Celo]: NativeCurrencyName.CELO,
    [ChainEnum.Zksync]: 'ZKSYNC',
    [ChainEnum.Zora]: 'ZORA',
    [ChainEnum.Worldchain]: 'WORLD_CHAIN',
    [ChainEnum.Soneium]: 'SONEIUM',
    [ChainEnum.Unichain]: 'UNICHAIN',
    [ChainEnum.Solana]: 'SOLANA',
    [ChainEnum.Blast]: 'BLAST',
    [ChainEnum.EthereumSepolia]: 'SEPOLIA',
    [ChainEnum.AstrochainSepolia]: 'UNICHAIN_SEPOLIA',
    [ChainEnum.Monad]: 'monad',
    [ChainEnum.XLayer]: 'XLAYER',
  }
  return chainNameMap[chain]
}

/**
 * Get wrapped native token address by Chain enum
 *
 * @param chain - Chain enum value
 * @returns Wrapped native token address, or DEFAULT_WRAPPED_NATIVE_ADDRESS if not found
 */
export function getWrappedNativeAddressByChain(chain: Chain): string {
  return WRAPPED_NATIVE_CURRENCY_ADDRESSES[chain] ?? DEFAULT_WRAPPED_NATIVE_ADDRESS
}

/**
 * 按 chainId 同步获取包装原生地址（不依赖 Chain 枚举）。
 * 当 getChainFromChainId(chainId) 为 null 时，resolveCurrencyForPoolLookup 等可用此函数做 native→wrapped 回退。
 *
 * @param chainId - 链 ID
 * @returns 该链的 wrapped native 地址，未知链返回 DEFAULT_WRAPPED_NATIVE_ADDRESS
 */
export function getWrappedNativeAddressByChainIdSync(chainId: number): string {
  return WRAPPED_NATIVE_CURRENCY_ADDRESS_BY_CHAIN_ID[chainId] ?? DEFAULT_WRAPPED_NATIVE_ADDRESS
}

/**
 * 按 chainId 获取原生代币展示信息（symbol / name / decimals），用于 getTokenInfo 回退。
 *
 * @param chainId - 链 ID
 * @returns 该链原生币的 symbol/name/decimals，未知链返回 ETH 默认值
 */
export function getNativeDisplayByChainId(chainId: number): {
  symbol: string
  name: string
  decimals: number
} {
  return (
    NATIVE_CURRENCY_BY_CHAIN_ID[chainId] ?? {
      symbol: NativeCurrencyName.ETHER,
      name: 'Ether',
      decimals: 18,
    }
  )
}

/**
 * Get wrapped native token address by chain ID (number)
 * 优先通过 Chain 枚举解析；若不存在则使用 WRAPPED_NATIVE_CURRENCY_ADDRESS_BY_CHAIN_ID 回退，保证按 chainId 的 native→wrapped 一致。
 *
 * @param chainId - Chain ID number
 * @returns Wrapped native token address, or DEFAULT_WRAPPED_NATIVE_ADDRESS if not found
 */
export async function getWrappedNativeAddressByChainId(chainId: number): Promise<string> {
  try {
    const { CHAIN_TO_CHAIN_ID } = await import('../graphql/client.js')
    const chain = Object.entries(CHAIN_TO_CHAIN_ID).find(([, id]) => id === chainId)?.[0] as
      | Chain
      | undefined
    if (chain) {
      return getWrappedNativeAddressByChain(chain)
    }
  } catch (error) {
    getLogger().debug(
      'chainAddresses.ts:getWrappedNativeAddressByChainId',
      'Failed to get wrapped native address by chain ID',
      {
        chainId,
        error: error instanceof Error ? error.message : String(error),
      },
    )
  }
  return getWrappedNativeAddressByChainIdSync(chainId)
}

/**
 * Get native token address by chain（唯一实现，与前端 getNativeAddress(chainId) 对应）
 *
 * 返回该链前端期望的 nativeCurrency.address（对应 packages/uniswap getNativeAddress、chainInfo.nativeCurrency.address）。
 *
 * @param chain - Chain enum value
 * @returns Native token address for the chain (NATIVE_ADDRESSES[chain] ?? DEFAULT_NATIVE_ADDRESS)
 */
export function getNativeAddress(chain: Chain): string {
  return NATIVE_ADDRESSES[chain] ?? DEFAULT_NATIVE_ADDRESS
}

/**
 * 供池子 token 对匹配使用的 native + wrapped 地址（与 packages/sdk-core WETH9 一致）。
 * 优先使用 sdk-core WETH9[chainId] 作为 wrapped 权威来源，避免本地硬编码与 SDK 不一致导致 native/wrapped 匹配失败。
 *
 * @param chainId - Chain ID (number)
 * @returns { nativeAddress, wrappedAddress } 小写，用于 getLocalPoolsForTokenPair 等池匹配
 */
export function getNativeAndWrappedAddressesForPoolMatching(chainId: number): {
  nativeAddress: string
  wrappedAddress: string
} {
  const chain = getChainFromChainId(chainId)
  const nativeAddress = (chain ? getNativeAddress(chain) : DEFAULT_NATIVE_ADDRESS).toLowerCase()
  const weth9Token = WETH9[chainId]
  const wrappedAddress = (
    weth9Token
      ? weth9Token.address
      : chain
      ? getWrappedNativeAddressByChain(chain)
      : getWrappedNativeAddressByChainIdSync(chainId)
  ).toLowerCase()
  return { nativeAddress, wrappedAddress }
}

/**
 * 按 chainId 获取前端期望的原生代币地址（用于 Trading API / swappable tokens 等）
 * Get frontend-expected native token address by chainId (e.g. DEFAULT_NATIVE_ADDRESS for most chains, 0x1010... for Polygon).
 *
 * @param chainId - Chain ID (number)
 * @returns Native token address for the chain
 */
export function getFrontendNativeAddressByChainId(chainId: number): string {
  const chain = getChainFromChainId(chainId)
  if (!chain) {
    return DEFAULT_NATIVE_ADDRESS
  }
  const info = getChainAddressInfo(chain)
  return info?.nativeAddress ?? getNativeAddress(chain)
}

/**
 * 链对应的原生货币（symbol、name、address）
 * 与 NATIVE_ADDRESSES、NATIVE_CURRENCY_BY_CHAIN_ID 同源，按 Chain 聚合便于「按链扫一眼」，与 ERC20_ADDRESSES 的按链视图一致。
 */
type NativeCurrencyInfo = { symbol: string; name: string; address: string }
export const NATIVE_CURRENCY_BY_CHAIN: Partial<Record<Chain, NativeCurrencyInfo>> = (() => {
  const result: Partial<Record<Chain, NativeCurrencyInfo>> = {}
  for (const chain of Object.values(CHAIN_ID_TO_CHAIN) as Chain[]) {
    try {
      const chainId = getChainId(chain)
      const info = NATIVE_CURRENCY_BY_CHAIN_ID[chainId]
      const address = getNativeAddress(chain)
      if (info && address) {
        result[chain] = { symbol: info.symbol, name: info.name, address }
      }
    } catch {
      // chain 不在 CHAIN_TO_CHAIN_ID 中则跳过
    }
  }
  return result
})()

/**
 * 按 Chain 取该链原生货币（symbol、name、address）
 * 与 chainInfo.nativeCurrency、NATIVE_CURRENCY_BY_CHAIN 一致。
 */
export function getNativeCurrencyByChain(
  chain: Chain,
): { symbol: string; name: string; address: string } | undefined {
  const cached = NATIVE_CURRENCY_BY_CHAIN[chain]
  if (cached) {
    return cached
  }
  try {
    const chainId = getChainId(chain)
    const info = NATIVE_CURRENCY_BY_CHAIN_ID[chainId]
    const address = getNativeAddress(chain)
    if (info && address) {
      return { symbol: info.symbol, name: info.name, address }
    }
  } catch {
    // ignore
  }
  return undefined
}

/**
 * Check if an address or symbol is a native token placeholder（与前端 NATIVE_CHAIN_ID / NATIVE_TOKEN_PLACEHOLDER 一致）
 * 前端：packages/uniswap/src/constants/addresses.ts NATIVE_TOKEN_PLACEHOLDER = 'NATIVE'
 *
 * @param value - Address or symbol string to check
 * @returns True if NATIVE、native、前端 DEFAULT_NATIVE_ADDRESS（0xeeee…）、Trading API 全零原生占位等
 */
export function isNativePlaceholder(value: Maybe<string>): boolean {
  if (!value) {
    return false
  }
  const lower = String(value).trim().toLowerCase()
  if (lower === NATIVE_CHAIN_ID.toLowerCase()) {
    return true
  }
  if (lower === DEFAULT_NATIVE_ADDRESS.toLowerCase()) {
    return true
  }
  if (lower === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()) {
    return true
  }
  return false
}

/**
 * Map NATIVE placeholder (NATIVE_CHAIN_ID) to actual native token address for a given chain
 *
 * 将占位符 NATIVE_CHAIN_ID 转为该链的 getNativeAddress(chain)。与前端“传 NATIVE 时解析为 nativeCurrency.address”一致。
 *
 * @param address - Address string (NATIVE_CHAIN_ID / NATIVE_TOKEN_PLACEHOLDER or actual address)
 * @param chain - Chain enum value
 * @returns getNativeAddress(chain) when address is placeholder, otherwise address
 *
 * Cross-repo doc: sentinels match `packages/utilities/src/tokens/constants.ts`
 * (`BACKEND_NATIVE_TOKEN_ADDRESS_SENTINEL`, `ZERO_ADDRESS_NATIVE_SENTINEL` / 全零地址原生占位, `isNativeTokenAddressInput`).
 * 注意：`0x000…000` 不是 ERC-20 合约地址，而是应用层「当前链原生币」占位（Trading API 等与 `NATIVE_ADDRESS_FOR_TRADING_API` 一致）。
 */
export function mapNativePlaceholderToAddress(address: Maybe<string>, chain: Chain): string {
  if (!address || isNativePlaceholder(address)) {
    return getNativeAddress(chain)
  }
  const trimmed = String(address).trim()
  if (trimmed.toLowerCase() === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()) {
    return getNativeAddress(chain)
  }
  return address
}

/** @alias mapNativePlaceholderToAddress — 与前端“按 chain 解析 NATIVE 为地址”一致 */
export const resolveToNativeAddress = mapNativePlaceholderToAddress

/**
 * Network Layer Mapping
 *
 * ✅ 根据 NetworkLayer { L1 = 0, L2 = 1 } 映射链的网络层
 * Maps chains to their network layer based on NetworkLayer { L1 = 0, L2 = 1 }
 *
 * 用于地址映射：当查询 L1 链上的地址时，如果这个地址实际上是 L2 链的地址，自动映射到对应的 L2 链
 * Used for address mapping: when querying an address on an L1 chain, if the address is actually on an L2 chain, automatically map to the corresponding L2 chain
 */
// ✅ 延迟初始化 CHAIN_NETWORK_LAYER 以避免循环依赖
// Lazy initialize CHAIN_NETWORK_LAYER to avoid circular dependency
let CHAIN_NETWORK_LAYER: Partial<Record<Chain, NetworkLayerType>> | null = null

function getChainNetworkLayerMap(): Partial<Record<Chain, NetworkLayerType>> {
  if (CHAIN_NETWORK_LAYER === null) {
    const NetworkLayer = getNetworkLayer()
    CHAIN_NETWORK_LAYER = {
      // L1 Chains
      [MAINNET_CHAIN]: NetworkLayer.L1,
      [ChainEnum.Polygon]: NetworkLayer.L1,
      [ChainEnum.Bnb]: NetworkLayer.L1,
      [ChainEnum.Avalanche]: NetworkLayer.L1,
      [ChainEnum.Celo]: NetworkLayer.L1,

      // L2 Chains（含 Solana：与 chainInfo[Solana].networkLayer = L2 一致）
      [ChainEnum.Solana]: NetworkLayer.L2,
      [ChainEnum.Arbitrum]: NetworkLayer.L2,
      [ChainEnum.Optimism]: NetworkLayer.L2,
      [ChainEnum.Base]: NetworkLayer.L2,
      [ChainEnum.Blast]: NetworkLayer.L2,
      [ChainEnum.Zora]: NetworkLayer.L2,
      [ChainEnum.Zksync]: NetworkLayer.L2,
      [ChainEnum.Worldchain]: NetworkLayer.L2,
      [ChainEnum.Soneium]: NetworkLayer.L2,
      [ChainEnum.Unichain]: NetworkLayer.L2,
      [ChainEnum.XLayer]: NetworkLayer.L2,

      // Testnets
      [ChainEnum.EthereumSepolia]: NetworkLayer.L1,
      [ChainEnum.ArbitrumSepolia]: NetworkLayer.L2,
      [ChainEnum.BaseSepolia]: NetworkLayer.L2,
      [ChainEnum.AstrochainSepolia]: NetworkLayer.L2,
      [ChainEnum.Monad]: NetworkLayer.L1,
    } as const
  }
  return CHAIN_NETWORK_LAYER
}

/**
 * Address to Chain Mapping
 *
 * ✅ 根据地址映射到对应的链（基于 NetworkLayer）
 * Maps addresses to their corresponding chains based on NetworkLayer
 *
 * 用于处理前端查询：当前端查询 L1 链上的地址时，如果这个地址实际上是 L2 链的地址，自动映射到对应的 L2 链
 * Used to handle frontend queries: when frontend queries an address on an L1 chain, if the address is actually on an L2 chain, automatically map to the corresponding L2 chain
 *
 * 例如：
 * - 地址 0x4200000000000000000000000000000000000006 是多个 L2 链的 WETH 地址
 * - 当前端查询 ETHEREUM:0x4200000000000000000000000000000000000006 时
 * - 应该自动映射到对应的 L2 链（Optimism、Base、Zora 等）
 *
 * For example:
 * - Address 0x4200000000000000000000000000000000000006 is WETH address on multiple L2 chains
 * - When frontend queries ETHEREUM:0x4200000000000000000000000000000000000006
 * - Should automatically map to corresponding L2 chains (Optimism, Base, Zora, etc.)
 */
const ADDRESS_TO_CHAINS_MAP: Map<string, Chain[]> = new Map()

// ✅ 初始化地址到链的映射（基于 WRAPPED_NATIVE_CURRENCY_ADDRESSES、STABLECOIN_ADDRESSES、ERC20_ADDRESSES）
// Initialize address to chain mapping (WRAPPED_NATIVE_CURRENCY_ADDRESSES, STABLECOIN_ADDRESSES, ERC20_ADDRESSES)
function initializeAddressToChainsMap(): void {
  // ✅ 从 WRAPPED_NATIVE_CURRENCY_ADDRESSES 初始化
  // Initialize from WRAPPED_NATIVE_CURRENCY_ADDRESSES
  for (const [chain, address] of Object.entries(WRAPPED_NATIVE_CURRENCY_ADDRESSES)) {
    if (address && typeof address === 'string') {
      const lowerAddress = address.toLowerCase()
      const chainEnum = chain as Chain

      if (!ADDRESS_TO_CHAINS_MAP.has(lowerAddress)) {
        ADDRESS_TO_CHAINS_MAP.set(lowerAddress, [])
      }

      const chains = ADDRESS_TO_CHAINS_MAP.get(lowerAddress)!
      if (!chains.includes(chainEnum)) {
        chains.push(chainEnum)
      }
    }
  }

  // ✅ 从 ERC20_ADDRESSES 初始化（含稳定币及全部普通 ERC20，避免重复逻辑）
  // Initialize from ERC20_ADDRESSES (covers stablecoins + all common ERC20s)
  for (const [chain, tokens] of Object.entries(ERC20_ADDRESSES)) {
    if (tokens && typeof tokens === 'object') {
      const chainEnum = chain as Chain
      for (const [, address] of Object.entries(tokens)) {
        if (address && typeof address === 'string') {
          const lowerAddress = address.toLowerCase()

          if (!ADDRESS_TO_CHAINS_MAP.has(lowerAddress)) {
            ADDRESS_TO_CHAINS_MAP.set(lowerAddress, [])
          }

          const chains = ADDRESS_TO_CHAINS_MAP.get(lowerAddress)!
          if (!chains.includes(chainEnum)) {
            chains.push(chainEnum)
          }
        }
      }
    }
  }
}

// ✅ 初始化映射
// Initialize mapping
initializeAddressToChainsMap()

/**
 * Get network layer for a chain
 *
 * ✅ 根据 NetworkLayer { L1 = 0, L2 = 1 } 获取链的网络层
 * Gets the network layer for a chain based on NetworkLayer { L1 = 0, L2 = 1 }
 *
 * @param chain - Chain enum value
 * @returns Network layer (L1 or L2), or undefined if not found
 */
export function getChainNetworkLayer(chain: Chain): NetworkLayerType | undefined {
  const networkLayerMap = getChainNetworkLayerMap()
  return networkLayerMap[chain]
}

/**
 * Map address to correct chain based on NetworkLayer
 *
 * ✅ 根据 NetworkLayer 映射地址到正确的链
 * Maps address to correct chain based on NetworkLayer
 *
 * 当前端查询 L1 链上的地址时，如果这个地址实际上是 L2 链的地址，自动映射到对应的 L2 链
 * When frontend queries an address on an L1 chain, if the address is actually on an L2 chain, automatically map to the corresponding L2 chain
 *
 * @param address - Token address
 * @param requestedChain - Chain that was requested (may be L1)
 * @returns Correct chain for the address, or null if not found
 *
 * @example
 * ```typescript
 * // 前端查询 ETHEREUM:0x4200000000000000000000000000000000000006
 * // Frontend queries ETHEREUM:0x4200000000000000000000000000000000000006
 * const correctChain = mapAddressToChainByNetworkLayer('0x4200000000000000000000000000000000000006', MAINNET_CHAIN)
 * // Returns: ChainEnum.Optimism (or Base, Zora, etc.) - 因为这是 L2 链的地址
 * // Returns: ChainEnum.Optimism (or Base, Zora, etc.) - because this is an L2 chain address
 * ```
 */
export function mapAddressToChainByNetworkLayer(
  address: string,
  requestedChain: Chain,
): Chain | null {
  if (!address) {
    return null
  }

  const lowerAddress = address.toLowerCase()
  const requestedNetworkLayer = getChainNetworkLayer(requestedChain)
  const NetworkLayer = getNetworkLayer()

  // ✅ 如果请求的链是 L1，检查地址是否属于 L2 链
  // If requested chain is L1, check if address belongs to L2 chains
  if (requestedNetworkLayer === NetworkLayer.L1) {
    const possibleChains = ADDRESS_TO_CHAINS_MAP.get(lowerAddress)
    if (possibleChains && possibleChains.length > 0) {
      // ✅ 优先返回 L2 链（如果地址属于 L2 链）
      // Prefer returning L2 chains (if address belongs to L2 chains)
      const l2Chains = possibleChains.filter(
        (chain) => getChainNetworkLayer(chain) === NetworkLayer.L2,
      )
      if (l2Chains.length > 0) {
        // ✅ 返回第一个 L2 链（可以根据需要调整优先级）
        // Return first L2 chain (can adjust priority as needed)
        return l2Chains[0]
      }

      // ✅ 如果没有 L2 链，返回第一个匹配的链
      // If no L2 chains, return first matching chain
      return possibleChains[0]
    }
  }

  // ✅ 如果请求的链是 L2，检查地址是否属于该链或其他 L2 链
  // If requested chain is L2, check if address belongs to this chain or other L2 chains
  if (requestedNetworkLayer === NetworkLayer.L2) {
    const possibleChains = ADDRESS_TO_CHAINS_MAP.get(lowerAddress)
    if (possibleChains && possibleChains.length > 0) {
      // ✅ 优先返回请求的链（如果地址属于该链）
      // Prefer returning requested chain (if address belongs to this chain)
      if (possibleChains.includes(requestedChain)) {
        return requestedChain
      }

      // ✅ 否则返回第一个匹配的 L2 链
      // Otherwise return first matching L2 chain
      const l2Chains = possibleChains.filter(
        (chain) => getChainNetworkLayer(chain) === NetworkLayer.L2,
      )
      if (l2Chains.length > 0) {
        return l2Chains[0]
      }

      // ✅ 如果没有 L2 链，返回第一个匹配的链
      // If no L2 chains, return first matching chain
      return possibleChains[0]
    }
  }

  return null
}

/**
 * Get all chains that use a specific address
 *
 * ✅ 获取使用特定地址的所有链
 * Gets all chains that use a specific address
 *
 * @param address - Token address
 * @returns Array of chains that use this address
 */
export function getChainsByAddress(address: string): Chain[] {
  if (!address) {
    return []
  }

  const lowerAddress = address.toLowerCase()
  return ADDRESS_TO_CHAINS_MAP.get(lowerAddress) || []
}

/**
 * Check if a symbol is an unknown token symbol placeholder
 *
 * This function checks if the given symbol matches UNKNOWN_TOKEN_SYMBOL ('UNKNOWN').
 *
 * @param symbol - Token symbol string to check
 * @returns True if the symbol is the unknown token placeholder
 *
 * @example
 * ```typescript
 * isUnknownTokenSymbol('UNKNOWN') // Returns true
 * isUnknownTokenSymbol('unknown') // Returns true
 * isUnknownTokenSymbol('USDC') // Returns false
 * ```
 */
export function isUnknownTokenSymbol(symbol: Maybe<string>): boolean {
  if (!symbol) {
    return false
  }
  return (
    symbol === UNKNOWN_TOKEN_SYMBOL || symbol.toLowerCase() === UNKNOWN_TOKEN_SYMBOL.toLowerCase()
  )
}

/** Whether `address` is the frontend swapper/recipient placeholder when wallet is not connected. */
export function isUnconnectedSwapAddress(address: Maybe<string>): boolean {
  if (!address || typeof address !== 'string') {
    return false
  }
  return address.toLowerCase() === UNCONNECTED_ADDRESS.toLowerCase()
}

/** Quote / integration probes use low `from` addresses that cannot pass mainnet `eth_estimateGas`. */
export function isQuoteProbeSwapperAddress(address: Maybe<string>): boolean {
  if (!address || typeof address !== 'string') {
    return false
  }
  if (isUnconnectedSwapAddress(address)) {
    return true
  }
  const lower = address.trim().toLowerCase()
  if (!/^0x[0-9a-f]{40}$/.test(lower)) {
    return false
  }
  return /^0x0{30,}[0-9a-f]{1,10}$/.test(lower)
}

const KNOWN_NON_STABLE_DECIMALS_BY_KEY: Readonly<Record<string, number>> = {
  [TokenKey.WBTC]: 8,
  [TokenKey.WBTC_ARBITRUM_ONE]: 8,
  [TokenKey.WBTC_BASE]: 8,
  [TokenKey.WBTC_OPTIMISM]: 8,
  [TokenKey.WBTC_POLYGON]: 8,
}

/**
 * Known ERC-20 decimals for stablecoins and select tokens (WBTC, etc.), aligned with packages/uniswap tokens.ts.
 * Returns undefined when the address is not in the registry.
 */
export function getKnownTokenDecimalsByChain(chain: Chain, address: string): number | undefined {
  if (!address || typeof address !== 'string') {
    return undefined
  }
  const stableKey = getStablecoinSymbolByChain(chain, address)
  if (stableKey && stableKey in STABLECOIN_DECIMALS_BY_KEY) {
    return STABLECOIN_DECIMALS_BY_KEY[stableKey as keyof typeof STABLECOIN_DECIMALS_BY_KEY]
  }
  const erc20Key = getErc20SymbolByChainAndAddress(chain, address)
  if (!erc20Key) {
    return undefined
  }
  if (erc20Key in KNOWN_NON_STABLE_DECIMALS_BY_KEY) {
    return KNOWN_NON_STABLE_DECIMALS_BY_KEY[erc20Key]
  }
  if (erc20Key in STABLECOIN_DECIMALS_BY_KEY) {
    return STABLECOIN_DECIMALS_BY_KEY[erc20Key as keyof typeof STABLECOIN_DECIMALS_BY_KEY]
  }
  return undefined
}
