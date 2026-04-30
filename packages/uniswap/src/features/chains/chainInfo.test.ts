import { config } from 'uniswap/src/config'
import {
  getChainInfo,
  getFeeOnTransferDetectorAddress,
  getQuicknodeChainId,
  getQuicknodeChainIdPathSuffix,
  getQuicknodeEndpointUrl,
} from 'uniswap/src/features/chains/chainInfo'
import { RPCType, UniverseChainId } from 'uniswap/src/features/chains/types'

jest.mock('uniswap/src/config', () => ({
  config: {
    quicknodeEndpointName: 'test-endpoint',
    quicknodeEndpointToken: 'test-token-123',
  },
}))

describe('getQuicknodeChainIdPathSuffix', () => {
  const testCases: Array<[UniverseChainId, string, string]> = [
    [UniverseChainId.Avalanche, '/ext/bc/C/rpc', 'Avalanche chain'],
    [UniverseChainId.Mainnet, '', 'Mainnet chain'],
    [UniverseChainId.ArbitrumOne, '', 'Arbitrum chain'],
    [UniverseChainId.Base, '', 'Base chain'],
    [UniverseChainId.Blast, '', 'Blast chain'],
    [UniverseChainId.Bnb, '', 'BNB chain'],
    [UniverseChainId.Celo, '', 'Celo chain'],
    [UniverseChainId.MonadTestnet, '', 'Monad testnet'],
    [UniverseChainId.Optimism, '', 'Optimism chain'],
    [UniverseChainId.Polygon, '', 'Polygon chain'],
    [UniverseChainId.Sepolia, '', 'Sepolia testnet'],
    [UniverseChainId.Soneium, '', 'Soneium chain'],
    [UniverseChainId.UnichainSepolia, '', 'Unichain Sepolia testnet'],
    [UniverseChainId.WorldChain, '', 'World chain'],
    [UniverseChainId.Zksync, '', 'ZkSync chain'],
    [UniverseChainId.Zora, '', 'Zora chain'],
  ]

  it.each(testCases)('returns correct path suffix for %s', (chainId, expectedSuffix, _testName) => {
    expect(getQuicknodeChainIdPathSuffix(chainId)).toBe(expectedSuffix)
  })
})

describe('getQuicknodeEndpointUrl', () => {
  it('constructs URL with different config values', () => {
    // Override config mock for this test
    jest.mocked(config).quicknodeEndpointName = 'different-endpoint'
    jest.mocked(config).quicknodeEndpointToken = 'different-token'

    const url = getQuicknodeEndpointUrl(UniverseChainId.Base)
    expect(url).toBe('https://different-endpoint.base-mainnet.quiknode.pro/different-token')

    // Reset mock to original values
    jest.mocked(config).quicknodeEndpointName = 'test-endpoint'
    jest.mocked(config).quicknodeEndpointToken = 'test-token-123'
  })

  it('returns empty string when QuickNode name or token is missing', () => {
    jest.mocked(config).quicknodeEndpointName = ''
    jest.mocked(config).quicknodeEndpointToken = 'test-token-123'
    expect(getQuicknodeEndpointUrl(UniverseChainId.Mainnet)).toBe('')

    jest.mocked(config).quicknodeEndpointName = 'test-endpoint'
    jest.mocked(config).quicknodeEndpointToken = ''
    expect(getQuicknodeEndpointUrl(UniverseChainId.Polygon)).toBe('')

    jest.mocked(config).quicknodeEndpointName = '   '
    jest.mocked(config).quicknodeEndpointToken = 'test-token-123'
    expect(getQuicknodeEndpointUrl(UniverseChainId.Mainnet)).toBe('')

    jest.mocked(config).quicknodeEndpointName = 'test-endpoint'
    jest.mocked(config).quicknodeEndpointToken = 'test-token-123'
  })

  it('throws error for unsupported chain', () => {
    // We intentionally pass a value that is not a valid UniverseChainId to test this error path
    expect(() => getQuicknodeEndpointUrl(999999 as UniverseChainId)).toThrow(
      'Chain 999999 does not have a corresponding QuickNode chain ID',
    )
  })


  it('handles all supported chains without throwing', () => {
    const supportedChains = [
      UniverseChainId.ArbitrumOne,
      UniverseChainId.Avalanche,
      UniverseChainId.Base,
      UniverseChainId.Blast,
      UniverseChainId.Bnb,
      UniverseChainId.Celo,
      UniverseChainId.MonadTestnet,
      UniverseChainId.Optimism,
      UniverseChainId.Polygon,
      UniverseChainId.Sepolia,
      UniverseChainId.Soneium,
      UniverseChainId.UnichainSepolia,
      UniverseChainId.WorldChain,
      UniverseChainId.Zksync,
      UniverseChainId.Zora,
      UniverseChainId.Mainnet,
    ]

    supportedChains.forEach((chainId) => {
      const url = getQuicknodeEndpointUrl(chainId)

      expect(url).toEqual(
        `https://test-endpoint${chainId === UniverseChainId.Mainnet ? '' : `.${getQuicknodeChainId(chainId)}`}.quiknode.pro/test-token-123${getQuicknodeChainIdPathSuffix(chainId)}`,
      )
    })
  })
})

