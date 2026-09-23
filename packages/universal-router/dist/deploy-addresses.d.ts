/**
 * Universal Router deploy addresses by chainId + version.
 *
 * Production lookup (upstream standard): `@uniswap/universal-router-sdk` CHAIN_CONFIGS.
 * Fallback: `deploy-addresses/*.json` → `deploy-addresses.generated.ts` for local-only chains/versions.
 *
 * Version mapping: 1.2 → V1_2, 2.0 → V2_0, 2.2.0 → V2_2_0 (permissioned pools).
 */
type UniversalRouterVersion = '1.2' | '2.0' | '2.2.0';
/**
 * Returns the Universal Router contract address for the given chain and version.
 * Aligns with x-universal-router-version header and frontend UNIVERSAL_ROUTER_ADDRESS(version, chainId).
 *
 * @param chainId - Chain ID (e.g. 1, 42161, 8453)
 * @param version - '1.2' | '2.0' | '2.2.0' (2.2.0 required for permissioned v4 pools)
 * @returns Address or null if not configured for the chain
 */
declare function getUniversalRouterAddress(chainId: number, version: UniversalRouterVersion): string | null;

export { type UniversalRouterVersion, getUniversalRouterAddress };
