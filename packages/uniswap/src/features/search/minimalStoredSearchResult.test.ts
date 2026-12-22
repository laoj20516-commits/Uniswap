import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { toMinimalStoredSearchResult } from 'uniswap/src/features/search/minimalStoredSearchResult'
import { SearchResultType } from 'uniswap/src/features/search/SearchResult'
import type { SearchResult } from 'uniswap/src/features/search/SearchResult'

describe('toMinimalStoredSearchResult', () => {
  it('should strip token display and safety fields', () => {
    const fat: SearchResult = {
      type: SearchResultType.Token,
      chainId: UniverseChainId.Mainnet,
      address: '0x0000000000000000000000000000000000000001',
      symbol: 'ABC',
      name: 'Abc Token',
      logoUrl: 'https://example.com/x.png',
      safetyInfo: null,
      feeData: null,
    }
    const minimal = toMinimalStoredSearchResult(fat)
    expect(minimal).toEqual({
      type: SearchResultType.Token,
      chainId: UniverseChainId.Mainnet,
      address: '0x0000000000000000000000000000000000000001',
    })
    expect(minimal).not.toHaveProperty('symbol')
  })

  it('should strip ENS / unitag / wallet display fields', () => {
    const ens: SearchResult = {
      type: SearchResultType.ENSAddress,
      address: '0x0000000000000000000000000000000000000abc',
      ensName: 'vitalik.eth',
      primaryENSName: 'primary.eth',
      isRawName: true,
    }
    expect(toMinimalStoredSearchResult(ens)).toEqual({
      type: SearchResultType.ENSAddress,
      address: '0x0000000000000000000000000000000000000abc',
    })

    const unitag: SearchResult = {
      type: SearchResultType.Unitag,
      address: '0x0000000000000000000000000000000000000def',
      unitag: 'alice',
    }
    expect(toMinimalStoredSearchResult(unitag)).toEqual({
      type: SearchResultType.Unitag,
      address: '0x0000000000000000000000000000000000000def',
    })

    const wallet: SearchResult = {
      type: SearchResultType.WalletByAddress,
      address: '0x0000000000000000000000000000000000000999',
    }
    expect(toMinimalStoredSearchResult(wallet)).toEqual({
      type: SearchResultType.WalletByAddress,
      address: '0x0000000000000000000000000000000000000999',
    })
  })

  it('should keep pool identifiers and optional hookAddress', () => {
    const pool: SearchResult = {
      type: SearchResultType.Pool,
      chainId: UniverseChainId.Mainnet,
      poolId: '0xpool',
      protocolVersion: ProtocolVersion.V3,
      feeTier: 3000,
      token0CurrencyId: '1-0xaaa',
      token1CurrencyId: '1-0xbbb',
      hookAddress: '0x0000000000000000000000000000000000000ccc',
    }
    expect(toMinimalStoredSearchResult(pool)).toEqual(pool)

    const noHook: SearchResult = {
      type: SearchResultType.Pool,
      chainId: UniverseChainId.Mainnet,
      poolId: '0xpool2',
      protocolVersion: ProtocolVersion.V3,
      feeTier: 500,
      token0CurrencyId: '1-0xaaa',
      token1CurrencyId: '1-0xbbb',
    }
    const out = toMinimalStoredSearchResult(noHook)
    expect(out).toEqual(noHook)
    expect(out).not.toHaveProperty('hookAddress')
  })

  it('should strip NFT collection metadata', () => {
    const nft: SearchResult = {
      type: SearchResultType.NFTCollection,
      chainId: UniverseChainId.Mainnet,
      address: '0x0000000000000000000000000000000000000nft',
      name: 'Cool',
      imageUrl: 'x',
      isVerified: true,
    }
    expect(toMinimalStoredSearchResult(nft)).toEqual({
      type: SearchResultType.NFTCollection,
      chainId: UniverseChainId.Mainnet,
      address: '0x0000000000000000000000000000000000000nft',
    })
  })

  it('should keep etherscan address only', () => {
    const e: SearchResult = {
      type: SearchResultType.Etherscan,
      address: '0x0000000000000000000000000000000000000e2',
    }
    expect(toMinimalStoredSearchResult(e)).toEqual(e)
  })
})
