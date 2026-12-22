import { OnchainItemListOptionType } from 'uniswap/src/components/lists/items/types'
import { useAddToSearchHistory } from 'uniswap/src/components/TokenSelector/hooks/useAddToSearchHistory'
import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { MOCK_POOL_OPTION_ITEM } from 'uniswap/src/features/search/SearchModal/mocks'
import { SearchResultType } from 'uniswap/src/features/search/SearchResult'
import { ethCurrencyInfo } from 'uniswap/src/test/fixtures'
import { act, renderHook } from 'uniswap/src/test/test-utils'

describe('useAddToSearchHistory', () => {
  it('persists a minimal pool search result when registering a pool option', async () => {
    const poolWithSnapshots = {
      ...MOCK_POOL_OPTION_ITEM,
      token0Symbol: 'T0',
      token1Symbol: 'T1',
      tvlUSD: 1e6,
      volume24hUSD: 500,
      liquidityChange24hPercent: 2,
      apr24hPercent: 12,
    }

    const { result, store } = await renderHook(() => useAddToSearchHistory())

    act(() => {
      result.current.registerSearchItem(poolWithSnapshots)
    })

    const saved = store.getState().searchHistory.results[0]
    expect(saved?.type).toBe(SearchResultType.Pool)
    if (saved?.type !== SearchResultType.Pool) {
      return
    }

    expect(saved).toMatchObject({
      type: SearchResultType.Pool,
      chainId: poolWithSnapshots.chainId,
      poolId: poolWithSnapshots.poolId,
      protocolVersion: poolWithSnapshots.protocolVersion,
      feeTier: poolWithSnapshots.feeTier,
      token0CurrencyId: poolWithSnapshots.token0CurrencyInfo.currencyId,
      token1CurrencyId: poolWithSnapshots.token1CurrencyInfo.currencyId,
      hookAddress: poolWithSnapshots.hookAddress,
    })
    expect(saved).not.toHaveProperty('token0Symbol')
    expect(saved).not.toHaveProperty('tvlUSD')
    expect(saved.searchId).toBeDefined()
  })

  it('persists a minimal token search result when registering a token option', async () => {
    const currencyInfo = ethCurrencyInfo()
    const { result, store } = await renderHook(() => useAddToSearchHistory())

    act(() => {
      result.current.registerSearchItem({
        type: OnchainItemListOptionType.Token,
        currencyInfo,
        quantity: null,
        balanceUSD: null,
      })
    })

    const saved = store.getState().searchHistory.results[0]
    expect(saved).toMatchObject({
      type: SearchResultType.Token,
      chainId: currencyInfo.currency.chainId,
      address: currencyInfo.currency.isToken ? currencyInfo.currency.address : expect.anything(),
    })
    expect(saved).not.toHaveProperty('symbol')
    expect(saved?.searchId).toBeDefined()
  })

  it('persists wallet results by type + address only', async () => {
    const { result, store } = await renderHook(() => useAddToSearchHistory())

    act(() => {
      result.current.registerSearchItem({
        type: OnchainItemListOptionType.WalletByAddress,
        address: '0x1111111111111111111111111111111111111111',
      })
      result.current.registerSearchItem({
        type: OnchainItemListOptionType.ENSAddress,
        address: '0x2222222222222222222222222222222222222222',
        ensName: 'vitalik.eth',
        primaryENSName: 'primary.eth',
        isRawName: false,
      })
      result.current.registerSearchItem({
        type: OnchainItemListOptionType.Unitag,
        address: '0x3333333333333333333333333333333333333333',
        unitag: 'alice',
      })
    })

    const results = store.getState().searchHistory.results
    expect(results).toHaveLength(3)

    expect(results[0]?.type).toBe(SearchResultType.Unitag)
    expect(results[1]?.type).toBe(SearchResultType.ENSAddress)
    expect(results[2]?.type).toBe(SearchResultType.WalletByAddress)

    expect(results[0]).toMatchObject({
      type: SearchResultType.Unitag,
      address: '0x3333333333333333333333333333333333333333',
    })
    expect(results[0]).not.toHaveProperty('unitag')

    expect(results[1]).toMatchObject({
      type: SearchResultType.ENSAddress,
      address: '0x2222222222222222222222222222222222222222',
    })
    expect(results[1]).not.toHaveProperty('ensName')

    expect(results[2]).toMatchObject({
      type: SearchResultType.WalletByAddress,
      address: '0x1111111111111111111111111111111111111111',
    })
  })

  it('persists NFT collections as chainId + address only', async () => {
    const { result, store } = await renderHook(() => useAddToSearchHistory())

    act(() => {
      result.current.registerSearchItem({
        type: OnchainItemListOptionType.NFTCollection,
        chainId: UniverseChainId.Mainnet,
        address: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        name: 'Cool Cats',
        imageUrl: 'https://example.com/a.png',
        isVerified: true,
      })
    })

    const saved = store.getState().searchHistory.results[0]
    expect(saved).toEqual({
      type: SearchResultType.NFTCollection,
      chainId: UniverseChainId.Mainnet,
      address: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      searchId: expect.any(String),
    })
    expect(saved).not.toHaveProperty('name')
  })

  it('registerSearchTokenCurrencyInfo stores the same minimal token shape as pool/token registration', async () => {
    const erc20 = {
      currencyId: '1-0x0000000000000000000000000000000000000002',
      currency: {
        chainId: UniverseChainId.Mainnet,
        isToken: true,
        address: '0x0000000000000000000000000000000000000002',
        decimals: 18,
        name: 'Token',
        symbol: 'TKN',
      },
    } as CurrencyInfo

    const { result, store } = await renderHook(() => useAddToSearchHistory())

    act(() => {
      result.current.registerSearchTokenCurrencyInfo(erc20)
    })

    expect(store.getState().searchHistory.results[0]).toMatchObject({
      type: SearchResultType.Token,
      chainId: UniverseChainId.Mainnet,
      address: '0x0000000000000000000000000000000000000002',
    })
  })

  it('dedupes recent entries by searchId and promotes re-selection to the front', async () => {
    const poolA = {
      ...MOCK_POOL_OPTION_ITEM,
      poolId: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      protocolVersion: ProtocolVersion.V3,
      feeTier: 3000,
      token0Symbol: 'T0',
      token1Symbol: 'T1',
      tvlUSD: 1e6,
      volume24hUSD: 500,
      liquidityChange24hPercent: 2,
      apr24hPercent: 12,
    }
    const poolB = {
      ...MOCK_POOL_OPTION_ITEM,
      poolId: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      protocolVersion: ProtocolVersion.V3,
      feeTier: 500,
    }

    const { result, store } = await renderHook(() => useAddToSearchHistory())

    act(() => {
      result.current.registerSearchItem(poolA)
      result.current.registerSearchItem(poolB)
      result.current.registerSearchItem(poolA)
    })

    const results = store.getState().searchHistory.results
    expect(results).toHaveLength(2)
    expect(results[0]?.type).toBe(SearchResultType.Pool)
    if (results[0]?.type === SearchResultType.Pool) {
      expect(results[0].poolId).toBe(poolA.poolId)
      expect(results[0].feeTier).toBe(3000)
    }
    expect(results[1]?.type).toBe(SearchResultType.Pool)
    if (results[1]?.type === SearchResultType.Pool) {
      expect(results[1].poolId).toBe(poolB.poolId)
    }
  })
})
