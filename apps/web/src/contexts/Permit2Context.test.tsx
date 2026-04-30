import { renderHook as renderHookBase } from '@testing-library/react'
import type { ReactNode } from 'react'
import {
  isPermit2MissingProviderError,
  Permit2MissingProviderError,
  usePermit2Context,
} from 'contexts/Permit2Context'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'

function FragmentWrapper({ children }: { children: ReactNode }) {
  return <>{children}</>
}

async function renderHookWithFlush<Result, Props>(
  hook: (initialProps: Props) => Result,
  options?: Parameters<typeof renderHookBase<Result, Props>>[1],
) {
  const result = renderHookBase(hook, options)
  await flushProviderAsyncState()
  return result
}

describe('usePermit2Context', () => {
  let consoleErrorSpy: jest.SpyInstance

  beforeEach(() => {
    // React logs render-phase throws; jest-fail-on-console treats that as a failure unless mocked.
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    consoleErrorSpy.mockRestore()
  })

  it('should throw Permit2MissingProviderError when used outside Permit2Provider', async () => {
    await expect(
      renderHookWithFlush(() => usePermit2Context(), { wrapper: FragmentWrapper }),
    ).rejects.toThrow(Permit2MissingProviderError)
  })
})

describe('isPermit2MissingProviderError', () => {
  it('should return true for Permit2MissingProviderError', () => {
    expect(isPermit2MissingProviderError(new Permit2MissingProviderError())).toBe(true)
  })

  it('should return false for other errors', () => {
    expect(isPermit2MissingProviderError(new Error('x'))).toBe(false)
  })
})

