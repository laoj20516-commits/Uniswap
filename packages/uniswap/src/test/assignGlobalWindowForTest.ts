/**
 * Jest / RN 测试里设置 `globalThis.window`：避免把部分 stub 写成 `as Window` 时与
 * `Window & typeof globalThis` 等宽类型冲突（与根 `index.d.ts` / `utilities` 的 `Window` 扩展并存）。
 *
 * 仅用于测试；不要在生产代码中调用。
 */
export function assignGlobalWindowForTest(windowLike: object): void {
  const globalWithWindow = globalThis as unknown as { window: Window }
  globalWithWindow.window = windowLike as unknown as Window
}

export function clearGlobalWindowForTest(): void {
  Reflect.deleteProperty(globalThis, 'window')
}

export function restoreGlobalWindowAfterTest(originalWindow: Window | undefined): void {
  if (originalWindow === undefined) {
    clearGlobalWindowForTest()
  } else {
    assignGlobalWindowForTest(originalWindow)
  }
}
