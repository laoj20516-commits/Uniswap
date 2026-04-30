import { ArbitrumMappingProvider } from './ArbitrumMappingProvider.js'
import { getL2TokenAddressesFromL1 } from '../arbitrum/gateway.js'
import { getNetworkConfig } from '../arbitrum/instantiate_bridge.js'
import { TokenList } from '@laotl5342/token-lists'

jest.mock('../arbitrum/gateway.js', () => ({
  getL2TokenAddressesFromL1: jest.fn(),
}))
jest.mock('../arbitrum/instantiate_bridge.js', () => ({
  getNetworkConfig: jest.fn(),
}))

const ADDR_1 = '0x1111111111111111111111111111111111111111'
const ADDR_2 = '0x2222222222222222222222222222222222222222'
const ADDR_3 = '0x3333333333333333333333333333333333333333'

describe('ArbitrumMappingProvider', () => {
  const mockL1TokenList: TokenList = {
    name: 'Test Token List',
    timestamp: '2024-01-01T00:00:00.000Z',
    version: { major: 1, minor: 0, patch: 0 },
    tokens: [
      {
        address: ADDR_1,
        chainId: 1,
        decimals: 18,
        name: 'Token1',
        symbol: 'TK1',
      },
      {
        address: ADDR_2,
        chainId: 1,
        decimals: 18,
        name: 'Token2',
        symbol: 'TK2',
      },
      {
        address: ADDR_3,
        chainId: 1,
        decimals: 18,
        name: 'Token3',
        symbol: 'TK3',
      },
    ],
  }

  const mockNetworkConfig = {
    l1: {
      multiCaller: 'mockMultiCaller',
    },
    l2: {
      network: {
        tokenBridge: {
          l1GatewayRouter: '0xgatewayAddress',
        },
      },
    },
  }

  beforeEach(() => {
    jest.clearAllMocks()
    ;(getNetworkConfig as jest.Mock).mockResolvedValue(mockNetworkConfig)
  })

  it('should correctly map L1 tokens to L2 addresses in batches', async () => {
    const mockL2Addresses = ['0x1234L2', '0x5678L2', '0x9abcL2']
    ;(getL2TokenAddressesFromL1 as jest.Mock).mockResolvedValue(mockL2Addresses)

    const provider = new ArbitrumMappingProvider(mockL1TokenList)
    const result = await provider.provide()

    const k1 = ADDR_1.toLowerCase()
    const k2 = ADDR_2.toLowerCase()
    const k3 = ADDR_3.toLowerCase()
    expect(result).toEqual({
      [k1]: '0x1234L2',
      [k2]: '0x5678L2',
      [k3]: '0x9abcL2',
    })

    expect(getL2TokenAddressesFromL1).toHaveBeenCalledWith(
      [k1, k2, k3],
      'mockMultiCaller',
      '0xgatewayAddress'
    )
  })

  it('should handle undefined L2 addresses correctly', async () => {
    const mockL2Addresses = ['0x1234L2', undefined, '0x9abcL2']
    ;(getL2TokenAddressesFromL1 as jest.Mock).mockImplementation(() =>
      Promise.resolve(mockL2Addresses.filter((addr) => addr !== undefined))
    )

    const provider = new ArbitrumMappingProvider(mockL1TokenList)
    const result = await provider.provide()

    const k1 = ADDR_1.toLowerCase()
    const k2 = ADDR_2.toLowerCase()
    const k3 = ADDR_3.toLowerCase()
    expect(result).toEqual({
      [k1]: '0x1234L2',
      [k2]: '0x9abcL2',
    })
    expect(result[k3]).toBeUndefined()
  })

  it('should process tokens in batches of 100', async () => {
    const largeTokenList: TokenList = {
      ...mockL1TokenList,
      tokens: Array.from({ length: 150 }, (_, i) => ({
        address: `0x${i.toString(16).padStart(40, '0')}`,
        chainId: 1,
        decimals: 18,
        name: `Token${i}`,
        symbol: `TK${i}`,
      })),
    }

    ;(getL2TokenAddressesFromL1 as jest.Mock).mockImplementation((batch: string[]) =>
      Promise.resolve(batch.map((a) => `${a}L2`))
    )

    const provider = new ArbitrumMappingProvider(largeTokenList)
    await provider.provide()

    expect(getL2TokenAddressesFromL1).toHaveBeenCalledTimes(2)
    const firstCall = (getL2TokenAddressesFromL1 as jest.Mock).mock.calls[0][0]
    const secondCall = (getL2TokenAddressesFromL1 as jest.Mock).mock.calls[1][0]
    expect(firstCall.length).toBe(100)
    expect(secondCall.length).toBe(50)
  })
})
