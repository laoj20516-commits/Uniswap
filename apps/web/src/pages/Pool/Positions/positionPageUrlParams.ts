import { BigNumber } from '@ethersproject/bignumber'
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'

/**
 * Parses the `tokenId` route param for `/positions/v3|v4/:chainName/:tokenId`.
 * Returns `undefined` when missing or not a valid uint256 string for {@link BigNumber.from}.
 */
export function parsePositionTokenIdFromUrl(tokenIdFromUrl: string | undefined): BigNumber | undefined {
  if (!tokenIdFromUrl) {
    return undefined
  }
  try {
    return BigNumber.from(tokenIdFromUrl)
  } catch {
    return undefined
  }
}

/**
 * Maps the current location pathname to the pools REST {@link ProtocolVersion} filter
 * (same rules as `PositionPage` / `useGetPositionQuery` input).
 */
export function getPositionProtocolVersionFromPathname(pathname: string): ProtocolVersion {
  if (pathname.includes('v3')) {
    return ProtocolVersion.V3
  }
  if (pathname.includes('v4')) {
    return ProtocolVersion.V4
  }
  return ProtocolVersion.UNSPECIFIED
}
