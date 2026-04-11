/**
 * Universal Router deploy addresses by chainId.
 * Data source: deploy-addresses/*.json in this package.
 * Version mapping: 1.2 -> UniversalRouterV1_2_V2Support, 2.0 -> UniversalRouterV2.
 */
type UniversalRouterVersion = '1.2' | '2.0';
/**
 * Returns the Universal Router contract address for the given chain and version.
 * Aligns with x-universal-router-version header and frontend UNIVERSAL_ROUTER_ADDRESS(version, chainId).
 *
 * @param chainId - Chain ID (e.g. 1, 42161, 8453)
 * @param version - '1.2' (UniversalRouterV1_2_V2Support) or '2.0' (UniversalRouterV2)
 * @returns Address or null if not configured for the chain
 */
declare function getUniversalRouterAddress(chainId: number, version: UniversalRouterVersion): string | null;

export { type UniversalRouterVersion, getUniversalRouterAddress };
