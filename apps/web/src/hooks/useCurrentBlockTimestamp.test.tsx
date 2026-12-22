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
    const query = await renderHookAndFlush(() => useCurrentBlockTimestampQuery({ refetchInterval: false }))
    const scalar = await renderHookAndFlush(() => useCurrentBlockTimestamp({ refetchInterval: false }))

    await waitFor(() => {
      expect(query.result.current.data).toBe(JEST_STUB_INTERFACE_MULTICALL_BLOCK_TIMESTAMP_SEC)
      expect(scalar.result.current).toBe(JEST_STUB_INTERFACE_MULTICALL_BLOCK_TIMESTAMP_SEC)
      expect(scalar.result.current).toBe(query.result.current.data)
    })
  })
})