describe('getQuicknodeChainId', () => {
  it('returns correct quicknode subdomain for each chain', () => {
    expect(getQuicknodeChainId(UniverseChainId.Mainnet)).toBe('')
    expect(getQuicknodeChainId(UniverseChainId.ArbitrumOne)).toBe('arbitrum-mainnet')
    expect(getQuicknodeChainId(UniverseChainId.Avalanche)).toBe('avalanche-mainnet')
    expect(getQuicknodeChainId(UniverseChainId.Base)).toBe('base-mainnet')
    expect(getQuicknodeChainId(UniverseChainId.Blast)).toBe('blast-mainnet')
    expect(getQuicknodeChainId(UniverseChainId.Bnb)).toBe('bsc')
    expect(getQuicknodeChainId(UniverseChainId.Celo)).toBe('celo-mainnet')
    expect(getQuicknodeChainId(UniverseChainId.MonadTestnet)).toBe('monad-testnet')
    expect(getQuicknodeChainId(UniverseChainId.Optimism)).toBe('optimism')
    expect(getQuicknodeChainId(UniverseChainId.Polygon)).toBe('matic')
    expect(getQuicknodeChainId(UniverseChainId.Sepolia)).toBe('ethereum-sepolia')
    expect(getQuicknodeChainId(UniverseChainId.Soneium)).toBe('soneium-mainnet')
    expect(getQuicknodeChainId(UniverseChainId.UnichainSepolia)).toBe('unichain-sepolia')
    expect(getQuicknodeChainId(UniverseChainId.WorldChain)).toBe('worldchain-mainnet')
    expect(getQuicknodeChainId(UniverseChainId.Zksync)).toBe('zksync-mainnet')
    expect(getQuicknodeChainId(UniverseChainId.Zora)).toBe('zora-mainnet')
  })

  it('throws error for unsupported chain', () => {
    // We intentionally pass a value that is not a valid UniverseChainId to test this error path
    expect(() => getQuicknodeChainId(999999 as UniverseChainId)).toThrow('Chain 999999 does not have a corresponding QuickNode chain ID')
  })
})

describe('getFeeOnTransferDetectorAddress', () => {
  it('returns undefined when chainId is undefined', () => {
    expect(getFeeOnTransferDetectorAddress(undefined)).toBeUndefined()
  })

  it('returns the same address as chainInfo.feeOnTransferDetectorAddress for chains that define it', () => {
    const withDetector = UniverseChainId.Mainnet
    expect(getFeeOnTransferDetectorAddress(withDetector)).toBe(
      getChainInfo(withDetector).feeOnTransferDetectorAddress,
    )
    expect(getFeeOnTransferDetectorAddress(withDetector)).toBe('0x19C97dc2a25845C7f9d1d519c8C2d4809c58b43f')
  })

  it('returns undefined for chains without a deployed detector', () => {
    expect(getFeeOnTransferDetectorAddress(UniverseChainId.Blast)).toBeUndefined()
  })
})

describe('UNIVERSE_CHAIN_INFO Base rpcUrls (non-Playwright default)', () => {
  it('uses BASE_CHAIN_DEFAULT_RPC_URL as RPCType.Default when isPlaywrightEnv is false', () => {
    jest.isolateModules(() => {
      jest.doMock('utilities/src/environment/env', () => ({
        isPlaywrightEnv: (): boolean => false,
      }))
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const {
        BASE_CHAIN_DEFAULT_RPC_URL,
        UNIVERSE_CHAIN_INFO,
      } = require('uniswap/src/features/chains/chainInfo') as typeof import('uniswap/src/features/chains/chainInfo')

      const defaultHttp = UNIVERSE_CHAIN_INFO[UniverseChainId.Base].rpcUrls[RPCType.Default].http
      expect(defaultHttp).toEqual([BASE_CHAIN_DEFAULT_RPC_URL])
    })
  })
})
