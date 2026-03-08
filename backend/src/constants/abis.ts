/**
 * Smart Contract ABI Definitions
 *
 * 智能合约 ABI 定义集合
 *
 * ✅ 统一从 monorepo packages 导入 ABI，避免重复定义；无包可引的保留本地定义。
 * ABIs are imported from packages (uniswap-v2-subgraph, uniswap-v3-subgraph) where available.
 *
 * 数据源 / Sources:
 * - ERC20: packages/uniswap-v3-subgraph/abis/ERC20.json
 * - V3 Pool: packages/uniswap-v3-subgraph/abis/pool.json
 * - V2 Pair: packages/uniswap-v2-subgraph/abis/pair.json
 * - DELEGATION_REGISTRY: 无包定义，本地保留 (Gnosis DelegateRegistry / ERC-7484)
 * - ERC20 子集 (BASIC/APPROVAL/TRANSFER/INFO): 各包仅提供完整 ERC20，子集保留本地以保持最小调用面
 */

// 从各包直接导入（包已配置 type: module 与 exports 的 ABI 路径）
import erc20Json from 'uniswap-v3-subgraph/abis/ERC20.json' with { type: 'json' }
import poolJson from 'uniswap-v3-subgraph/abis/pool.json' with { type: 'json' }
import pairJson from 'uniswap-v2-subgraph/abis/pair.json' with { type: 'json' }

/** 完整 ERC20 ABI（来自 uniswap-v3-subgraph），供 quote、approval、send 等使用 */
export const ERC20_ABI = erc20Json as readonly unknown[] as typeof erc20Json

/**
 * ERC20 Basic ABI (仅包含基础读取方法)
 * 用于只需要获取代币基本信息（name, symbol, decimals）的场景；无包提供子集，保留本地。
 */
export const ERC20_BASIC_ABI = [
  'function name() external view returns (string)',
  'function symbol() external view returns (string)',
  'function decimals() external view returns (uint8)',
] as const

/**
 * ERC20 Transfer ABI (仅包含转账相关方法)
 * 无包提供子集，保留本地。
 */
export const ERC20_TRANSFER_ABI = [
  'function decimals() external view returns (uint8)',
  'function transfer(address to, uint256 amount) external returns (bool)',
] as const

/**
 * ERC20 Approval ABI (仅包含授权相关方法)
 * 无包提供子集，保留本地。
 */
export const ERC20_APPROVAL_ABI = [
  'function decimals() external view returns (uint8)',
  'function symbol() external view returns (string)',
  'function name() external view returns (string)',
  'function allowance(address owner, address spender) external view returns (uint256)',
  'function approve(address spender, uint256 amount) external returns (bool)',
] as const

/**
 * ERC20 Info ABI (包含代币信息和总供应量)
 * 无包提供子集，保留本地。
 */
export const ERC20_INFO_ABI = [
  'function name() external view returns (string)',
  'function symbol() external view returns (string)',
  'function decimals() external view returns (uint8)',
  'function totalSupply() external view returns (uint256)',
] as const

/** Uniswap V3 Pool 完整 ABI（来自 uniswap-v3-subgraph），用于 live price 读取 slot0 / liquidity */
export const UNISWAP_V3_POOL_STATE_ABI = poolJson as readonly unknown[] as typeof poolJson

/** Uniswap V2 Pair 完整 ABI（来自 uniswap-v2-subgraph），用于 getReserves 等 */
export const UNISWAP_V2_PAIR_RESERVES_ABI = pairJson as readonly unknown[] as typeof pairJson

/**
 * Gnosis DelegateRegistry / ERC-7484-style delegation mapping
 * delegation(delegator, id) => delegate address
 * 无包定义，本地保留。@see https://github.com/gnosis/delegate-registry
 */
export const DELEGATION_REGISTRY_ABI = [
  'function delegation(address delegator, bytes32 id) external view returns (address delegate)',
] as const
