/**
 * getLocalHistoricalPrice wrapped/native alias lookup.
 */
import { afterEach, describe, expect, it } from '@jest/globals'
import fs from 'node:fs'
import path from 'node:path'
import { Chain } from '../../types/chain.js'
import { getBackendWebDir } from '../../utils/runtimePaths.js'
import { clearCaches, getLocalHistoricalPrice } from './localDataService.js'

const HISTORICAL_PRICE_PATH = path.join(getBackendWebDir(), 'historicalPrice.json')

describe('getLocalHistoricalPrice address aliases', () => {
  afterEach(() => {
    clearCaches()
  })

  it('should resolve WETH chart lookup from wrapped key when only wrapped series exists', () => {
    if (!fs.existsSync(HISTORICAL_PRICE_PATH)) {
      return
    }
    const weth = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
    const fromWrapped = getLocalHistoricalPrice(Chain.Ethereum, weth)
    if (!fromWrapped?.length) {
      return
    }
    const fromNativePlaceholder = getLocalHistoricalPrice(
      Chain.Ethereum,
      '0x0000000000000000000000000000000000000000',
    )
    expect(fromNativePlaceholder?.length).toBeGreaterThan(0)
    expect(fromNativePlaceholder!.length).toBe(fromWrapped.length)
  })
})
