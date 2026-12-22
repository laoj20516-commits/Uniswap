import { OnchainItemListOptionType } from 'uniswap/src/components/lists/items/types'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { EnsLookupType } from 'uniswap/src/features/ens/api'
import { useWalletSearchResults } from 'uniswap/src/features/search/SearchModal/hooks/useWalletSearchResults'
import { renderHookWithProviders } from 'uniswap/src/test/render'
import { act, waitFor } from 'uniswap/src/test/test-utils'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'

const TEST_ADDRESS = '0x1111111111111111111111111111111111111111'

/**
 * Uses sync {@link renderHookWithProviders} (not default async `renderHook`): this suite runs under
 * `jest.useFakeTimers`, which is incompatible with {@link flushAsyncQueryUpdates}'s real `setTimeout`.
 */
describe('useWalletSearchResults', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    SharedQueryClient.clear()
  })

  afterEach(() => {
    act(() => {
      jest.runOnlyPendingTimers()
    })
    jest.useRealTimers()
  })

  it('returns WalletByAddress with reverse ENS hint for pasted EOA address', async () => {
    SharedQueryClient.setQueryData(
      [ReactQueryCacheKey.IsSmartContractAddress, TEST_ADDRESS, 1],
      '0x',
    )
    SharedQueryClient.setQueryData(
      [ReactQueryCacheKey.UnitagsApi, 'address', { address: TEST_ADDRESS }],
      {},
    )
    SharedQueryClient.setQueryData(
      [ReactQueryCacheKey.OnchainENS, EnsLookupType.Name, TEST_ADDRESS, 1],
      'alice.eth',
    )

    const { result } = renderHookWithProviders(() =>
      useWalletSearchResults(TEST_ADDRESS, UniverseChainId.Mainnet),
    )

    act(() => {
      jest.runOnlyPendingTimers()
    })

    await waitFor(() => {
      expect(result.current.wallets).toEqual([
        {
          type: OnchainItemListOptionType.WalletByAddress,
          address: TEST_ADDRESS,
          ensName: 'alice.eth',
        },
      ])
    })
  })

  it('does not keep loading true while reverse ENS enrichment is absent for pasted EOA', async () => {
    SharedQueryClient.setQueryData(
      [ReactQueryCacheKey.IsSmartContractAddress, TEST_ADDRESS, 1],
      '0x',
    )
    SharedQueryClient.setQueryData(
      [ReactQueryCacheKey.UnitagsApi, 'address', { address: TEST_ADDRESS }],
      {},
    )
    SharedQueryClient.setQueryData(
      [ReactQueryCacheKey.OnchainENS, EnsLookupType.Name, TEST_ADDRESS, 1],
      null,
    )

    const { result } = renderHookWithProviders(() =>
      useWalletSearchResults(TEST_ADDRESS, UniverseChainId.Mainnet),
    )

    act(() => {
      jest.runOnlyPendingTimers()
    })

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.wallets).toEqual([
        {
          type: OnchainItemListOptionType.WalletByAddress,
          address: TEST_ADDRESS,
        },
      ])
    })
  })

  it('does not return WalletByAddress when pasted address is a smart contract', async () => {
    SharedQueryClient.setQueryData(
      [ReactQueryCacheKey.IsSmartContractAddress, TEST_ADDRESS, 1],
      '0x1234',
    )

    const { result } = renderHookWithProviders(() =>
      useWalletSearchResults(TEST_ADDRESS, UniverseChainId.Mainnet),
    )

    act(() => {
      jest.runOnlyPendingTimers()
    })

    await waitFor(() => {
      expect(result.current.wallets).toEqual([])
    })
  })

  it('returns ENSAddress from cached ENS query for .eth input', async () => {
    const ensInput = 'alice.eth'
    const ensAddress = '0x2222222222222222222222222222222222222222'

    SharedQueryClient.setQueryData(
      [ReactQueryCacheKey.OnchainENS, EnsLookupType.Address, ensInput, 1],
      ensAddress,
    )
    SharedQueryClient.setQueryData(
      [ReactQueryCacheKey.UnitagsApi, 'username', { username: ensInput }],
      {},
    )

    const { result } = renderHookWithProviders(() =>
      useWalletSearchResults(ensInput, UniverseChainId.Mainnet),
    )

    act(() => {
      jest.runOnlyPendingTimers()
    })

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.exactENSMatch).toBe(true)
      expect(result.current.wallets).toEqual([
        {
          type: OnchainItemListOptionType.ENSAddress,
          address: ensAddress,
          ensName: ensInput,
          isRawName: false,
        },
      ])
    })
  })
})
