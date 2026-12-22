/**
 * Shared price-history shaping for explore stats (unit-tested independently of I/O).
 */
import type { PriceHistory } from './exploreStatsService.types.js'

/**
 * Convert price history data points to PriceHistory format expected by frontend.
 *
 * Frontend expects: { start: number, step: number, values: number[] }
 * where timestamp = start + index * step
 */
export function convertToPriceHistory(
  dataPoints: Array<{ timestamp: number; value: number }>
): PriceHistory | null {
  if (!dataPoints || dataPoints.length < 2) {
    return null
  }

  const sorted = [...dataPoints].sort((a, b) => a.timestamp - b.timestamp)
  const values = sorted.map((point) => point.value)
  const start = sorted[0].timestamp

  let step = 0
  if (sorted.length >= 2) {
    const steps: number[] = []
    for (let i = 1; i < sorted.length; i++) {
      const diff = sorted[i].timestamp - sorted[i - 1].timestamp
      if (diff > 0) {
        steps.push(diff)
      }
    }
    if (steps.length > 0) {
      steps.sort((a, b) => a - b)
      step = steps[Math.floor(steps.length / 2)]
    }
  }

  if (step <= 0 && sorted.length >= 2) {
    const totalDuration = sorted[sorted.length - 1].timestamp - sorted[0].timestamp
    step = Math.max(1, Math.floor(totalDuration / (sorted.length - 1)))
  }

  if (step < 1) {
    step = 1
  }

  return {
    start,
    step,
    values,
  }
}
