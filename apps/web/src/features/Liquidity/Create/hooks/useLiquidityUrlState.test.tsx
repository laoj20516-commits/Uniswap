import { renderHook, waitFor } from 'test-utils/renderHookUnit'
import {
  parseLiquidityHookParam,
  useSyncHookToUrl,
} from 'features/Liquidity/Create/hooks/useLiquidityUrlState'
import type { ReactNode } from 'react'
import { MemoryRouter, useSearchParams } from 'react-router-dom'
import { getValidAddress } from 'uniswap/src/utils/addresses'

const VALID = '0x1234567890123456789012345678901234567890'
const CHECKSUMMED = getValidAddress(VALID, true, false) ?? VALID

function createWrapper(initialEntry: string) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <MemoryRouter initialEntries={[initialEntry]}>{children}</MemoryRouter>
  }
}

function useSyncAndRead(hook?: string) {
  useSyncHookToUrl(hook)
  const [params] = useSearchParams()
  return params.get('hook')
}

describe('parseLiquidityHookParam', () => {
  it('should checksum a valid hook address', () => {
    expect(parseLiquidityHookParam(VALID.toLowerCase())).toBe(CHECKSUMMED)
  })

  it('should return undefined for an invalid hook address', () => {
    expect(parseLiquidityHookParam('not-an-address')).toBeUndefined()
    expect(parseLiquidityHookParam('')).toBeUndefined()
    expect(parseLiquidityHookParam(null)).toBeUndefined()
  })
})

describe('useSyncHookToUrl', () => {
  it('should write a checksummed hook into the URL', async () => {
    const { result } = renderHook(() => useSyncAndRead(VALID.toLowerCase()), {
      wrapper: createWrapper('/positions/create/v4'),
    })

    await waitFor(() => {
      expect(result.current).toBe(CHECKSUMMED)
    })
  })

  it('should replace a lowercase URL hook with the checksummed form', async () => {
    const { result } = renderHook(() => useSyncAndRead(VALID), {
      wrapper: createWrapper(`/positions/create/v4?hook=${VALID.toLowerCase()}`),
    })

    await waitFor(() => {
      expect(result.current).toBe(CHECKSUMMED)
    })
  })

  it('should remove hook from the URL when the hook is cleared', async () => {
    const { result, rerender } = renderHook<string | null, { hook?: string }>(
      ({ hook }: { hook?: string }) => useSyncAndRead(hook),
      {
        wrapper: createWrapper(`/positions/create/v4?hook=${CHECKSUMMED}`),
        initialProps: { hook: CHECKSUMMED },
      },
    )

    await waitFor(() => {
      expect(result.current).toBe(CHECKSUMMED)
    })

    rerender({ hook: undefined })

    await waitFor(() => {
      expect(result.current).toBeNull()
    })
  })

  it('should strip an invalid hook param from the URL', async () => {
    const { result } = renderHook(() => useSyncAndRead(undefined), {
      wrapper: createWrapper('/positions/create/v4?hook=not-an-address'),
    })

    await waitFor(() => {
      expect(result.current).toBeNull()
    })
  })
})
