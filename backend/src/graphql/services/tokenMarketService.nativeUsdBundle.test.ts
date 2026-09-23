/**
 * Native USD bundle fallback for getTokenMarketData / TokenSpotPrice.market(currency: USD).
 *
 * 运行：yarn test --testPathPattern=tokenMarketService\\.nativeUsdBundle
 */

import { describe, expect, it } from '@jest/globals'
import { Chain, Currency } from '../../types/graphql.js'

describe('tryNativeUsdPriceFromBundle', () => {
  it('should return a positive USD price for mainnet native sentinel', async () => {
    const { tryNativeUsdPriceFromBundle } = await import('./tokenMarketService.js')

    const price = await tryNativeUsdPriceFromBundle(
      Chain.Ethereum,
      '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
      Currency.Usd,
    )

    expect(price).not.toBeNull()
    expect(price!).toBeGreaterThan(0)
  })

  it('should return null for ERC20 (non-native) addresses', async () => {
    const { tryNativeUsdPriceFromBundle } = await import('./tokenMarketService.js')

    const price = await tryNativeUsdPriceFromBundle(
      Chain.Ethereum,
      '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      Currency.Usd,
    )

    expect(price).toBeNull()
  })

  it('should return null for non-USD currency', async () => {
    const { tryNativeUsdPriceFromBundle } = await import('./tokenMarketService.js')

    const price = await tryNativeUsdPriceFromBundle(
      Chain.Ethereum,
      '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
      Currency.Eth,
    )

    expect(price).toBeNull()
  })
})
