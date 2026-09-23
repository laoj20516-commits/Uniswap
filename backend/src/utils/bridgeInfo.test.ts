import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import type { TokenInfo } from '@laotl5342/token-lists'
import {
  getNativeAddress,
  getWrappedNativeAddressByChainIdSync,
  NATIVE_ADDRESS_FOR_TRADING_API,
} from '../constants/chainAddresses.js'
import { Chain } from '../types/chain.js'
import {
  getBridgeInfo,
  getBridgedTokenAddress,
  getBridgedVariantsFromBridgeInfo,
  resolveAddressForBridgeInfoLookup,
} from './bridgeInfo.js'

const mockGetTokenFromChainifiedListByAddress = jest.fn<
  (chainId: number, address: string) => Promise<TokenInfo | null>
>()

jest.mock('../routes/tradingApi/services/chainifiedTokenList.js', () => ({
  getTokenFromChainifiedListByAddress: (chainId: number, address: string) =>
    mockGetTokenFromChainifiedListByAddress(chainId, address),
}))

const MAINNET = 1
const USDC_MAINNET = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const USDC_ARBITRUM = '0xaf88d065e77c8cc2239327c5edb3a432268e5831'
const WETH_MAINNET = getWrappedNativeAddressByChainIdSync(MAINNET)

describe('resolveAddressForBridgeInfoLookup', () => {
  it('should map Trading API native placeholder to wrapped native for lookup', () => {
    expect(resolveAddressForBridgeInfoLookup(NATIVE_ADDRESS_FOR_TRADING_API, MAINNET)).toBe(
      WETH_MAINNET,
    )
  })

  it('should map chain native address to wrapped native for lookup', () => {
    const native = getNativeAddress(Chain.Ethereum)
    expect(resolveAddressForBridgeInfoLookup(native, MAINNET)).toBe(WETH_MAINNET)
  })

  it('should return ERC-20 address unchanged', () => {
    expect(resolveAddressForBridgeInfoLookup(USDC_MAINNET, MAINNET)).toBe(USDC_MAINNET)
  })

  it('should return non-hex input unchanged', () => {
    expect(resolveAddressForBridgeInfoLookup('not-an-address', MAINNET)).toBe('not-an-address')
  })
})

describe('getBridgeInfo', () => {
  beforeEach(() => {
    mockGetTokenFromChainifiedListByAddress.mockReset()
  })

  it('should return null for invalid address', async () => {
    await expect(getBridgeInfo('', MAINNET)).resolves.toBeNull()
    await expect(getBridgeInfo('0xshort', MAINNET)).resolves.toBeNull()
    expect(mockGetTokenFromChainifiedListByAddress).not.toHaveBeenCalled()
  })

  it('should look up native via WETH and return bridgeInfo from chainified list', async () => {
    const bridgeInfo = {
      '42161': { tokenAddress: WETH_MAINNET },
    }
    mockGetTokenFromChainifiedListByAddress.mockResolvedValue({
      chainId: MAINNET,
      address: WETH_MAINNET,
      name: 'Wrapped Ether',
      symbol: 'WETH',
      decimals: 18,
      extensions: { bridgeInfo },
    } as TokenInfo)

    await expect(getBridgeInfo(NATIVE_ADDRESS_FOR_TRADING_API, MAINNET)).resolves.toEqual(
      bridgeInfo,
    )
    expect(mockGetTokenFromChainifiedListByAddress).toHaveBeenCalledWith(MAINNET, WETH_MAINNET)
  })

  it('should return null when token is missing from chainified list', async () => {
    mockGetTokenFromChainifiedListByAddress.mockResolvedValue(null)
    await expect(getBridgeInfo(USDC_MAINNET, MAINNET)).resolves.toBeNull()
  })
})

describe('getBridgedVariantsFromBridgeInfo', () => {
  beforeEach(() => {
    mockGetTokenFromChainifiedListByAddress.mockReset()
  })

  it('should return bridged chainId and address pairs', async () => {
    mockGetTokenFromChainifiedListByAddress.mockResolvedValue({
      chainId: MAINNET,
      address: USDC_MAINNET,
      name: 'USD Coin',
      symbol: 'USDC',
      decimals: 6,
      extensions: {
        bridgeInfo: {
          '42161': { tokenAddress: USDC_ARBITRUM },
        },
      },
    } as TokenInfo)

    await expect(getBridgedVariantsFromBridgeInfo(USDC_MAINNET, MAINNET)).resolves.toEqual([
      { chainId: 42161, address: USDC_ARBITRUM.toLowerCase() },
    ])
  })
})

describe('getBridgedTokenAddress', () => {
  beforeEach(() => {
    mockGetTokenFromChainifiedListByAddress.mockReset()
  })

  it('should return same address when source and target chain match', async () => {
    await expect(getBridgedTokenAddress(USDC_MAINNET, MAINNET, MAINNET)).resolves.toBe(
      USDC_MAINNET,
    )
    expect(mockGetTokenFromChainifiedListByAddress).not.toHaveBeenCalled()
  })

  it('should resolve L1 USDC to Arbitrum USDC via bridgeInfo', async () => {
    mockGetTokenFromChainifiedListByAddress.mockResolvedValue({
      chainId: MAINNET,
      address: USDC_MAINNET,
      name: 'USD Coin',
      symbol: 'USDC',
      decimals: 6,
      extensions: {
        bridgeInfo: {
          '42161': { tokenAddress: USDC_ARBITRUM },
        },
      },
    } as TokenInfo)

    await expect(getBridgedTokenAddress(USDC_MAINNET, MAINNET, 42161)).resolves.toBe(
      USDC_ARBITRUM,
    )
  })
})
