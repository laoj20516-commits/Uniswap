import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { ENS_SUFFIX } from 'uniswap/src/features/ens/constants'
import {
  SearchResultType,
  extractDomain,
  isEtherscanSearchResult,
  isNFTCollectionSearchResult,
  isPoolSearchResult,
  isTokenSearchResult,
  isWalletSearchResult,
  type SearchResult,
} from 'uniswap/src/features/search/SearchResult'
import { UNITAG_SUFFIX } from 'uniswap/src/features/unitags/constants'

describe('extractDomain', () => {
  it.each`
    walletName              | type                           | expected
    ${'test'}               | ${SearchResultType.Unitag}     | ${UNITAG_SUFFIX}
    ${'test'}               | ${SearchResultType.ENSAddress} | ${ENS_SUFFIX}
    ${'test.'}              | ${SearchResultType.Unitag}     | ${UNITAG_SUFFIX}
    ${'test.eth'}           | ${SearchResultType.ENSAddress} | ${'.eth'}
    ${'test.uni.eth'}       | ${SearchResultType.Unitag}     | ${'.uni.eth'}
    ${'test.something.eth'} | ${SearchResultType.ENSAddress} | ${'.something.eth'}
    ${'test.cb.id'}         | ${SearchResultType.ENSAddress} | ${'.cb.id'}
  `(
    'walletName=$walletName type=$type should return expected=$expected',
    ({ walletName, type, expected }) => {
      expect(extractDomain(walletName, type)).toEqual(expected)
    },
  )
})

describe('search result type guards', () => {
  const tokenResult: SearchResult = {
    type: SearchResultType.Token,
    chainId: UniverseChainId.Mainnet,
    address: '0x0000000000000000000000000000000000000001',
  }

  const poolResult: SearchResult = {
    type: SearchResultType.Pool,
    chainId: UniverseChainId.Mainnet,
    poolId: '0xpool',
    protocolVersion: ProtocolVersion.V3,
    feeTier: 3000,
    token0CurrencyId: '1-0xaaa',
    token1CurrencyId: '1-0xbbb',
  }

  const nftResult: SearchResult = {
    type: SearchResultType.NFTCollection,
    chainId: UniverseChainId.Mainnet,
    address: '0x0000000000000000000000000000000000000002',
  }

  const etherscanResult: SearchResult = {
    type: SearchResultType.Etherscan,
    address: '0x0000000000000000000000000000000000000003',
  }

  const ensResult: SearchResult = {
    type: SearchResultType.ENSAddress,
    address: '0x0000000000000000000000000000000000000004',
  }

  it('isTokenSearchResult should only match token entries', () => {
    expect(isTokenSearchResult(tokenResult)).toBe(true)
    expect(isTokenSearchResult(poolResult)).toBe(false)
    expect(isTokenSearchResult(nftResult)).toBe(false)
  })

  it('isPoolSearchResult should only match stored pool entries', () => {
    expect(isPoolSearchResult(poolResult)).toBe(true)
    expect(isPoolSearchResult(tokenResult)).toBe(false)
    expect(isPoolSearchResult(etherscanResult)).toBe(false)
  })

  it('isWalletSearchResult should match ENS/Unitag/WalletByAddress entries', () => {
    const unitagResult: SearchResult = {
      type: SearchResultType.Unitag,
      address: '0x0000000000000000000000000000000000000005',
    }
    const walletByAddressResult: SearchResult = {
      type: SearchResultType.WalletByAddress,
      address: '0x0000000000000000000000000000000000000006',
    }

    expect(isWalletSearchResult(ensResult)).toBe(true)
    expect(isWalletSearchResult(unitagResult)).toBe(true)
    expect(isWalletSearchResult(walletByAddressResult)).toBe(true)
    expect(isWalletSearchResult(poolResult)).toBe(false)
    expect(isWalletSearchResult(tokenResult)).toBe(false)
  })

  it('isNFTCollectionSearchResult should only match NFT collection entries', () => {
    expect(isNFTCollectionSearchResult(nftResult)).toBe(true)
    expect(isNFTCollectionSearchResult(tokenResult)).toBe(false)
    expect(isNFTCollectionSearchResult(poolResult)).toBe(false)
  })

  it('isEtherscanSearchResult should only match etherscan entries', () => {
    expect(isEtherscanSearchResult(etherscanResult)).toBe(true)
    expect(isEtherscanSearchResult(tokenResult)).toBe(false)
    expect(isEtherscanSearchResult(ensResult)).toBe(false)
  })
})
