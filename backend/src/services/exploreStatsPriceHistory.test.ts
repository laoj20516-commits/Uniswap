import { describe, it, expect } from '@jest/globals'
import { convertToPriceHistory } from './exploreStatsPriceHistory.js'

describe('convertToPriceHistory', () => {
  it('should return null when fewer than two points', () => {
    expect(convertToPriceHistory([])).toBeNull()
    expect(convertToPriceHistory([{ timestamp: 1, value: 1 }])).toBeNull()
  })

  it('should sort by timestamp and preserve values order after sort', () => {
    const r = convertToPriceHistory([
      { timestamp: 200, value: 3 },
      { timestamp: 100, value: 1 },
      { timestamp: 150, value: 2 },
    ])
    expect(r).not.toBeNull()
    expect(r!.start).toBe(100)
    expect(r!.values).toEqual([1, 2, 3])
  })

  it('should use median positive step when intervals vary', () => {
    const r = convertToPriceHistory([
      { timestamp: 0, value: 1 },
      { timestamp: 5, value: 2 },
      { timestamp: 35, value: 3 },
    ])
    expect(r).not.toBeNull()
    expect(r!.start).toBe(0)
    // diffs 5 and 30 → median index 1 → step 30
    expect(r!.step).toBe(30)
  })

  it('should derive step from span when consecutive timestamps are equal', () => {
    const r = convertToPriceHistory([
      { timestamp: 100, value: 1 },
      { timestamp: 100, value: 2 },
      { timestamp: 200, value: 3 },
    ])
    expect(r).not.toBeNull()
    expect(r!.start).toBe(100)
    expect(r!.values).toEqual([1, 2, 3])
    // only one positive diff (100); median step 100
    expect(r!.step).toBe(100)
  })

  it('should fall back to averaged span when all diffs are zero', () => {
    const r = convertToPriceHistory([
      { timestamp: 50, value: 1 },
      { timestamp: 50, value: 2 },
      { timestamp: 50, value: 3 },
    ])
    expect(r).not.toBeNull()
    expect(r!.step).toBe(1)
  })
})
