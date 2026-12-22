import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { Currency, Price, Token } from '@uniswap/sdk-core'
import { nearestUsableTick, TickMath } from '@uniswap/v3-sdk'
import { ChartEntry } from '~/features/Liquidity/charts/LiquidityRangeInput/types'
import { getTickToPrice, getV4TickToPrice } from '~/features/Liquidity/utils/getTickToPrice'

function clampToTickRange(tick: number): number {
  return Math.max(TickMath.MIN_TICK, Math.min(TickMath.MAX_TICK, tick))
}

/**
 * Snaps a tick to the closest spacing boundary, clamped to the valid tick range.
 */
export function snapTickToSpacing(tick: number, tickSpacing: number): number {
  // nearestUsableTick requires integers
  return nearestUsableTick(Math.round(clampToTickRange(tick)), tickSpacing)
}

/**
 * True when the proposed min/max would collapse or invert the selected range.
 * Bounds must stay at least one tick apart (`nextMinTick < nextMaxTick`); missing
 * bounds are treated as unconstrained.
 */
export function wouldCollapseOrInvertRange({
  nextMinTick,
  nextMaxTick,
}: {
  nextMinTick?: number
  nextMaxTick?: number
}): boolean {
  if (nextMinTick === undefined || nextMaxTick === undefined) {
    return false
  }
  return nextMinTick >= nextMaxTick
}

/**
 * Rounds a tick down to the lower edge of its containing spacing bucket,
 * clamped to the valid tick range.
 */
export function floorTickToSpacing(tick: number, tickSpacing: number): number {
  return Math.floor(clampToTickRange(tick) / tickSpacing) * tickSpacing
}

/**
 * Navigates to the next or previous tick in liquidity data
 */
export function navigateTick({
  currentTick,
  direction,
  tickSpacing,
  liquidityData,
  baseCurrency,
  quoteCurrency,
  protocolVersion,
}: {
  currentTick: number
  direction: 'increment' | 'decrement'
  tickSpacing: number
  liquidityData?: ChartEntry[]
  baseCurrency: Maybe<Currency>
  quoteCurrency: Maybe<Currency>
  protocolVersion: ProtocolVersion
}): ChartEntry | undefined {
  // No direction adjustment needed - tick inversion is handled at the chart boundary
  const newTick = currentTick + (direction === 'increment' ? tickSpacing : -tickSpacing)
  const liquidityActive = liquidityData?.find((d) => d.tick === newTick)?.liquidityActive ?? 0

  const absoluteMaxTick = nearestUsableTick(TickMath.MAX_TICK, tickSpacing)
  const absoluteMinTick = nearestUsableTick(TickMath.MIN_TICK, tickSpacing)

  // If the new tick is outside the absolute min/max ticks return undefined to indicate we can't navigate further
  if (newTick > absoluteMaxTick || newTick < absoluteMinTick) {
    return undefined
  }

  let price0: Price<Currency, Currency> | undefined
  if (protocolVersion === ProtocolVersion.V4) {
    price0 = getV4TickToPrice({ baseCurrency, quoteCurrency, tick: newTick })
  } else {
    price0 = getTickToPrice({ baseToken: baseCurrency as Token, quoteToken: quoteCurrency as Token, tick: newTick })
  }

  return {
    liquidityActive,
    tick: newTick,
    price0: Number(price0?.toFixed(8) ?? 0),
  }
}
