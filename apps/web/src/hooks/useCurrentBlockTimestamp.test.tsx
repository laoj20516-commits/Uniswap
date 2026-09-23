import useCurrentBlockTimestamp, {
  useCurrentBlockTimestampQuery,
} from 'hooks/useCurrentBlockTimestamp'
import { JEST_STUB_INTERFACE_MULTICALL_BLOCK_TIMESTAMP_SEC } from 'test-utils/jestLocalhostApiNocks'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { waitFor } from '@testing-library/react'

/**
 * No `jest.mock('wagmi')` / `jest.mock('useReadContract')`: RPC is satisfied by
 * `installPersistentLocalhostApiNocks` → `eth_call` stubs for Interface Multicall
 * `getCurrentBlockTimestamp` (see `jestLocalhostApiNocks.ts`).
 *
 * Production hook must pass `chainId` into `useReadContract` (Mainnet fallback when
 * disconnected) so the read does not hang waiting on an active wallet chain.
 */
describe('useCurrentBlockTimestamp', () => {
  it('useCurrentBlockTimestampQuery returns stubbed timestamp and isError false', async () => {
    const { result } = await renderHookAndFlush(() =>
      useCurrentBlockTimestampQuery({ refetchInterval: false }),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(false)
      expect(result.current.data).toBe(JEST_STUB_INTERFACE_MULTICALL_BLOCK_TIMESTAMP_SEC)
    })
  })

  it('useCurrentBlockTimestamp matches query data', async () => {
    // One provider tree — both hooks share the same wagmi read (scalar is `.data`).
    const { result } = await renderHookAndFlush(() => ({
      query: useCurrentBlockTimestampQuery({ refetchInterval: false }),
      scalar: useCurrentBlockTimestamp({ refetchInterval: false }),
    }))

    await waitFor(() => {
      expect(result.current.query.data).toBe(JEST_STUB_INTERFACE_MULTICALL_BLOCK_TIMESTAMP_SEC)
      expect(result.current.scalar).toBe(JEST_STUB_INTERFACE_MULTICALL_BLOCK_TIMESTAMP_SEC)
      expect(result.current.scalar).toBe(result.current.query.data)
    })
  })
})
