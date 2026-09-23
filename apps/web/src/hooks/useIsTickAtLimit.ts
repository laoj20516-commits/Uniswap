import { TickMath, nearestUsableTick } from '@laotl5342/v3-sdk'
import { useMemo } from 'react'
import { Bound } from 'state/mint/v3/actions'

export default function useIsTickAtLimit(
  tickSpacing: number | undefined,
  tickLower: number | undefined,
  tickUpper: number | undefined,
) {
  return useMemo(
    () => ({
      [Bound.LOWER]:
        tickSpacing != null && tickLower != null && !Number.isNaN(tickLower)
          ? tickLower === nearestUsableTick(TickMath.MIN_TICK, tickSpacing)
          : undefined,
      [Bound.UPPER]:
        tickSpacing != null && tickUpper != null && !Number.isNaN(tickUpper)
          ? tickUpper === nearestUsableTick(TickMath.MAX_TICK, tickSpacing)
          : undefined,
    }),
    [tickSpacing, tickLower, tickUpper],
  )
}
