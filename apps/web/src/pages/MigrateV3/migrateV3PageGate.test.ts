import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import type { PositionInfo } from 'components/Liquidity/types'
import {
  MigrateV3PageStatus,
  asV3PositionInfo,
  getMigrateV3PageStatus,
} from 'pages/MigrateV3/migrateV3PageGate'

const v3PositionInfo = {
  version: ProtocolVersion.V3,
} as PositionInfo

const v4PositionInfo = {
  version: ProtocolVersion.V4,
} as PositionInfo

describe('getMigrateV3PageStatus', () => {
  it('should return loading when position is loading', () => {
    expect(
      getMigrateV3PageStatus({
        positionLoading: true,
        isError: false,
        position: {},
        positionInfo: v3PositionInfo,
      }),
    ).toBe(MigrateV3PageStatus.Loading)
  })

  it('should return error when the query failed without position data', () => {
    expect(
      getMigrateV3PageStatus({
        positionLoading: false,
        isError: true,
        position: undefined,
        positionInfo: undefined,
      }),
    ).toBe(MigrateV3PageStatus.Error)
  })

  it('should return not_found when position or positionInfo is missing', () => {
    expect(
      getMigrateV3PageStatus({
        positionLoading: false,
        isError: false,
        position: undefined,
        positionInfo: undefined,
      }),
    ).toBe(MigrateV3PageStatus.NotFound)
  })

  it('should return unsupported_version when position is not v3', () => {
    expect(
      getMigrateV3PageStatus({
        positionLoading: false,
        isError: false,
        position: {},
        positionInfo: v4PositionInfo,
      }),
    ).toBe(MigrateV3PageStatus.UnsupportedVersion)
  })

  it('should return ready for a v3 position', () => {
    expect(
      getMigrateV3PageStatus({
        positionLoading: false,
        isError: false,
        position: {},
        positionInfo: v3PositionInfo,
      }),
    ).toBe(MigrateV3PageStatus.Ready)
  })
})

describe('asV3PositionInfo', () => {
  it('should return v3 position info only for v3 positions', () => {
    expect(asV3PositionInfo(v3PositionInfo)).toBe(v3PositionInfo)
    expect(asV3PositionInfo(v4PositionInfo)).toBeUndefined()
  })
})
