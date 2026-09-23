/**
 * Standalone V3 swap simulation (same logic as {@link Pool} private swap).
 * Exported for @uniswap/v4-sdk and other consumers that import `v3Swap` from `@laotl5342/v3-sdk`.
 */
import JSBI from 'jsbi'
import { FeeAmount } from '../constants.js'
import { NEGATIVE_ONE, ONE, ZERO } from '../internalConstants.js'
import { TickDataProvider } from '../entities/tickDataProvider.js'
import { LiquidityMath } from './liquidityMath.js'
import { SwapMath } from './swapMath.js'
import { TickMath } from './tickMath.js'
import { InsufficientReservesError } from '../errors.js'
import { invariant } from './invariant.js'

interface StepComputations {
  sqrtPriceStartX96: JSBI
  tickNext: number
  initialized: boolean
  sqrtPriceNextX96: JSBI
  amountIn: JSBI
  amountOut: JSBI
  feeAmount: JSBI
}

export async function v3Swap(
  fee: JSBI,
  sqrtRatioX96: JSBI,
  tickCurrent: number,
  liquidity: JSBI,
  tickSpacing: number,
  tickDataProvider: TickDataProvider,
  zeroForOne: boolean,
  amountSpecified: JSBI,
  sqrtPriceLimitX96?: JSBI
): Promise<{ amountCalculated: JSBI; sqrtRatioX96: JSBI; liquidity: JSBI; tickCurrent: number }> {
  const feePips = Number(fee) as FeeAmount

  if (!sqrtPriceLimitX96) {
    sqrtPriceLimitX96 = zeroForOne
      ? JSBI.add(TickMath.MIN_SQRT_RATIO, ONE)
      : JSBI.subtract(TickMath.MAX_SQRT_RATIO, ONE)
  }

  if (zeroForOne) {
    invariant(JSBI.greaterThan(sqrtPriceLimitX96, TickMath.MIN_SQRT_RATIO), 'RATIO_MIN')
    invariant(JSBI.lessThan(sqrtPriceLimitX96, sqrtRatioX96), 'RATIO_CURRENT')
  } else {
    invariant(JSBI.lessThan(sqrtPriceLimitX96, TickMath.MAX_SQRT_RATIO), 'RATIO_MAX')
    invariant(JSBI.greaterThan(sqrtPriceLimitX96, sqrtRatioX96), 'RATIO_CURRENT')
  }

  const exactInput = JSBI.greaterThanOrEqual(amountSpecified, ZERO)

  const state = {
    amountSpecifiedRemaining: amountSpecified,
    amountCalculated: ZERO,
    sqrtPriceX96: sqrtRatioX96,
    tick: tickCurrent,
    liquidity,
  }

  while (JSBI.notEqual(state.amountSpecifiedRemaining, ZERO) && state.sqrtPriceX96 != sqrtPriceLimitX96) {
    const step: Partial<StepComputations> = {}
    step.sqrtPriceStartX96 = state.sqrtPriceX96

    ;[step.tickNext, step.initialized] = await tickDataProvider.nextInitializedTickWithinOneWord(
      state.tick,
      zeroForOne,
      tickSpacing
    )

    if (step.tickNext < TickMath.MIN_TICK) {
      step.tickNext = TickMath.MIN_TICK
    } else if (step.tickNext > TickMath.MAX_TICK) {
      step.tickNext = TickMath.MAX_TICK
    }

    step.sqrtPriceNextX96 = TickMath.getSqrtRatioAtTick(step.tickNext)
    ;[state.sqrtPriceX96, step.amountIn, step.amountOut, step.feeAmount] = SwapMath.computeSwapStep(
      state.sqrtPriceX96,
      (zeroForOne
        ? JSBI.lessThan(step.sqrtPriceNextX96!, sqrtPriceLimitX96)
        : JSBI.greaterThan(step.sqrtPriceNextX96!, sqrtPriceLimitX96))
        ? sqrtPriceLimitX96
        : step.sqrtPriceNextX96!,
      state.liquidity,
      state.amountSpecifiedRemaining,
      feePips
    )

    if (exactInput) {
      state.amountSpecifiedRemaining = JSBI.subtract(
        state.amountSpecifiedRemaining,
        JSBI.add(step.amountIn!, step.feeAmount!)
      )
      state.amountCalculated = JSBI.subtract(state.amountCalculated, step.amountOut!)
    } else {
      state.amountSpecifiedRemaining = JSBI.add(state.amountSpecifiedRemaining, step.amountOut!)
      state.amountCalculated = JSBI.add(state.amountCalculated, JSBI.add(step.amountIn!, step.feeAmount!))
    }

    if (JSBI.equal(state.sqrtPriceX96, step.sqrtPriceNextX96!)) {
      if (step.initialized) {
        let liquidityNet = JSBI.BigInt((await tickDataProvider.getTick(step.tickNext!)).liquidityNet)
        if (zeroForOne) liquidityNet = JSBI.multiply(liquidityNet, NEGATIVE_ONE)
        state.liquidity = LiquidityMath.addDelta(state.liquidity, liquidityNet)
      }
      state.tick = zeroForOne ? step.tickNext! - 1 : step.tickNext!
    } else if (JSBI.notEqual(state.sqrtPriceX96, step.sqrtPriceStartX96!)) {
      state.tick = TickMath.getTickAtSqrtRatio(state.sqrtPriceX96)
    }
  }

  // Exact-output swaps must fully satisfy `amountSpecified` (negative of desired out) or the pool cannot quote it.
  if (!exactInput && JSBI.notEqual(state.amountSpecifiedRemaining, ZERO)) {
    throw new InsufficientReservesError()
  }

  return {
    amountCalculated: state.amountCalculated,
    sqrtRatioX96: state.sqrtPriceX96,
    liquidity: state.liquidity,
    tickCurrent: state.tick,
  }
}
