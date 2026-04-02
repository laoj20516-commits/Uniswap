import { act } from '@testing-library/react'

/**
 * `WithProviders` 子树里可能有 `useAsyncMemo`、wagmi query 等：Promise / 微任务里 `setState` 会晚于首次 `render` 的 `act`。
 * `jest-fail-on-console` 会把 React「未包在 act 里」的警告当成 `console.error`。
 * 在断言前调用本函数，在 `act` 内留出足够宏任务窗口（仅 `0 / setImmediate` 仍可能不稳定）。
 */
export async function flushProviderAsyncState(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await new Promise<void>((r) => setTimeout(r, 0))
    if (typeof setImmediate === 'function') {
      await new Promise<void>((r) => setImmediate(r))
    }
    await new Promise<void>((r) => setTimeout(r, 200))
  })
}
