/**
 * Chain Service
 *
 * 与 schema.graphql 中 Chain 枚举及 chain/chains 查询参数对齐的单一服务入口。
 * 集中提供：Chain ↔ chainId 转换、校验、支持链列表、测试网判断等。
 *
 * 数据源约定：
 * - Chain ↔ chainId 映射及合法链列表：constants/chainAddresses（唯一数据源）
 * - 校验与规范化：graphql/utils/validation（validateChain、normalizeChain 等）
 *
 * 其他服务（如 nftService、currencyService、QueryResolver）需要链相关逻辑时，
 * 可从此文件导入，避免散落引用 chainAddresses / client / validation。
 */

import type { Chain } from '../../types/chain.js'
import {
  getChainId,
  getChainFromChainId,
  CHAIN_TO_CHAIN_ID,
  VALID_CHAINS,
  SUPPORTED_CHAINS_FOR_LOCAL_DATA,
  isTestnetChainId,
} from '../../constants/chainAddresses.js'
import {
  normalizeChain,
  validateChain,
  validateChainWithWarning,
  validateChainFromChainId,
  validateChainFromChainIdSafe,
  isSupportedChainForLocalData,
} from '../utils/validation.js'

// ---------------------------------------------------------------------------
// Re-exports（单一入口，供 resolvers 与其他 services 使用）
// ---------------------------------------------------------------------------

export {
  getChainId,
  getChainFromChainId,
  VALID_CHAINS,
  SUPPORTED_CHAINS_FOR_LOCAL_DATA,
  isTestnetChainId,
  normalizeChain,
  validateChain,
  validateChainWithWarning,
  validateChainFromChainId,
  validateChainFromChainIdSafe,
  isSupportedChainForLocalData,
}

// ---------------------------------------------------------------------------
// 测试网判断（与 client.ts 逻辑一致，避免 services 层依赖 client）
// ---------------------------------------------------------------------------

/**
 * 根据 Chain 枚举名称判断是否为测试网（含 GOERLI、SEPOLIA、TESTNET）。
 */
export function isTestnetChain(chain: Chain): boolean {
  const chainUpper = chain.toUpperCase()
  return (
    chainUpper.includes('GOERLI') ||
    chainUpper.includes('SEPOLIA') ||
    chainUpper.includes('TESTNET')
  )
}

/**
 * 判断是否为 Solana 链（schema 中 Chain.SOLANA）。
 */
export function isSolanaChain(chain: Chain): boolean {
  return chain.toUpperCase() === 'SOLANA'
}

/**
 * Chain → chainId 映射表（只读），用于需要遍历或查找的场景。
 * 日常转换请使用 getChainId(chain)。与 schema Chain 枚举、chainAddresses 单一数据源一致。
 */
export { CHAIN_TO_CHAIN_ID }
