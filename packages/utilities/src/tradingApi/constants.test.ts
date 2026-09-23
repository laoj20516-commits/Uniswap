import {
  areOptimismUsdcFamilyAddresses,
  INTERFACE_CANONICAL_TOKENS,
  isOptimismUsdcFamily,
  isTradingApiNativeRequestToken,
  NATIVE_ADDRESS_FOR_TRADING_API,
} from 'utilities/src/tradingApi/constants.js'

describe('tradingApi constants', () => {
  it('should treat Optimism canonical and legacy USDC as one family', () => {
    const canonical = INTERFACE_CANONICAL_TOKENS.optimism.usdc
    const legacy = INTERFACE_CANONICAL_TOKENS.optimism.usdcBridgedLegacy
    expect(isOptimismUsdcFamily(canonical)).toBe(true)
    expect(isOptimismUsdcFamily(legacy)).toBe(true)
    expect(areOptimismUsdcFamilyAddresses(canonical, legacy)).toBe(true)
  })

  it('should not treat unrelated addresses as Optimism USDC family', () => {
    expect(isOptimismUsdcFamily('0x0000000000000000000000000000000000000001')).toBe(false)
  })

  it('should treat Trading API native sentinels and ETH symbol as native request tokens', () => {
    expect(isTradingApiNativeRequestToken(NATIVE_ADDRESS_FOR_TRADING_API)).toBe(true)
    expect(isTradingApiNativeRequestToken('ETH')).toBe(true)
    expect(isTradingApiNativeRequestToken('eth')).toBe(true)
    expect(isTradingApiNativeRequestToken('NATIVE')).toBe(true)
    expect(isTradingApiNativeRequestToken('0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee')).toBe(true)
    expect(isTradingApiNativeRequestToken('0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2')).toBe(false)
  })
})
