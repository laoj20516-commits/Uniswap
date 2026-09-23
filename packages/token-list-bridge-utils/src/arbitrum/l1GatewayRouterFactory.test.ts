import { decodeCalculateL2TokenAddress } from './l1GatewayRouterFactory.js'

describe('l1GatewayRouterFactory', () => {
  it('decodeCalculateL2TokenAddress returns first address from decodeFunctionResult', () => {
    const iface = {
      decodeFunctionResult: () => ['0xabc0000000000000000000000000000000000001'],
    }
    expect(
      decodeCalculateL2TokenAddress(
        iface as Parameters<typeof decodeCalculateL2TokenAddress>[0],
        '0x',
      ),
    ).toBe('0xabc0000000000000000000000000000000000001')
  })

  it('decodeCalculateL2TokenAddress throws when decode is not a string', () => {
    const iface = {
      decodeFunctionResult: () => [42],
    }
    expect(() =>
      decodeCalculateL2TokenAddress(
        iface as Parameters<typeof decodeCalculateL2TokenAddress>[0],
        '0x',
      ),
    ).toThrow('address string')
  })
})
