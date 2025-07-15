/**
 * requestIdleCallback polyfill
 * 确保使用标准的 DOM 类型定义
 */
if (typeof window !== 'undefined' && !('requestIdleCallback' in window)) {
  const scheduling = true // 用于跟踪调度状态

  const makeIdleDeadline = (startTime: number): IdleDeadline => {
    return {
      didTimeout: false,
      timeRemaining() {
        return Math.max(0, 50 - (Date.now() - startTime))
      },
    }
  }

  const requestIdleCallbackPolyfill = (
    callback: (deadline: IdleDeadline) => void,
    options?: { timeout?: number },
  ) => {
    const startTime = Date.now()
    const timeoutId = setTimeout(() => {
      if (scheduling) {
        callback(makeIdleDeadline(startTime))
      }
    }, options?.timeout ?? 1)

    return Number(timeoutId) // 确保返回数字类型
  }

  const cancelIdleCallbackPolyfill = (handle: number) => {
    clearTimeout(handle)
  }

  // 使用 Object.defineProperty 来设置属性
  Object.defineProperties(window, {
    requestIdleCallback: {
      value: requestIdleCallbackPolyfill,
      configurable: true,
      writable: true,
    },
    cancelIdleCallback: {
      value: cancelIdleCallbackPolyfill,
      configurable: true,
      writable: true,
    },
  })
}
