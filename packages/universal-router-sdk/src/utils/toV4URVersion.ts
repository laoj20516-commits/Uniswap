import { URVersion } from '@uniswap/v4-sdk'
import { UniversalRouterVersion } from './constants'

/** Value → enum member map so shared string versions resolve without casting across package boundaries. */
const UR_VERSION_BY_VALUE: Readonly<Record<string, URVersion>> = Object.fromEntries(
  (Object.values(URVersion) as URVersion[]).map((value) => [value, value])
)

/**
 * Bridge UniversalRouterVersion → v4-sdk URVersion.
 * Shared string values map 1:1 when both enums stay in sync; unmapped versions throw.
 */
export function toV4URVersion(version?: UniversalRouterVersion): URVersion {
  if (version === undefined) return URVersion.V2_0
  const mapped = UR_VERSION_BY_VALUE[version]
  if (mapped === undefined) {
    throw new Error(`No v4-sdk URVersion mapping for UniversalRouterVersion: ${version}`)
  }
  return mapped
}
