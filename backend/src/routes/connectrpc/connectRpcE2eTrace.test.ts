import { describe, expect, it } from '@jest/globals'
import {
  summarizeGetPositionJson,
  summarizeListPositionsJson,
} from './connectRpcE2eTrace.js'

describe('connectRpcE2eTrace summaries', () => {
  it('should count ListPositions and read first V4 tokenId from wire JSON', () => {
    const summary = summarizeListPositionsJson({
      positions: [
        {
          protocolVersion: 4,
          v4Position: { poolPosition: { tokenId: '99', liquidity: '1000' } },
        },
      ],
    })
    expect(summary).toEqual({
      positionCount: 1,
      firstTokenId: '99',
      firstProtocolVersion: 4,
    })
  })

  it('should return positionCount 0 for empty ListPositions', () => {
    expect(summarizeListPositionsJson({ positions: [] })).toEqual({ positionCount: 0 })
  })

  it('should mark GetPosition empty when position payload is missing', () => {
    expect(summarizeGetPositionJson({})).toEqual({ hasPosition: false })
    expect(summarizeGetPositionJson({ position: {} })).toEqual({ hasPosition: false })
  })

  it('should extract V4 GetPosition pool fields from wire JSON', () => {
    const summary = summarizeGetPositionJson({
      position: {
        protocolVersion: 4,
        v4Position: {
          poolPosition: {
            tokenId: '7',
            feeTier: '500',
            tickSpacing: '10',
            liquidity: '123',
          },
        },
      },
    })
    expect(summary).toEqual({
      hasPosition: true,
      positionTokenId: '7',
      feeTier: '500',
      tickSpacing: '10',
      liquidity: '123',
      protocolVersion: 4,
    })
  })
})
