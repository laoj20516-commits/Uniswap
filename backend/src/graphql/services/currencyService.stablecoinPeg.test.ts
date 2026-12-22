/**
 * Stablecoin $1 peg fallback for USD spot quotes / convert derivedETH paths.
 *
 * Run: yarn test --runTestsByPath src/graphql/services/currencyService.stablecoinPeg.test.ts
 */

import { describe, expect, it, jest } from '@jest/globals'
import { STABLECOIN_ADDRESSES } from '../../constants/chainAddresses.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import { getPriceInUsdFromChainAndAddress } from './currencyService.js'

jest.mock('./localDataService.js', () => ({
  getLocalTokenForLookup: jest.fn(() => null),
}))

describe('getPriceInUsdFromChainAndAddress stablecoin peg', () => {
  it('should return $1 for known mainnet USDC when local token is missing', async () => {
    const usdc = STABLECOIN_ADDRESSES[ChainEnum.Ethereum]?.USDC
    expect(usdc).toBeDefined()
    const price = await getPriceInUsdFromChainAndAddress(ChainEnum.Ethereum, usdc!)
    expect(price).toBe(1)
  })
})
