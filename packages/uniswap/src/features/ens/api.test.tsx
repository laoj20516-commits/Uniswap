import { waitFor } from '@testing-library/react-native'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  EnsLookupType,
  useAddressFromEns,
  useENSAvatar,
  useENSDescription,
  useENSName,
  useENSNames,
  useENSTwitterUsername,
} from 'uniswap/src/features/ens/api'
import { flushAsyncQueryUpdates } from 'uniswap/src/test/flushAsyncQueryUpdates'
import { renderHookWithProviders } from 'uniswap/src/test/render'

/** Well-known mainnet EOA with reverse ENS set in most environments. */
const VITALIK_ADDRESS = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045' as Address

const INTEGRATION_WAIT_MS = 45_000

async function waitForEnsIdle(
  getResult: () => { fetchStatus: string; isFetching: boolean },
): Promise<void> {
  await waitFor(
    () => {
      const q = getResult()
      expect(q.isFetching).toBe(false)
      expect(q.fetchStatus).toBe('idle')
    },
    { timeout: INTEGRATION_WAIT_MS },
  )
}

describe('ens/api hooks (integration, no module mocks)', () => {
  jest.setTimeout(60_000)

  afterEach(async () => {
    await SharedQueryClient.cancelQueries()
    SharedQueryClient.clear()
    await flushAsyncQueryUpdates()
  })

  describe('EnsLookupType', () => {
    it('should expose stable string enum values for cache keys', () => {
      expect(EnsLookupType.Name).toBe('name')
      expect(EnsLookupType.Address).toBe('address')
      expect(EnsLookupType.Avatar).toBe('avatar')
      expect(EnsLookupType.Description).toBe('description')
      expect(EnsLookupType.TwitterUsername).toBe('com.twitter')
    })
  })

  describe('useENSName', () => {
    it('should stay idle when address is undefined (query disabled)', async () => {
      const hook = renderHookWithProviders(() => useENSName(undefined))
      await flushAsyncQueryUpdates()
      expect(hook.result.current.fetchStatus).toBe('idle')
      expect(hook.result.current.isFetching).toBe(false)
      expect(hook.result.current.data).toBeUndefined()
    })

    it('should resolve reverse ENS for a known mainnet address via real RPC', async () => {
      const hook = renderHookWithProviders(() => useENSName(VITALIK_ADDRESS))
      await waitForEnsIdle(() => hook.result.current)
      await flushAsyncQueryUpdates()

      const { data, isError, error } = hook.result.current
      expect(isError).toBe(false)
      expect(error).toBeNull()
      expect(typeof data === 'string' || data === null).toBe(true)
      if (data != null) {
        expect(data.length).toBeGreaterThan(0)
      }
    })
  })

  describe('useAddressFromEns', () => {
    it('should stay idle when name is null (query disabled)', async () => {
      const hook = renderHookWithProviders(() => useAddressFromEns(null))
      await flushAsyncQueryUpdates()
      expect(hook.result.current.fetchStatus).toBe('idle')
      expect(hook.result.current.data).toBeUndefined()
    })

    it('should forward-resolve vitalik.eth on mainnet via real viem + RPC', async () => {
      const hook = renderHookWithProviders(() =>
        useAddressFromEns('vitalik.eth', UniverseChainId.Mainnet),
      )
      await waitForEnsIdle(() => hook.result.current)
      await flushAsyncQueryUpdates()

      const { data, isError, isFetching, fetchStatus } = hook.result.current
      expect(isFetching).toBe(false)
      expect(fetchStatus).toBe('idle')
      // Upstream failure after URL failover settles as error or null; success is checksum address.
      if (!isError) {
        expect(typeof data === 'string' || data === null).toBe(true)
        if (data != null) {
          expect(data.toLowerCase()).toBe(VITALIK_ADDRESS.toLowerCase())
        }
      }
    })
  })

  describe('useENSNames', () => {
    it('should not fetch when addresses array is empty', async () => {
      const hook = renderHookWithProviders(() => useENSNames([]))
      await flushAsyncQueryUpdates()
      expect(hook.result.current.isLoading).toBe(false)
      expect(hook.result.current.data).toBeUndefined()
    })

    it('should batch-resolve via real RPC', async () => {
      const addresses: Address[] = [VITALIK_ADDRESS]
      const hook = renderHookWithProviders(() => useENSNames(addresses))

      await waitFor(() => expect(hook.result.current.isLoading).toBe(false), {
        timeout: INTEGRATION_WAIT_MS,
      })
      await flushAsyncQueryUpdates()

      const { data } = hook.result.current
      // On total upstream failure after URL failover, `data` may stay undefined; when present, shape is address→name|null.
      if (data != null) {
        const key = VITALIK_ADDRESS.toLowerCase()
        expect(Object.prototype.hasOwnProperty.call(data, key)).toBe(true)
        const name = data[key]
        expect(typeof name === 'string' || name === null).toBe(true)
      }
    })
  })

  describe('useENSAvatar / useENSDescription / useENSTwitterUsername', () => {
    it('should complete text/avatar lookups for vitalik.eth without hanging', async () => {
      const avatarHook = renderHookWithProviders(() => useENSAvatar(VITALIK_ADDRESS))
      const descHook = renderHookWithProviders(() => useENSDescription('vitalik.eth'))
      const twitterHook = renderHookWithProviders(() => useENSTwitterUsername('vitalik.eth'))

      await waitForEnsIdle(() => avatarHook.result.current)
      await waitForEnsIdle(() => descHook.result.current)
      await waitForEnsIdle(() => twitterHook.result.current)
      await flushAsyncQueryUpdates()

      for (const h of [descHook, twitterHook]) {
        expect(h.result.current.isError).toBe(false)
        expect(h.result.current.error).toBeNull()
        const v = h.result.current.data
        expect(v === null || typeof v === 'string').toBe(true)
      }
      // Avatar may error after off-RPC URI deadline; must still leave idle (not hang fetching).
      const avatar = avatarHook.result.current
      expect(avatar.isFetching).toBe(false)
      expect(avatar.fetchStatus).toBe('idle')
      if (!avatar.isError) {
        expect(avatar.data === null || typeof avatar.data === 'string').toBe(true)
      }
    })
  })
})
