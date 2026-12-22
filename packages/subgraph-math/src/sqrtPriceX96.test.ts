import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { Q96, Q192 } from './constants.js'
import { sqrtPriceX96ToTokenPrices, formatBigRatio, tryParseSqrtPriceX96 } from './sqrtPriceX96.js'
import { isValidSqrtPriceX96 } from './validation.js'

describe('subgraph-math', () => {
  it('Q96^2 equals Q192', () => {
    assert.equal(Q96 * Q96, Q192)
  })

  it('tick 0 price is 1:1 for equal decimals', () => {
    const { token1PerToken0, token0PerToken1 } = sqrtPriceX96ToTokenPrices(Q96, 18, 18, {
      maxFractionDigits: 8,
    })
    assert.equal(token1PerToken0, '1')
    assert.equal(token0PerToken1, '1')
  })

  it('tryParseSqrtPriceX96 / isValidSqrtPriceX96', () => {
    assert.equal(tryParseSqrtPriceX96(undefined), null)
    assert.equal(tryParseSqrtPriceX96('0'), null)
    assert.ok(tryParseSqrtPriceX96(Q96.toString())! > 0n)
    assert.equal(isValidSqrtPriceX96(''), false)
    assert.equal(isValidSqrtPriceX96(Q96.toString()), true)
  })

  it('formatBigRatio handles one half', () => {
    assert.equal(formatBigRatio(1n, 2n, 4), '0.5')
    assert.equal(formatBigRatio(3n, 2n, 2), '1.5')
  })
})
