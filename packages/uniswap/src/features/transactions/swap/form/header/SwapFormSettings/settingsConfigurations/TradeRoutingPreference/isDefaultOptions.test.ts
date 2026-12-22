import { ProtocolItems } from 'uniswap/src/data/tradingApi/__generated__'
import { DEFAULT_PROTOCOL_OPTIONS } from 'uniswap/src/features/transactions/swap/utils/protocols'
import { isDefaultTradeRouteOptions } from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/TradeRoutingPreference/isDefaultOptions'

describe('isDefaultTradeRouteOptions', () => {
  it('should treat undefined selectedProtocols as defaults when v4 hooks FF is off', () => {
    expect(isDefaultTradeRouteOptions(undefined, false, false)).toBe(true)
  })

  it('should treat null selectedProtocols as defaults when v4 hooks FF is off', () => {
    expect(isDefaultTradeRouteOptions(null, true, false)).toBe(true)
  })

  it('should return true for DEFAULT_PROTOCOL_OPTIONS when v4 hooks FF is off', () => {
    expect(isDefaultTradeRouteOptions(DEFAULT_PROTOCOL_OPTIONS, false, false)).toBe(true)
  })

  it('should require isV4HookPoolsEnabled when v4 hooks FF is on', () => {
    expect(isDefaultTradeRouteOptions(DEFAULT_PROTOCOL_OPTIONS, false, true)).toBe(false)
    expect(isDefaultTradeRouteOptions(DEFAULT_PROTOCOL_OPTIONS, true, true)).toBe(true)
  })

  it('should return false when protocols omit a default option', () => {
    const withoutV2 = DEFAULT_PROTOCOL_OPTIONS.filter((p) => p !== ProtocolItems.V2)
    expect(isDefaultTradeRouteOptions(withoutV2, true, false)).toBe(false)
  })
})
