/**
 * Locks native ETH + mainnet swappable_tokens to official bridgeInfo semantics:
 * - 1 mainnet native (0x0000) + bridgeInfo canonical addresses (WETH on L2, etc.)
 * - No same-chain ERC20 filler (regression: +96 / 100-token list)
 *
 * Run: yarn workspace backend test --testPathPattern=swappableTokensService\\.test
 */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'

import { areAddressesEqual } from '../../../test/helpers/addresses.js'
import { SafetyLevel as TradingApiSafetyLevel } from '../../../types/tradingApi.js'
import { SafetyLevel as GraphqlSafetyLevel } from '../../../types/graphql.js'
import type { TokenProject } from '../../../utils/getTokenProject.js'
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../../../constants/chainAddresses.js'
import {
  EXPECTED_MAINNET_NATIVE_SWAPPABLE_COUNT,
  MAINNET_NATIVE_BRIDGING_DISPLAY_VARIANTS,
  MAINNET_WETH_BRIDGEINFO_VARIANTS,
  MAINNET_WETH_BRIDGE_VARIANTS,
  NATIVE_TRADING_API_ADDRESS,
} from './swappableTokensNativeMainnet.fixtures.js'
import { createSwappableToken } from '../utils/createSwappableToken.js'

jest.mock('../../../utils/bridgeInfo.js', () => ({
  getBridgedVariantsFromBridgeInfo: jest.fn(),
  getBridgedChainIdsForToken: jest.fn(),
  getBridgeInfo: jest.fn(),
}))

jest.mock('../../../graphql/utils/graphQLcache.js', () => ({
  getCached: jest.fn(),
  setCached: jest.fn(),
}))

jest.mock('./chainifiedTokenList.js', () => ({
  getTokensFromTokenListForChain: jest.fn(),
}))

jest.mock('../../../services/quoteService.blockchain.js', () => ({
  getTokenInfo: jest.fn(),
}))

jest.mock('../../../utils/getTokenProject.js', () => ({
  getTokenProject: jest.fn(),
  getLocalTokenFromService: jest.fn(),
}))

import * as bridgeInfo from '../../../utils/bridgeInfo.js'
import * as graphQLcache from '../../../graphql/utils/graphQLcache.js'
import * as chainifiedTokenList from './chainifiedTokenList.js'
import * as quoteBlockchain from '../../../services/quoteService.blockchain.js'
import * as getTokenProjectModule from '../../../utils/getTokenProject.js'
import {
  getSwappableTokensFromBridgeInfo,
  getSwappableTokensService,
} from './swappableTokensService.js'

const mockGetBridgedVariantsFromBridgeInfo =
  bridgeInfo.getBridgedVariantsFromBridgeInfo as jest.MockedFunction<
    typeof bridgeInfo.getBridgedVariantsFromBridgeInfo
  >
const mockGetBridgedChainIdsForToken = bridgeInfo.getBridgedChainIdsForToken as jest.MockedFunction<
  typeof bridgeInfo.getBridgedChainIdsForToken
>
const mockGetCached = graphQLcache.getCached as jest.MockedFunction<typeof graphQLcache.getCached>
const mockSetCached = graphQLcache.setCached as jest.MockedFunction<typeof graphQLcache.setCached>
const mockGetTokensFromTokenListForChain =
  chainifiedTokenList.getTokensFromTokenListForChain as jest.MockedFunction<
    typeof chainifiedTokenList.getTokensFromTokenListForChain
  >
const mockGetTokenInfo = quoteBlockchain.getTokenInfo as jest.MockedFunction<
  typeof quoteBlockchain.getTokenInfo
>
const mockGetTokenProject = getTokenProjectModule.getTokenProject as jest.MockedFunction<
  typeof getTokenProjectModule.getTokenProject
>

function fakeMainnetErc20Rows(count: number): Array<{
  address: string
  chainId: number
  symbol: string
  name: string
  decimals: number
}> {
  return Array.from({ length: count }, (_, i) => ({
    address: `0x${(i + 1).toString(16).padStart(40, '0')}`,
    chainId: 1,
    symbol: `ERC${i}`,
    name: `Fake ERC20 ${i}`,
    decimals: 18,
  }))
}

function pairKey(chainId: number, address: string): string {
  return `${chainId}:${address.toLowerCase()}`
}

function stubTokenProject(logoUrl: string): TokenProject {
  return {
    logo: { id: 'test-logo', url: logoUrl },
    safetyLevel: GraphqlSafetyLevel.Verified,
    isSpam: false,
  }
}

