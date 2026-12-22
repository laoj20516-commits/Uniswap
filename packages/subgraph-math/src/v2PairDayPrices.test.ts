import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_MIN_USABLE_SUBGRAPH_POOL_PRICE } from './pricingRowCommon.js'
import { resolveV2PairDayHumanPricesFromSubgraphRow } from './v2PairDayPrices.js'

describe('v2PairDayPrices', () => {
  it('uses subgraph prices when both > min', () => {
    const r = resolveV2PairDayHumanPricesFromSubgraphRow(
      { token0Price: '3', token1Price: '0.25' },
      { minSubgraphPrice: DEFAULT_MIN_USABLE_SUBGRAPH_POOL_PRICE },
    )
    assert.equal(r.token0Price, 3)
    assert.equal(r.token1Price, 0.25)
  })

  it('falls back to human reserves when prices unusable', () => {
    const r = resolveV2PairDayHumanPricesFromSubgraphRow(
      { token0Price: '0', token1Price: '0', reserve0: '2000', reserve1: '1000' },
      {},
    )
    assert.equal(r.token0Price, 2)
    assert.equal(r.token1Price, 0.5)
  })
})
