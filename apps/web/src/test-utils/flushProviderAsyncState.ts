import { act } from '@testing-library/react'

async function drainMicrotasks(rounds: number): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await Promise.resolve()
  }
}

/**
 * 在 **不 mock `useCsrfToken`** 的前提下，让挂载 `AppTestProviders` 后触发的真实异步更新在 `act` 内落地：
 *
 * - `ConnectionProvider` → `usePermitAfterConnect` → **`useCsrfToken`** → `getCsrfToken`（axios；Jest 里由
 *   `installPersistentLocalhostApiNocks` 拦截 `/api/.../csrf-token`，走真实模块路径）
 * - wagmi / react-query / `useAsyncMemo` 等尾部微任务
 *
 * 做法：在 `act(async () => …)` 内多轮排空微任务 + `setTimeout(0)` / `setImmediate`，再短尾缓冲（替代单靠长 `setTimeout(200)`）。
 * 断言前请用 {@link renderAndFlush} / {@link renderHookAndFlush}，勿对 hook 做全局 stub。
 */
export async function flushProviderAsyncState(): Promise<void> {
  await act(async () => {
    await drainMicrotasks(12)
    await new Promise<void>((r) => setTimeout(r, 0))
    if (typeof setImmediate === 'function') {
      await new Promise<void>((r) => setImmediate(r))
    }
    await drainMicrotasks(12)
    await new Promise<void>((r) => setTimeout(r, 0))
    await drainMicrotasks(8)
    // CI / 慢机：极少数仍挂在队列里的更新（勿用全局 mock 掩盖）
    await new Promise<void>((r) => setTimeout(r, 50))
  })
}
