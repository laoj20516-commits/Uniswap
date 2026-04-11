import type { RenderResult } from '@testing-library/react'
import type { ReactElement } from 'react'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'
import { render, renderHook, type TestRenderHookOptions, type TestRenderOptions } from 'test-utils/render'

/**
 * Same as {@link render} from `test-utils/render`, then {@link flushProviderAsyncState} so async
 * wagmi / `useAsyncMemo` updates settle before assertions. Prefer this over widening
 * `jest-fail-on-console` when a suite should stay strict.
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
 * Same as {@link renderHook} from `test-utils/render`, then {@link flushProviderAsyncState}.
 * Apollo macrotasks are also flushed per test via `test-utils/render`'s Jest `afterEach`; this helper adds
 * the longer wagmi / `useAsyncMemo` window from {@link flushProviderAsyncState}.
 */
export async function renderHookAndFlush<Result, Props>(
  hook: (initialProps: Props) => Result,
  options?: TestRenderHookOptions<Props>,
) {
  const result = renderHook(hook, options)
  await flushProviderAsyncState()
  return result
}

