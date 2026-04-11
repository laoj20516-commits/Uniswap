// eslint-disable-next-line no-restricted-imports
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import type {
  AllV3TicksQuery,
  AllV4TicksQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

export type V3PoolTicksList = NonNullable<NonNullable<AllV3TicksQuery['v3Pool']>['ticks']>
export type V4PoolTicksList = NonNullable<NonNullable<AllV4TicksQuery['v4Pool']>['ticks']>

/** Single tick from either pool API shape (for chart / `computeSurroundingTicks`). */
export type TickData =
  | NonNullable<V3PoolTicksList[number]>
  | NonNullable<V4PoolTicksList[number]>

/**
 * Tick pages from `AllV3Ticks` or `AllV4Ticks`.
 * Use an array of union elements (not `V3[] | V4[]`) so spreads like `[...prev, ...page]` and `useState` stay well-typed.
 */
export type Ticks = (TickData | undefined)[]

/**
 * Extract `ticks` from the active AllV3/AllV4 ticks query payload (no `any`).
 * Query documents are disjoint: V3 data only has `v3Pool`, V4 only `v4Pool`.
 */
export function getPoolTicksFromAllTicksQueryData(
  version: ProtocolVersion,
  data: AllV3TicksQuery | AllV4TicksQuery | undefined,
): Ticks {
  if (!data) {
    return []
  }
  if (version === ProtocolVersion.V3 && 'v3Pool' in data) {
    return data.v3Pool?.ticks ?? []
  }
  if (version === ProtocolVersion.V4 && 'v4Pool' in data) {
    return data.v4Pool?.ticks ?? []
  }
  return []
}
