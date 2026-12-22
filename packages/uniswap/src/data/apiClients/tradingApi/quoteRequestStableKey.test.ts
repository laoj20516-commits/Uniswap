import {
  stableTradingApiParamsKey,
  tradingApiParamsKeyOrSkip,
} from 'uniswap/src/data/apiClients/tradingApi/quoteRequestStableKey'

describe('stableTradingApiParamsKey', () => {
  it('should produce the same key for the same logical params with different key order', () => {
    const a = {
      tokenIn: '0x1',
      tokenOut: '0x2',
      amount: '100',
      tokenInChainId: 1,
      tokenOutChainId: 1,
    }
    const b = {
      tokenOut: '0x2',
      tokenIn: '0x1',
      amount: '100',
      tokenInChainId: 1,
      tokenOutChainId: 1,
    }
    expect(stableTradingApiParamsKey(a)).toBe(stableTradingApiParamsKey(b))
  })

  it('should differ when a primitive field changes', () => {
    const a = {
      tokenIn: '0x1',
      tokenOut: '0x2',
      amount: '100',
      tokenInChainId: 1,
      tokenOutChainId: 1,
    }
    const b = { ...a, amount: '101' }
    expect(stableTradingApiParamsKey(a)).not.toBe(stableTradingApiParamsKey(b))
  })

  it('tradingApiParamsKeyOrSkip should return sentinel when params absent', () => {
    expect(tradingApiParamsKeyOrSkip(undefined)).toBe('SKIP_TRADING_API_REQUEST')
    expect(tradingApiParamsKeyOrSkip(null)).toBe('SKIP_TRADING_API_REQUEST')
  })
})
