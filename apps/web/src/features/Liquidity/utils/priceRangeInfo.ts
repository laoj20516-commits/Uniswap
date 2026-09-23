import { Currency, Token } from '@uniswap/sdk-core'
import {
  encodeSqrtRatioX96,
  nearestUsableTick,
  TickMath,
  Pool as V3Pool,
} from '@uniswap/v3-sdk'
import { Pool as V4Pool } from '@uniswap/v4-sdk'
import JSBI from 'jsbi'
import { tryParsePrice } from 'state/mint/v3/utils'
import { Pair } from '@uniswap/v2-sdk'

export function getTicksAtLimit({
  lowerTick,
  upperTick,
  tickSpacing,
  fullRange,
}: {
  lowerTick?: Maybe<number>
  upperTick?: Maybe<number>
  tickSpacing?: number
  fullRange: boolean
}): [boolean, boolean] {
  if (fullRange || !tickSpacing) {
    return [true, true]
  }

  const minTick = nearestUsableTick(TickMath.MIN_TICK, tickSpacing)
  const maxTick = nearestUsableTick(TickMath.MAX_TICK, tickSpacing)
  return [lowerTick === minTick, upperTick === maxTick]
}

export function tryParseV4Tick({
  baseToken,
  quoteToken,
  value,
  tickSpacing,
}: {
  baseToken?: Maybe<Token | Currency>
  quoteToken?: Maybe<Token | Currency>
  value?: string
  tickSpacing?: number
}): number | undefined {
  if (!baseToken || !quoteToken || !value || !tickSpacing) {
    return undefined
  }

  const price = tryParsePrice(baseToken, quoteToken, value)

  if (!price) {
    return undefined
  }

  let tick: number

  const sqrtRatioX96 = encodeSqrtRatioX96(price.numerator, price.denominator)

  if (JSBI.greaterThanOrEqual(sqrtRatioX96, TickMath.MAX_SQRT_RATIO)) {
    tick = TickMath.MAX_TICK
  } else if (JSBI.lessThanOrEqual(sqrtRatioX96, TickMath.MIN_SQRT_RATIO)) {
    tick = TickMath.MIN_TICK
  } else {
    tick = TickMath.getTickAtSqrtRatio(sqrtRatioX96)
  }

  return nearestUsableTick(tick, tickSpacing)
}

function isInvalidRange(lowerTick: Maybe<number>, upperTick: Maybe<number>): boolean {
  return Boolean(typeof lowerTick === 'number' && typeof upperTick === 'number' && lowerTick >= upperTick)
}

export function isOutOfRange({
  poolOrPair,
  lowerTick,
  upperTick,
}: {
  poolOrPair?: V3Pool | V4Pool | Pair
  lowerTick: Maybe<number>
  upperTick: Maybe<number>
}): boolean {
  const currentTick = poolOrPair && 'tickCurrent' in poolOrPair ? poolOrPair.tickCurrent : undefined
  if (
    isInvalidRange(lowerTick, upperTick) ||
    typeof currentTick !== 'number' ||
    typeof lowerTick !== 'number' ||
    typeof upperTick !== 'number'
  ) {
    return false
  }

  return currentTick < lowerTick || currentTick > upperTick
}
