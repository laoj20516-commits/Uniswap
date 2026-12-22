import { describe, expect, it } from '@jest/globals'
import { mirrorNativeTokenTimeSeriesToWrappedInPlace } from './mirrorHistoricalTokenSeriesNativeToWrapped.js'

describe('mirrorNativeTokenTimeSeriesToWrappedInPlace', () => {
  it('should copy Ethereum native (0xeeee) series to WETH key', () => {
    const nativeKey = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
    const weth = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
    const series = [{ timestamp: 1, value: 100, currency: 'USD' }]
    const data: Record<string, Record<string, { timestamp: number; value: number; currency: string }[]>> = {
      '1': {
        [nativeKey]: series,
      },
    }

    const r = mirrorNativeTokenTimeSeriesToWrappedInPlace(data as Record<string, Record<string, unknown[]>>)
    expect(r.keysWritten).toBe(1)
    expect(data['1'][weth]).toEqual(series)
    expect(data['1'][weth]).not.toBe(series)
  })

  it('should not duplicate when wrapped key already equals source', () => {
    const data = {
      '101': {
        So11111111111111111111111111111111111111112: [{ timestamp: 1, value: 1, currency: 'USD' }],
      },
    }
    const r = mirrorNativeTokenTimeSeriesToWrappedInPlace(data as Record<string, Record<string, unknown[]>>)
    expect(r.keysWritten).toBe(0)
  })
})
