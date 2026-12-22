import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import type { PositionInfo, V3PositionInfo } from 'components/Liquidity/types'

export enum MigrateV3PageStatus {
  Loading = 'loading',
  Error = 'error',
  NotFound = 'not_found',
  UnsupportedVersion = 'unsupported_version',
  Ready = 'ready',
}

export function getMigrateV3PageStatus({
  positionLoading,
  isError,
  position,
  positionInfo,
}: {
  positionLoading: boolean
  isError: boolean
  position?: unknown
  positionInfo?: PositionInfo
}): MigrateV3PageStatus {
  if (positionLoading) {
    return MigrateV3PageStatus.Loading
  }
  if (isError && !position) {
    return MigrateV3PageStatus.Error
  }
  if (!position || !positionInfo) {
    return MigrateV3PageStatus.NotFound
  }
  if (positionInfo.version !== ProtocolVersion.V3) {
    return MigrateV3PageStatus.UnsupportedVersion
  }
  return MigrateV3PageStatus.Ready
}

export function asV3PositionInfo(positionInfo: PositionInfo): V3PositionInfo | undefined {
  return positionInfo.version === ProtocolVersion.V3 ? (positionInfo as V3PositionInfo) : undefined
}
