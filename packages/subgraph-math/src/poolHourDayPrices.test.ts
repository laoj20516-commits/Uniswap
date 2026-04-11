import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { Q96 } from './constants.js'
import {
  DEFAULT_MIN_USABLE_SUBGRAPH_POOL_PRICE,
  resolvePoolHourDayHumanPricesFromSubgraphRow,
} from './poolHourDayPrices.js'

describe('poolHourDayPrices', () => {
  it('uses subgraph columns when both > min threshold', () => {
    const r = resolvePoolHourDayHumanPricesFromSubgraphRow(
      { token0Price: '2', token1Price: '0.5' },
      18,
      18,
      { minSubgraphPrice: DEFAULT_MIN_USABLE_SUBGRAPH_POOL_PRICE },
    )
    assert.equal(r.token0Price, 2)
    assert.equal(r.token1Price, 0.5)
  })

  it('falls back to sqrt when prices are zero', () => {
    const r = resolvePoolHourDayHumanPricesFromSubgraphRow(
      { token0Price: '0', token1Price: '0', sqrtPrice: Q96.toString(), tick: '0' },
      18,
      18,
    )
    assert.equal(r.token0Price, 1)
    assert.equal(r.token1Price, 1)
  })

  it('falls back to tick when sqrt missing and prices unusable', () => {
    const r = resolvePoolHourDayHumanPricesFromSubgraphRow({ token0Price: '0', token1Price: '0', tick: '0' }, 18, 18)
    assert.equal(r.token0Price, 1)
    assert.equal(r.token1Price, 1)
  })
})
