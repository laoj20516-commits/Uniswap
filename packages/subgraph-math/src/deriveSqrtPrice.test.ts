import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { Q96 } from './constants.js'
import {
  deriveSqrtPriceX96FromToken0Price,
  deriveSqrtPriceX96FromToken1Price,
  deriveSqrtRatioX96FromPoolFields,
  DERIVE_SQRT_PRICE_SCALE,
} from './deriveSqrtPrice.js'

describe('deriveSqrtPrice', () => {
  it('token0 price 1 => sqrt = Q96', () => {
    assert.equal(deriveSqrtPriceX96FromToken0Price('1'), Q96.toString())
  })

  it('token1 price 1 => sqrt = Q96', () => {
    assert.equal(deriveSqrtPriceX96FromToken1Price('1'), Q96.toString())
  })

  it('token0 price 4 => 2 * Q96', () => {
    assert.equal(deriveSqrtPriceX96FromToken0Price('4'), (2n * Q96).toString())
  })

  it('matches floor(sqrt(p)*scale)*Q96/scale for token0', () => {
    const p = 3261.67
    const sqrtP = Math.sqrt(p)
    const scaled = Math.floor(sqrtP * 1e12)
    const expected = ((BigInt(scaled) * Q96) / DERIVE_SQRT_PRICE_SCALE).toString()
    assert.equal(deriveSqrtPriceX96FromToken0Price(String(p)), expected)
  })

  it('deriveSqrtRatioX96FromPoolFields prefers sqrtPrice', () => {
    const s = Q96.toString()
    assert.equal(
      deriveSqrtRatioX96FromPoolFields({ sqrtPrice: s, token0Price: '999' }),
      s,
    )
  })

  it('deriveSqrtRatioX96FromPoolFields falls back to token0Price', () => {
    const out = deriveSqrtRatioX96FromPoolFields({ token0Price: '1' })
    assert.equal(out, Q96.toString())
  })

  it('invalid inputs return 0', () => {
    assert.equal(deriveSqrtPriceX96FromToken0Price(''), '0')
    assert.equal(deriveSqrtPriceX96FromToken0Price('abc'), '0')
    assert.equal(deriveSqrtRatioX96FromPoolFields({}), '0')
  })
})
