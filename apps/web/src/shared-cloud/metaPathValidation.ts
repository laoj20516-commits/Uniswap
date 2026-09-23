import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { isExploreChainUrlParam } from 'shared-cloud/cloudApiPaths'

const ETH_ADDRESS_REGEX = /^0x[a-fA-F0-9]{40}$/
const INVALID_ADDRESSES = new Set(['', '0x0', '0x0000000000000000000000000000000000000000'])

/**
 * Invalid explore token paths must not trigger GraphQL / meta injection
 * (aligned with backend `metaApi` `isInvalidMetaRequest` and cloud integration tests).
 */
export function isInvalidExploreTokenMetaPath(chainName: string, tokenAddress: string): boolean {
  if (!chainName?.trim() || !isExploreChainUrlParam(chainName)) {
    return true
  }
  const addr = tokenAddress.trim()
  if (INVALID_ADDRESSES.has(addr)) {
    return true
  }
  if (addr === NATIVE_CHAIN_ID || addr.toLowerCase() === 'native') {
    return false
  }
  return !ETH_ADDRESS_REGEX.test(addr)
}

export function isInvalidExplorePoolMetaPath(chainName: string, poolAddress: string): boolean {
  if (!chainName?.trim() || !isExploreChainUrlParam(chainName)) {
    return true
  }
  const addr = poolAddress.trim()
  if (INVALID_ADDRESSES.has(addr)) {
    return true
  }
  return !ETH_ADDRESS_REGEX.test(addr)
}