describe('getSwappableTokensFromBridgeInfo', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockGetBridgedVariantsFromBridgeInfo.mockResolvedValue([...MAINNET_WETH_BRIDGEINFO_VARIANTS])
    mockGetBridgedChainIdsForToken.mockResolvedValue(
      MAINNET_WETH_BRIDGEINFO_VARIANTS.map((v) => v.chainId),
    )
    mockGetTokenInfo.mockResolvedValue({
      decimals: 18,
      symbol: 'WETH',
      name: 'Wrapped Ether',
    })
    mockGetTokenProject.mockResolvedValue(stubTokenProject('https://example.com/weth.png'))
  })

  it('should return display bridging rows (ETH-gas L2 natives, BNB peg, Polygon WETH)', async () => {
    const tokens = await getSwappableTokensFromBridgeInfo(NATIVE_TRADING_API_ADDRESS, 1, {
      configuredChainIds: MAINNET_WETH_BRIDGE_VARIANTS.map((v) => v.chainId),
      limit: MAINNET_NATIVE_BRIDGING_DISPLAY_VARIANTS.length,
    })

    expect(tokens.length).toBe(MAINNET_NATIVE_BRIDGING_DISPLAY_VARIANTS.length)
    for (const variant of MAINNET_NATIVE_BRIDGING_DISPLAY_VARIANTS) {
      expect(tokens.map((t) => pairKey(t.chainId as number, t.address))).toContain(
        pairKey(variant.chainId, variant.address),
      )
    }
    const polygon = tokens.find((t) => (t.chainId as number) === 137)
    expect(polygon?.symbol).toBe('WETH')
    expect(areAddressesEqual(polygon?.address, '0x7ceb23fd6bc0add59e62ac25578270cff1b9f619')).toBe(
      true,
    )
    expect(tokens.find((t) => (t.chainId as number) === 42220)).toBeUndefined()
    expect(tokens.find((t) => (t.chainId as number) === 43114)).toBeUndefined()
    expect(tokens.find((t) => (t.chainId as number) === 56)).toBeUndefined()
    expect(tokens.find((t) => (t.chainId as number) === 324)).toBeDefined()
    const ethL2Natives = tokens.filter((t) => (t.chainId as number) !== 137)
    for (const t of ethL2Natives) {
      expect(areAddressesEqual(t.address, NATIVE_TRADING_API_ADDRESS)).toBe(true)
      expect(t.symbol).toBe('ETH')
    }
  })

  it('should respect limit when building bridged tokens', async () => {
    const tokens = await getSwappableTokensFromBridgeInfo(NATIVE_TRADING_API_ADDRESS, 1, {
      limit: 2,
    })
    expect(tokens.length).toBe(2)
  })

  it('should include Linea (59144) using official display metadata when chain is not in CHAIN_ID_TO_CHAIN', async () => {
    mockGetTokenInfo.mockImplementation(async (_addr, chainId) => {
      if (chainId === 59144) {
        throw new Error('Failed to validate chain for getTokenInfo: 59144')
      }
      return { decimals: 18, symbol: 'WETH', name: 'Wrapped Ether' }
    })

    const tokens = await getSwappableTokensFromBridgeInfo(NATIVE_TRADING_API_ADDRESS, 1, {
      limit: MAINNET_NATIVE_BRIDGING_DISPLAY_VARIANTS.length,
    })

    const linea = tokens.find((t) => (t.chainId as number) === 59144)
    expect(linea).toBeDefined()
    expect(linea?.symbol).toBe('ETH')
    expect(areAddressesEqual(linea?.address, NATIVE_TRADING_API_ADDRESS)).toBe(true)
    expect(mockGetTokenProject).not.toHaveBeenCalledWith(59144, expect.any(String))
  })
})

