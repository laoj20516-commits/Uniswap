import { type ReactNode } from 'react'
import {
  PermitAfterConnectControlProvider,
  usePermitAfterConnectControl,
} from 'hooks/permitAfterConnectControl'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'
import { renderHook, type RenderHookUnitOptions } from 'test-utils/renderHookUnit'

async function renderHookWithFlush<Result, Props>(
  hook: (initialProps: Props) => Result,
  options?: RenderHookUnitOptions<Props>,
) {
  const result = renderHook(hook, options)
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
