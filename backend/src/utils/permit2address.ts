import { PERMIT2_ADDRESS, permit2Address } from '@laotl5342/permit2-sdk';

/**
 * 本后端 Permit2 路由显式支持的链（其余 chainId 不返回地址，避免误用默认部署）。
 * 地址解析与 `@laotl5342/permit2-sdk` 的 {@link permit2Address} 一致（如 zkSync Era 324 为单独部署）。
 */
const SUPPORTED_PERMIT2_CHAIN_IDS: ReadonlySet<number> = new Set([
  1, // Ethereum Mainnet
  5, // Goerli（已废弃；与 SDK 一致为 canonical PERMIT2）
  10, // Optimism
  56, // BNB Smart Chain
  137, // Polygon
  324, // zkSync Era（SDK 内单独地址）
  43113, // Avalanche Fuji
  43114, // Avalanche C-Chain
  42161, // Arbitrum One
  8453, // Base
  11155111, // Sepolia
]);

/**
 * 返回给定链上 Permit2 合约地址（与官方 permit2-sdk 部署表一致）。
 * @throws 当 chainId 不在 {@link SUPPORTED_PERMIT2_CHAIN_IDS} 时
 */
export function getPermit2Address(chainId: number): string {
  if (!SUPPORTED_PERMIT2_CHAIN_IDS.has(chainId)) {
    throw new Error(`Unsupported chainId: ${chainId}`);
  }
  return permit2Address(chainId);
}

/** Allowance 查询中的 spender，与 SDK 主网 canonical Permit2 地址一致（Universal Router / 集成约定） */
export const SPENDER_ADDRESS = PERMIT2_ADDRESS;
