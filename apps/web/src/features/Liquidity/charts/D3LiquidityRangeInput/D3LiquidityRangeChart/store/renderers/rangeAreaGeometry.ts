/** Order raw handle Ys so SVG rect height is never negative. */
export function orderedRangeY(
  maxTickY: number,
  minTickY: number,
): { rangeTopY: number; rangeBottomY: number } {
  return {
    rangeTopY: Math.min(maxTickY, minTickY),
    rangeBottomY: Math.max(maxTickY, minTickY),
  }
}

type LiquidityRangeAreaRect = {
  y: number
  height: number
  token: 0 | 1
}

/**
 * Visual range-area rects (one band, or two split at the current-tick dot).
 * Callers must pass Ys from {@link orderedRangeY}.
 */
export function liquidityRangeAreaRects({
  rangeTopY,
  rangeBottomY,
  dotY,
}: {
  rangeTopY: number
  rangeBottomY: number
  dotY: number
}): LiquidityRangeAreaRect[] {
  const fullHeight = rangeBottomY - rangeTopY
  if (rangeTopY >= dotY && rangeBottomY >= dotY) {
    return [{ y: rangeTopY, height: fullHeight, token: 1 }]
  }
  if (rangeBottomY <= dotY) {
    return [{ y: rangeTopY, height: fullHeight, token: 0 }]
  }
  return [
    { y: rangeTopY, height: dotY - rangeTopY, token: 0 },
    { y: dotY, height: rangeBottomY - dotY, token: 1 },
  ]
}
