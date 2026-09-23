import { describe, expect, it } from '@jest/globals'
import { decodeV4PositionInfoTicks } from './listPositionsService.v4PositionManager.js'

describe('decodeV4PositionInfoTicks', () => {
  it('should decode packed V4 PositionInfo ticks (full-range style)', () => {
    // tickLower = -887220, tickUpper = 887220 packed in PositionManager PositionInfo
    // Layout: (tickUpper << 32) | (tickLower << 8) | … — lower/upper are int24 two's complement
    const tickLower = -887220
    const tickUpper = 887220
    const lowerU24 = BigInt(tickLower) & 0xffffffn
    const upperU24 = BigInt(tickUpper) & 0xffffffn
    const info = (upperU24 << 32n) | (lowerU24 << 8n)

    expect(decodeV4PositionInfoTicks(info)).toEqual({ tickLower, tickUpper })
  })

  it('should decode positive ticks', () => {
    const tickLower = 60
    const tickUpper = 120
    const info = (BigInt(tickUpper) << 32n) | (BigInt(tickLower) << 8n)
    expect(decodeV4PositionInfoTicks(info)).toEqual({ tickLower, tickUpper })
  })
})
