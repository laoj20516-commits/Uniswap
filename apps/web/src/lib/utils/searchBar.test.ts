import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { searchTokenToTokenSearchResult } from 'lib/utils/searchBar'
import { getNativeAddress } from 'uniswap/src/constants/addresses'
import {
  Chain,
  ProtectionResult,
  SafetyLevel,
  TokenStandard,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { SearchResultType } from 'uniswap/src/features/search/SearchResult'

describe('searchBar', () => {
  describe('searchTokenToTokenSearchResult', () => {
    it(`WEB-6283: maps native (${NATIVE_CHAIN_ID}) to minimal TokenSearchResult`, () => {
      const out = searchTokenToTokenSearchResult({
        decimals: 18,
        name: 'Ethereum',
        chain: Chain.Ethereum,
        standard: TokenStandard.Erc20,
        address: NATIVE_CHAIN_ID,
        symbol: 'ETH',
        chainId: UniverseChainId.Mainnet,
        // @ts-ignore partial gql fixture
        project: {
          logo: { id: 'eth-logo', url: 'eth-logo.png' },
          safetyLevel: SafetyLevel.Verified,
        },
        feeData: undefined,
        protectionInfo: {
          attackTypes: [],
          result: ProtectionResult.Benign,
        },
      })
      expect(out).toEqual({
        type: SearchResultType.Token,
        chainId: UniverseChainId.Mainnet,
        // GraphQL / currencyIdToGraphQLAddress: native is null on Ethereum (Polygon & Celo keep an address).
        address: null,
      })
      expect(out).not.toHaveProperty('symbol')
    })

    it('WEB-6283: maps Polygon native token to minimal TokenSearchResult', () => {
      const out = searchTokenToTokenSearchResult({
        decimals: 18,
        name: 'Polygon',
        chain: Chain.Polygon,
        standard: TokenStandard.Erc20,
        address: NATIVE_CHAIN_ID,
        symbol: 'MATIC',
        chainId: UniverseChainId.Polygon,
        // @ts-ignore partial gql fixture
        project: {
          logo: { id: 'matic-logo', url: 'matic-logo.png' },
          safetyLevel: SafetyLevel.Verified,
        },
        feeData: undefined,
        protectionInfo: {
          attackTypes: [],
          result: ProtectionResult.Benign,
        },
      })
      expect(out).toEqual({
        type: SearchResultType.Token,
        chainId: UniverseChainId.Polygon,
        address: getNativeAddress(UniverseChainId.Polygon),
      })
    })

    it('WEB-6283: maps ERC20 to minimal TokenSearchResult', () => {
      const out = searchTokenToTokenSearchResult({
        decimals: 18,
        name: 'ABC Token',
        chain: Chain.Ethereum,
        standard: TokenStandard.Erc20,
        address: '0x0000000000000000000000000000000000000123',
        symbol: 'ABC',
        chainId: UniverseChainId.Mainnet,
        // @ts-ignore partial gql fixture
        project: {
          logo: { id: 'token-logo', url: 'token-logo.png' },
          safetyLevel: SafetyLevel.Verified,
        },
        feeData: undefined,
        protectionInfo: {
          attackTypes: [],
          result: ProtectionResult.Benign,
        },
      })
      expect(out.type).toBe(SearchResultType.Token)
      expect(out.chainId).toBe(UniverseChainId.Mainnet)
      expect(out.address).toMatch(/^0x[a-fA-F0-9]{40}$/)
      expect(out).not.toHaveProperty('name')
    })
  })
})
