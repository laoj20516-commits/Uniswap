import { swapPathShowsNativeEthInputBalance } from 'pages/Swap/swapPathShowsNativeEthInputBalance'

describe('swapPathShowsNativeEthInputBalance', () => {
  it('should require ETH balance text when inputCurrency is omitted (default ETH)', () => {
    expect(swapPathShowsNativeEthInputBalance('/swap')).toBe(true)
    expect(swapPathShowsNativeEthInputBalance('/swap?outputCurrency=0xabc')).toBe(true)
  })

  it('should require ETH balance text for native ETH input', () => {
    expect(swapPathShowsNativeEthInputBalance('/swap?inputCurrency=ETH')).toBe(true)
    expect(swapPathShowsNativeEthInputBalance('/swap?inputCurrency=native')).toBe(true)
  })

  it('should not require ETH balance text for ERC-20 input currencies', () => {
    expect(
      swapPathShowsNativeEthInputBalance(
        '/swap?inputCurrency=0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48&outputCurrency=0x6B175474E89094C44Da98b954EedeAC495271d0F',
      ),
    ).toBe(false)
  })
})
