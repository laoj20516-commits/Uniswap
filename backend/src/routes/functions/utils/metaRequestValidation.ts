import { isValidExploreChainUrlParam } from './exploreUrlParamToGraphqlChain.js'

const ETH_ADDRESS_REGEX = /^0x[a-fA-F0-9]{40}$/
const INVALID_ADDRESSES = new Set(['', '0x0', '0x0000000000000000000000000000000000000000'])

/** Parsed explore meta URL segment: token or pool (never null — unsupported paths omit the whole parse result). */
export type MetaPathKind = 'token' | 'pool'

/** Frontend contract: invalid address/chain → no OG meta (404 on `/api/meta`, plain HTML on explore routes). */
export function isInvalidMetaRequest(
  kind: MetaPathKind,
  chain: string,
  address: string,
): boolean {
  const addr = (address ?? '').trim()
  if (!isValidExploreChainUrlParam(chain)) {
    return true
  }
  if (INVALID_ADDRESSES.has(addr)) {
    return true
  }
  if (kind === 'pool') {
    return !ETH_ADDRESS_REGEX.test(addr)
  }
  if (addr === 'NATIVE' || addr === 'native') {
    return false
  }
  return !ETH_ADDRESS_REGEX.test(addr)
}

export function isInvalidTokenMetaRequest(chain: string, address: string): boolean {
  return isInvalidMetaRequest('token', chain, address)
}

export function isInvalidPoolMetaRequest(chain: string, address: string): boolean {
  return isInvalidMetaRequest('pool', chain, address)
}
