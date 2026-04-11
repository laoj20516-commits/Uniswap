import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { v2PairPricesFromHumanDecimalReserves, v2PairPricesFromRawReserves } from './v2Reserves.js'

const WAD = 10n ** 18n

describe('v2Reserves', () => {
  it('equal reserves 18/18 => 1 / 1', () => {
    const { token0Price, token1Price } = v2PairPricesFromRawReserves(WAD, WAD, 18, 18, {
      maxFractionDigits: 8,
    })
    assert.equal(token0Price, '1')
    assert.equal(token1Price, '1')
  })

  it('2:1 reserves => token0Price 2, token1Price 0.5', () => {
    const { token0Price, token1Price } = v2PairPricesFromRawReserves(2n * WAD, WAD, 18, 18, {
      maxFractionDigits: 8,
    })
    assert.equal(token0Price, '2')
    assert.equal(token1Price, '0.5')
  })

  it('zero reserve => 0', () => {
    assert.deepEqual(v2PairPricesFromRawReserves(0n, WAD, 18, 18), {
      token0Price: '0',
      token1Price: '0',
    })
  })

  it('human decimal reserves 2000 / 1000 => 2 / 0.5', () => {
    const { token0Price, token1Price } = v2PairPricesFromHumanDecimalReserves('2000', '1000', {
      maxFractionDigits: 8,
    })
    assert.equal(token0Price, '2')
    assert.equal(token1Price, '0.5')
  })
})
