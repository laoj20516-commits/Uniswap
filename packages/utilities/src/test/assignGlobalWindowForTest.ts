/** Minimal `window.location` stub for URL helpers in Jest. */
export type TestWindowLocationStub = {
  hostname: string
  host?: string
  protocol?: string
  origin?: string
}

/**
 * Jest / RN 测试里设置 `globalThis.window`：避免 `as Window` 与扩展 `Window` 类型冲突。
 * 仅用于测试。
 */
export function assignGlobalWindowForTest(windowLike: object): void {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    writable: true,
    value: windowLike,
  })
}

export function assignGlobalWindowLocationForTest(location: TestWindowLocationStub): void {
  assignGlobalWindowForTest({ location })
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
