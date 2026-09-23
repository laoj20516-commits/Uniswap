/**
 * 与 `packages/smart-order-router/src/util/chains.ts` 中 `ID_TO_PROVIDER` 使用的 **环境变量名** 对齐。
 * 值为完整 RPC HTTPS（与 AlphaRouter / 集成测约定一致），非 routing-api 的 `INFURA_137=projectId` 令牌模式。
 *
 * @see packages/smart-order-router/src/util/chains.ts — ID_TO_PROVIDER
 * @see backend/docs/RPC_SYNC_CHECKLIST.md — 新链时与本表、rpcConfig 同步
 */
import { ChainId } from '../types/tradingApi.js'

/** chainId → `process.env` 键名（值应为完整 JSON-RPC URL） */
export const CHAIN_ID_TO_SOR_JSON_RPC_ENV: Partial<Record<ChainId, string>> = {
  [ChainId._1]: 'JSON_RPC_PROVIDER',
  [ChainId._10]: 'JSON_RPC_PROVIDER_OPTIMISM',
  [ChainId._56]: 'JSON_RPC_PROVIDER_BNB',
  [ChainId._130]: 'JSON_RPC_PROVIDER_UNICHAIN',
  [ChainId._137]: 'JSON_RPC_PROVIDER_POLYGON',
  [ChainId._324]: 'JSON_RPC_PROVIDER_ZKSYNC',
  [ChainId._480]: 'JSON_RPC_PROVIDER_WORLDCHAIN',
  [ChainId._1868]: 'JSON_RPC_PROVIDER_SONEIUM',
  [ChainId._8453]: 'JSON_RPC_PROVIDER_BASE',
  [ChainId._101]: 'JSON_RPC_PROVIDER_SOLANA',
  [ChainId._143]: 'JSON_RPC_PROVIDER_MONAD',
  [ChainId._42161]: 'JSON_RPC_PROVIDER_ARBITRUM_ONE',
  [ChainId._42220]: 'JSON_RPC_PROVIDER_CELO',
  [ChainId._43114]: 'JSON_RPC_PROVIDER_AVALANCHE',
  [ChainId._81457]: 'JSON_RPC_PROVIDER_BLAST',
  [ChainId._7777777]: 'JSON_RPC_PROVIDER_ZORA',
  [ChainId._1301]: 'JSON_RPC_PROVIDER_UNICHAIN_SEPOLIA',
  [ChainId._84532]: 'JSON_RPC_PROVIDER_BASE_SEPOLIA',
  [ChainId._11155111]: 'JSON_RPC_PROVIDER_SEPOLIA',
  [ChainId._10143]: 'JSON_RPC_PROVIDER_MONAD_TESTNET',
  [ChainId._196]: 'JSON_RPC_PROVIDER_XLAYER',
}

/**
 * 读取与 smart-order-router `ID_TO_PROVIDER(chainId)` 同源的 env（若已设置且非空串）。
 */
export function getTrimmedSorStyleJsonRpcProviderUrl(chainId: ChainId | number): string | null {
  const id = chainId as ChainId
  const key = CHAIN_ID_TO_SOR_JSON_RPC_ENV[id]
  if (!key) {
    return null
  }
  const v = process.env[key]
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : null
}
