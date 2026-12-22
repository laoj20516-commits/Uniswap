import type { RenderResult } from '@testing-library/react'
import type { ReactElement } from 'react'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'
import { render, renderHook, type TestRenderHookOptions, type TestRenderOptions } from 'test-utils/render'

/**
 * 与 `test-utils/render` 的 `render` 相同，随后 `await flushProviderAsyncState()`，
 * 让 **真实** `useCsrfToken` / wagmi / `useAsyncMemo` 等在断言前完成（不 mock `useCsrfToken`）。
 */
export async function renderAndFlush(
  ui: ReactElement,
  options?: TestRenderOptions,
): Promise<RenderResult> {
  const result = render(ui, options)
  await flushProviderAsyncState()
  return result
}

/**
 * 与 `renderHook` 相同 + `flushProviderAsyncState()`（真实 CSRF / provider 异步路径）。
 */
export async function renderHookAndFlush<Result, Props>(
  hook: (initialProps: Props) => Result,
  options?: TestRenderHookOptions<Props>,
) {
  const result = renderHook(hook, options)
  await flushProviderAsyncState()
  return result
}

