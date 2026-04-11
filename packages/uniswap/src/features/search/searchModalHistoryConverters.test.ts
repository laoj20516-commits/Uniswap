import { OnchainItemListOptionType } from 'uniswap/src/components/lists/items/types'
import type { NFTCollectionOption, PoolOption } from 'uniswap/src/components/lists/items/types'
import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import {
  currencyInfoToTokenSearchResult,
  nftOptionToStoredSearchResult,
  poolOptionToStoredSearchResult,
} from 'uniswap/src/features/search/searchModalHistoryConverters'
import { MOCK_POOL_OPTION_ITEM } from 'uniswap/src/features/search/SearchModal/mocks'
import { SearchResultType } from 'uniswap/src/features/search/SearchResult'
import { ethCurrencyInfo } from 'uniswap/src/test/fixtures'

describe('searchModalHistoryConverters', () => {
  describe('poolOptionToStoredSearchResult', () => {
    it('should persist pool identifiers including hookAddress when present', () => {
      const out = poolOptionToStoredSearchResult(MOCK_POOL_OPTION_ITEM)
      expect(out).toMatchObject({
        type: SearchResultType.Pool,
        chainId: MOCK_POOL_OPTION_ITEM.chainId,
        poolId: MOCK_POOL_OPTION_ITEM.poolId,
        protocolVersion: MOCK_POOL_OPTION_ITEM.protocolVersion,
        feeTier: MOCK_POOL_OPTION_ITEM.feeTier,
        token0CurrencyId: MOCK_POOL_OPTION_ITEM.token0CurrencyInfo.currencyId,
        token1CurrencyId: MOCK_POOL_OPTION_ITEM.token1CurrencyInfo.currencyId,
        hookAddress: MOCK_POOL_OPTION_ITEM.hookAddress,
      })
    })

    it('should omit hookAddress when not set', () => {
      const item: PoolOption = { ...MOCK_POOL_OPTION_ITEM }
      delete item.hookAddress
      const out = poolOptionToStoredSearchResult(item)
      expect(out).not.toHaveProperty('hookAddress')
    })
  })

  describe('nftOptionToStoredSearchResult', () => {
    it('should persist only type, chainId, address', () => {
      const item = {
        type: OnchainItemListOptionType.NFTCollection,
        chainId: UniverseChainId.Mainnet,
        address: '0x0000000000000000000000000000000000000nft',
        name: 'Cool Cats',
        imageUrl: 'https://example.com/x.png',
        isVerified: true,
      } as NFTCollectionOption
      expect(nftOptionToStoredSearchResult(item)).toEqual({
        type: SearchResultType.NFTCollection,
        chainId: UniverseChainId.Mainnet,
        address: '0x0000000000000000000000000000000000000nft',
      })
    })
  })

  describe('currencyInfoToTokenSearchResult', () => {
    it('should persist only type, chainId, address for ERC20', () => {
      const info = {
        currencyId: '1-0x0000000000000000000000000000000000000001',
        currency: {
          chainId: UniverseChainId.Mainnet,
          isToken: true,
          address: '0x0000000000000000000000000000000000000001',
          decimals: 18,
          name: 'Test',
          symbol: 'TST',
        },
      } as CurrencyInfo
      const out = currencyInfoToTokenSearchResult(info)
      expect(out).toEqual({
        type: SearchResultType.Token,
        chainId: UniverseChainId.Mainnet,
        address: '0x0000000000000000000000000000000000000001',
      })
      expect(out).not.toHaveProperty('symbol')
    })

    it('should use native address for native currency info', () => {
      const out = currencyInfoToTokenSearchResult(ethCurrencyInfo())
      expect(out.type).toBe(SearchResultType.Token)
      expect(out.chainId).toBe(UniverseChainId.Mainnet)
      expect(out.address).toBeTruthy()
      expect(out).not.toHaveProperty('logoUrl')
    })
  })
})
