import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useFilteredRecipientSections } from 'wallet/src/components/RecipientSearch/hooks'
import { act, renderHook } from 'wallet/src/test/test-utils'

jest.mock('uniswap/src/features/ens/useENS', () => ({
  useENS: jest.fn(() => ({
    loading: false,
    address: undefined,
    name: null,
  })),
}))

jest.mock('uniswap/src/features/unitags/hooks', () => {
  const actual = jest.requireActual<typeof import('uniswap/src/features/unitags/hooks')>(
    'uniswap/src/features/unitags/hooks',
  )
  return {
    ...actual,
    useUnitagByName: jest.fn(() => ({ loading: false, unitag: undefined })),
  }
})

describe('useFilteredRecipientSections', () => {
  const debounceMs = 60

  beforeEach(() => {
    jest.useFakeTimers({ advanceTimers: true })
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('should report loading while raw search pattern is ahead of debounced pattern', () => {
    const { result, rerender } = renderHook(
      (pattern: string, delay: number) =>
        useFilteredRecipientSections(pattern, delay, UniverseChainId.Mainnet),
      {
        initialProps: ['', debounceMs] as [string, number],
        preloadedState: {},
      },
    )

    expect(result.current.loading).toBe(false)

    act(() => {
      rerender(['x', debounceMs])
    })

    expect(result.current.loading).toBe(true)

    act(() => {
      jest.advanceTimersByTime(debounceMs + 5)
    })

    expect(result.current.loading).toBe(false)
  })

  it('should clear debounce mismatch immediately when pattern is cleared', () => {
    const { result, rerender } = renderHook(
      (pattern: string, delay: number) =>
        useFilteredRecipientSections(pattern, delay, UniverseChainId.Mainnet),
      {
        initialProps: ['', debounceMs] as [string, number],
        preloadedState: {},
      },
    )

    act(() => {
      rerender(['typed', debounceMs])
    })
    expect(result.current.loading).toBe(true)

    act(() => {
      rerender(['', debounceMs])
    })

    expect(result.current.loading).toBe(false)
  })
})
