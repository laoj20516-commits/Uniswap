import { tokenOptionToPortfolioBalance } from 'uniswap/src/components/lists/items/tokens/tokenOptionPortfolioBalance'
import {
  OnchainItemListOptionType,
  type TokenOption,
} from 'uniswap/src/components/lists/items/types'
import { ethCurrencyInfo } from 'uniswap/src/test/fixtures'

describe('tokenOptionToPortfolioBalance', () => {
  it('should return undefined when cacheId is missing', () => {
    const option: TokenOption = {
      type: OnchainItemListOptionType.Token,
      currencyInfo: ethCurrencyInfo(),
      quantity: 1,
      balanceUSD: 10,
      id: 'tb1',
    }
    expect(tokenOptionToPortfolioBalance(option)).toBeUndefined()
  })

  it('should return undefined when id is missing', () => {
    const option: TokenOption = {
      type: OnchainItemListOptionType.Token,
      currencyInfo: ethCurrencyInfo(),
      quantity: 1,
      balanceUSD: 10,
      cacheId: 'TokenBalance:tb1',
    }
    expect(tokenOptionToPortfolioBalance(option)).toBeUndefined()
  })

  it('should return PortfolioBalance when id and cacheId are set', () => {
    const currencyInfo = ethCurrencyInfo()
    const option: TokenOption = {
      type: OnchainItemListOptionType.Token,
      currencyInfo,
      quantity: 2,
      balanceUSD: 99,
      id: 'tb1',
      cacheId: 'TokenBalance:tb1',
      isHidden: false,
      relativeChange24: 0.1,
    }
    expect(tokenOptionToPortfolioBalance(option)).toEqual({
      id: 'tb1',
      cacheId: 'TokenBalance:tb1',
      quantity: 2,
      balanceUSD: 99,
      currencyInfo,
      relativeChange24: 0.1,
      isHidden: false,
    })
  })

  it('should coerce null quantity to 0', () => {
    const currencyInfo = ethCurrencyInfo()
    const option: TokenOption = {
      type: OnchainItemListOptionType.Token,
      currencyInfo,
      quantity: null,
      balanceUSD: 1,
      id: 'tb1',
      cacheId: 'TokenBalance:tb1',
    }
    expect(tokenOptionToPortfolioBalance(option)?.quantity).toBe(0)
  })
})
