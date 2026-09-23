import { describe, expect, it } from '@jest/globals'
import { GraphQLTypename, HistoryDuration as HistoryDurationEnum } from '../../types/graphql.js'
import { durationToDays, type V3PoolParent } from './V3PoolResolver.js'

// Exercise local price-history mapping via the same row shape the resolver uses.
function mapLocalRows(
  poolIdLower: string,
  rows: Array<{ timestamp: number; token0Price: number; token1Price: number }>,
) {
  return rows.map((item) => ({
    id: `poolPrice:${poolIdLower}:${item.timestamp}`,
    timestamp: item.timestamp,
    token0Price: item.token0Price,
    token1Price: item.token1Price,
    poolId: poolIdLower,
    __typename: GraphQLTypename.TimestampedPoolPrice,
  }))
}

describe('V3PoolResolver priceHistory helpers', () => {
  it('should map local price rows to TimestampedPoolPrice', () => {
    const poolId = '0x4585fe77225b41b697c938b018e2ac67ac5a20c0'
    const mapped = mapLocalRows(poolId, [
      { timestamp: 1_700_000_000, token0Price: 1, token1Price: 2500 },
      { timestamp: 1_700_086_400, token0Price: 1.01, token1Price: 2480 },
    ])
    expect(mapped).toHaveLength(2)
    expect(mapped[0]?.token1Price).toBe(2500)
    expect(mapped[1]?.__typename).toBe(GraphQLTypename.TimestampedPoolPrice)
  })

  it('should compute day windows for chart durations', () => {
    expect(durationToDays(HistoryDurationEnum.Day)).toBe(1)
    expect(durationToDays(HistoryDurationEnum.Week)).toBe(7)
    expect(durationToDays(HistoryDurationEnum.Month)).toBe(30)
  })

  it('should accept parent priceHistory on V3PoolParent shape', () => {
    const parent: V3PoolParent = {
      pool: {
        priceHistory: [{ timestamp: 100, token0Price: 1, token1Price: 2 }],
      },
    }
    expect(parent.pool?.priceHistory).toHaveLength(1)
  })
})
