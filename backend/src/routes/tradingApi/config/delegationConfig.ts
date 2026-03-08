/**
 * Delegation Registry Config
 *
 * 可选配置每链的委托注册表合约地址，用于 walletCheckDelegation 链上查询。
 *
 * ## Fallback 逻辑
 * - **未配置 DELEGATION_REGISTRY_{chainId}**：不查询 registry，仅用 eth_getCode 区分 EOA/合约；
 *   currentDelegationAddress 为 null，latestDelegationAddress 返回 Calibur 地址供客户端参考。
 * - **已配置**：调用 Gnosis 风格 delegation(delegator, id)，若返回非零地址则填充 currentDelegationAddress。
 *
 * ## EIP-7702 说明
 * EIP-7702 委托为交易级临时性，无持久链上状态。本配置用于 Gnosis DelegateRegistry 等
 * 持久化委托注册表（如 NFT 冷钱包委托）；Calibur/7702 本身无 registry。
 *
 * ## 环境变量
 * DELEGATION_REGISTRY_1, DELEGATION_REGISTRY_137, ... (42 字符 0x 地址)
 */

/** bytes32 id for Uniswap/Calibur context when querying delegation registry */
export const UNISWAP_DELEGATION_ID = '0x756e697377617000000000000000000000000000000000000000000000000000' // "uniswap" padded

/** Delegation registry addresses per chain (optional; env overrides) */
const REGISTRY_BY_CHAIN: Partial<Record<number, string>> = {
  // 1: '0x...', // Ethereum - prefer DELEGATION_REGISTRY_1 env
}

export function getDelegationRegistryAddress(chainId: number): string | null {
  const envKey = `DELEGATION_REGISTRY_${chainId}`
  const envAddr = process.env[envKey]
  if (envAddr && typeof envAddr === 'string' && envAddr.startsWith('0x') && envAddr.length === 42) {
    return envAddr
  }
  return REGISTRY_BY_CHAIN[chainId] ?? null
}
