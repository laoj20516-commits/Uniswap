/**
 * jsdom（以及部分 Jest 环境）不提供全局 `Path2D`；`@rive-app/canvas` 等在解码 `.riv` / WASM↔JS 绑定时会引用它。
 * 缺失时常见表现是 Rive 泛化报错「Problem loading file; may be corrupt!」，实为 `ReferenceError: Path2D is not defined`。
 *
 * 在对应包的 `setupFilesAfterEnv` 里、且已有 `window` 时调用一次即可（幂等）：
 * - Web：`apps/web/src/setupTests.core.ts` 已接入。
 * - Extension / Mobile / 其它 jsdom 或混合环境：按需 `import { installJestPath2dPolyfill } from 'utilities/src/test/jestPath2dPolyfill'` 后调用。
 */
export function installJestPath2dPolyfill(): void {
  if (typeof Path2D !== 'undefined') {
    return
  }

  const noop = (): void => {}

  class Path2DPolyfill {
    constructor(_path?: Path2D | string) {
      // Rive / 绑定可能 `new Path2D()` 或传入另一 Path2D；桩无需保留路径数据。
    }

    addPath = noop
    closePath = noop
    moveTo = noop
    lineTo = noop
    bezierCurveTo = noop
    quadraticCurveTo = noop
    rect = noop
    roundRect = noop
    arc = noop
    arcTo = noop
    ellipse = noop
  }

  const Path2DCtor = Path2DPolyfill as unknown as typeof Path2D
  globalThis.Path2D = Path2DCtor
  if (typeof window !== 'undefined') {
    window.Path2D = Path2DCtor as unknown as typeof window.Path2D
  }
}
