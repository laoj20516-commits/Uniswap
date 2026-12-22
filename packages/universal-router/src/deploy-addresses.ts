/**
 * Universal Router deploy addresses by chainId + version.
 *
 * Production lookup (upstream standard): `@uniswap/universal-router-sdk` CHAIN_CONFIGS.
 * Fallback: `deploy-addresses/*.json` → `deploy-addresses.generated.ts` for local-only chains/versions.
 *
 * Version mapping: 1.2 → V1_2, 2.0 → V2_0, 2.2.0 → V2_2_0 (permissioned pools).
 */

import {
  UniversalRouterVersion as SdkUniversalRouterVersion,
  UNIVERSAL_ROUTER_ADDRESS,
} from '@uniswap/universal-router-sdk'

import { ADDRESSES_FROM_DEPLOY_JSON, type GeneratedUniversalRouterVersion } from './deploy-addresses.generated.js'

export type UniversalRouterVersion = '1.2' | '2.0' | '2.2.0'

const VERSION_TO_SDK: Record<UniversalRouterVersion, SdkUniversalRouterVersion> = {
  '1.2': SdkUniversalRouterVersion.V1_2,
  '2.0': SdkUniversalRouterVersion.V2_0,
  '2.2.0': SdkUniversalRouterVersion.V2_2_0,
}

function addressFromDeployJson(chainId: number, version: UniversalRouterVersion): string | null {
  if (version !== '1.2' && version !== '2.0') {
    return null
  }
  const generatedVersion: GeneratedUniversalRouterVersion = version
  return ADDRESSES_FROM_DEPLOY_JSON[chainId]?.[generatedVersion] ?? null
}

/**
 * Returns the Universal Router contract address for the given chain and version.
 * Aligns with x-universal-router-version header and frontend UNIVERSAL_ROUTER_ADDRESS(version, chainId).
 *
 * @param chainId - Chain ID (e.g. 1, 42161, 8453)
 * @param version - '1.2' | '2.0' | '2.2.0' (2.2.0 required for permissioned v4 pools)
 * @returns Address or null if not configured for the chain
 */
export function getUniversalRouterAddress(chainId: number, version: UniversalRouterVersion): string | null {
  const sdkVersion = VERSION_TO_SDK[version]
  try {
    return UNIVERSAL_ROUTER_ADDRESS(sdkVersion, chainId)
  } catch {
    return addressFromDeployJson(chainId, version)
  }
}
