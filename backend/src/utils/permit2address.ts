import { PERMIT2_ADDRESS, permit2Address } from '@laotl5342/permit2-sdk';
import {
  getUniversalRouterAddress,
  type UniversalRouterVersion,
} from '@laotl5342/universal-router';

export type { UniversalRouterVersion };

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

/**
 * Sepolia Data-Sync live node (spenders[0]). Permit / syncWithPermit spender — not UR.
 * Keep in sync with apps/web `constants/dataSyncSepolia.ts`.
 */
export const SEPOLIA_DATA_SYNC_NODE = '0x695f63A7451FB5Fd2dC680Fe0501d430d84552C4';

/**
 * Permit2 Layer B spender.
 * Sepolia → Data-Sync node Proxy. Other chains → Universal Router
 * (`@laotl5342/universal-router`, x-universal-router-version header).
 */
export function getPermit2AllowanceSpenderAddress(
  chainId: number,
  universalRouterVersion: UniversalRouterVersion = '2.0',
): string {
  if (chainId === 11155111) {
    return SEPOLIA_DATA_SYNC_NODE;
  }
  const routerAddress = getUniversalRouterAddress(chainId, universalRouterVersion);
  if (!routerAddress) {
    throw new Error(
      `Universal Router address not configured for chainId ${chainId} version ${universalRouterVersion}`,
    );
  }
  return routerAddress;
}

/** Re-export for callers that need canonical Permit2 without chain lookup. */
export { PERMIT2_ADDRESS };
