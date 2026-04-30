import { renderHook as renderHookBase } from '@testing-library/react'
import { type ReactNode } from 'react'
import {
  PermitAfterConnectControlProvider,
  usePermitAfterConnectControl,
} from 'hooks/permitAfterConnectControl'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'

async function renderHookWithFlush<Result, Props>(
  hook: (initialProps: Props) => Result,
  options?: Parameters<typeof renderHookBase<Result, Props>>[1],
) {
  const result = renderHookBase(hook, options)
  await flushProviderAsyncState()
  return result
}

describe('PermitAfterConnectControlProvider', () => {
  it('should provide autoStartPermitFlow to descendants', async () => {
    function wrapper({ children }: { children?: ReactNode }) {
      return (
        <PermitAfterConnectControlProvider autoStartPermitFlow={false}>{children}</PermitAfterConnectControlProvider>
      )
    }
    const { result } = await renderHookWithFlush(() => usePermitAfterConnectControl(), { wrapper })
    expect(result.current.autoStartPermitFlow).toBe(false)
  })

  it('should default to autoStartPermitFlow true without a provider', async () => {
    const { result } = await renderHookWithFlush(() => usePermitAfterConnectControl())
    expect(result.current.autoStartPermitFlow).toBe(true)
  })
})