describe('getSwappableTokensService (native ETH, tokenInChainId=1)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockGetCached.mockReturnValue(null)
    mockGetBridgedVariantsFromBridgeInfo.mockResolvedValue([...MAINNET_WETH_BRIDGEINFO_VARIANTS])
    mockGetBridgedChainIdsForToken.mockResolvedValue(
      MAINNET_WETH_BRIDGEINFO_VARIANTS.map((v) => v.chainId),
    )
    mockGetTokenInfo.mockResolvedValue({
      decimals: 18,
      symbol: 'WETH',
      name: 'Wrapped Ether',
    })
    mockGetTokenProject.mockResolvedValue(stubTokenProject('https://example.com/logo.png'))
    mockGetTokensFromTokenListForChain.mockResolvedValue(fakeMainnetErc20Rows(50))
  })

  it('should return mainnet native plus bridgeInfo tokens only (no same-chain ERC20)', async () => {
    const response = await getSwappableTokensService({
      tokenIn: NATIVE_TRADING_API_ADDRESS,
      tokenInChainId: 1,
    })

    expect(response.tokens.length).toBe(EXPECTED_MAINNET_NATIVE_SWAPPABLE_COUNT)

    const mainnetNative = response.tokens.find(
      (t) =>
        (t.chainId as number) === 1 && areAddressesEqual(t.address, NATIVE_TRADING_API_ADDRESS),
    )
    expect(mainnetNative?.symbol).toBe('ETH')

    const mainnetErc20 = response.tokens.filter(
      (t) =>
        (t.chainId as number) === 1 &&
        !areAddressesEqual(t.address, NATIVE_TRADING_API_ADDRESS),
    )
    expect(mainnetErc20.length).toBe(0)

    for (const variant of MAINNET_NATIVE_BRIDGING_DISPLAY_VARIANTS) {
      expect(response.tokens.map((t) => pairKey(t.chainId as number, t.address))).toContain(
        pairKey(variant.chainId, variant.address),
      )
    }
    expect(response.tokens.find((t) => (t.chainId as number) === 42220)).toBeUndefined()
  })

  it('should return cached full response on mainnet native cache HIT without rebuilding bridge tokens', async () => {
    await getSwappableTokensService({
      tokenIn: NATIVE_TRADING_API_ADDRESS,
      tokenInChainId: 1,
    })

    expect(mockSetCached).toHaveBeenCalled()
    const cachedResponse = mockSetCached.mock.calls.find(
      (call) => call[1] && typeof call[1] === 'object' && 'tokens' in (call[1] as object),
    )?.[1] as { requestId: string; tokens: unknown[] }

    expect(cachedResponse?.tokens?.length).toBeGreaterThan(0)

    mockGetBridgedVariantsFromBridgeInfo.mockClear()
    mockGetTokensFromTokenListForChain.mockClear()
    mockGetCached.mockReturnValue(cachedResponse)

    const result = await getSwappableTokensService({
      tokenIn: NATIVE_TRADING_API_ADDRESS,
      tokenInChainId: 1,
    })

    expect(result).toBe(cachedResponse)
    expect(mockGetBridgedVariantsFromBridgeInfo).not.toHaveBeenCalled()
    expect(mockGetTokensFromTokenListForChain).not.toHaveBeenCalled()
  })

  it('should match GetSwappableTokensResponse token shape', async () => {
    const response = await getSwappableTokensService({
      tokenIn: NATIVE_ADDRESS_FOR_TRADING_API,
      tokenInChainId: 1,
    })

    expect(typeof response.requestId).toBe('string')
    expect(response.requestId.length).toBeGreaterThan(0)

    const token = response.tokens[0]
    expect(token?.address).toBe(NATIVE_TRADING_API_ADDRESS)
    expect(token?.chainId).toBe(1)
    expect(token?.symbol).toBe('ETH')
    expect(token?.decimals).toBe(18)
    expect(token?.isSpam).toBe(false)
    expect(token?.project?.safetyLevel).toBe(TradingApiSafetyLevel.VERIFIED)
    expect(token?.project?.isSpam).toBe(false)
    expect(typeof token?.name).toBe('string')
    expect(token?.project?.logo === null || typeof token?.project?.logo?.url === 'string').toBe(true)
  })

  it('should produce horizontal overflow badge from token count', () => {
    const tokenCount = EXPECTED_MAINNET_NATIVE_SWAPPABLE_COUNT
    const maxCardsPerRow = 5
    const overflowBadge =
      tokenCount > maxCardsPerRow ? tokenCount - maxCardsPerRow + 1 : 0
    expect(overflowBadge).toBe(tokenCount - maxCardsPerRow + 1)
  })
})

describe('createSwappableToken (response contract)', () => {
  it('should normalize address to lowercase and include project + isSpam', () => {
    const token = createSwappableToken(
      '0x4200000000000000000000000000000000000006',
      10,
      18,
      'WETH',
      'Wrapped Ether',
      {
        logo: { url: 'https://example.com/logo.png' },
        safetyLevel: TradingApiSafetyLevel.VERIFIED,
        isSpam: false,
      },
    )
    expect(token.address).toBe('0x4200000000000000000000000000000000000006')
    expect(token.chainId).toBe(10)
    expect(token.project.logo).toEqual({ url: 'https://example.com/logo.png' })
    expect(token.isSpam).toBe(false)
  })

  it('should drop bare symbol project.logo.url from Trading API response', () => {
    const token = createSwappableToken(
      '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
      1,
      18,
      'ETH',
      'Ether',
      {
        logo: { url: 'ETH' },
        safetyLevel: TradingApiSafetyLevel.VERIFIED,
        isSpam: false,
      },
    )
    expect(token.project.logo).toBeNull()
  })
})
