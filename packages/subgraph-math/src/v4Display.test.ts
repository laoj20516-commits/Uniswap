import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { Q96 } from './constants.js'
import {
  UNISWAP_V3_MAX_TICK,
  UNISWAP_V3_MIN_TICK,
  fastExponentiationFloat,
  v4PoolHumanPricesFromSqrtPriceX96,
  v4PoolHumanPricesFromTickIdx,
  v4TickEntityPricesFromTickIdx,
} from './v4Display.js'

describe('v4Display', () => {
  it('v4PoolHumanPricesFromSqrtPriceX96 tick0 sqrt => 1:1 for 18/18', () => {
    const { token0Price, token1Price } = v4PoolHumanPricesFromSqrtPriceX96(Q96, 18, 18, {
      maxFractionDigits: 8,
    })
    assert.equal(token0Price, '1')
    assert.equal(token1Price, '1')
  })

  it('v4PoolHumanPricesFromTickIdx(0) 18/18 => 1:1', () => {
    const { token0Price, token1Price } = v4PoolHumanPricesFromTickIdx(0, 18, 18, { maxFractionDigits: 8 })
    assert.equal(token0Price, '1')
    assert.equal(token1Price, '1')
  })

  it('v4PoolHumanPricesFromTickIdx aligns with sqrt path at tick 0', () => {
    const fromTick = v4PoolHumanPricesFromTickIdx(0, 6, 18, { maxFractionDigits: 12 })
    const fromSqrt = v4PoolHumanPricesFromSqrtPriceX96(Q96, 6, 18, { maxFractionDigits: 12 })
    assert.ok(Math.abs(Number(fromTick.token0Price) - Number(fromSqrt.token0Price)) < 1e-6)
    assert.ok(Math.abs(Number(fromTick.token1Price) - Number(fromSqrt.token1Price)) < 1e-6)
  })

  it('v4TickEntityPricesFromTickIdx(0) => 1 / 1', () => {
    const { price0, price1 } = v4TickEntityPricesFromTickIdx(0, { maxFractionDigits: 18 })
    assert.equal(price0, '1')
    assert.equal(price1, '1')
  })

  it('v4TickEntityPricesFromTickIdx matches float fastExponentiation for fixture ticks ±600', () => {
    for (const t of [-600, 600] as const) {
      const { price0, price1 } = v4TickEntityPricesFromTickIdx(t, { maxFractionDigits: 20 })
      const p0 = fastExponentiationFloat(1.0001, t)
      assert.ok(Math.abs(Number(price0) - p0) < 1e-12, `price0 tick ${t}`)
      assert.ok(Math.abs(Number(price1) - 1 / p0) < 1e-12, `price1 tick ${t}`)
    }
  })

  it('rejects tick out of Uniswap range', () => {
    assert.throws(() => v4TickEntityPricesFromTickIdx(UNISWAP_V3_MIN_TICK - 1), RangeError)
    assert.throws(() => v4TickEntityPricesFromTickIdx(UNISWAP_V3_MAX_TICK + 1), RangeError)
  })

  it('accepts string tickIdx from GraphQL', () => {
    const { price0, price1 } = v4TickEntityPricesFromTickIdx('-600', { maxFractionDigits: 12 })
    assert.equal(price0[0], '0')
    assert.ok(price1.length > 0)
  })
})
