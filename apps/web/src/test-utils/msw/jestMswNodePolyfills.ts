/**
 * MSW / `@mswjs/interceptors` fetch path expects Web Streams globals; jsdom Jest 环境默认不带 `TransformStream`。
 */
import { TransformStream } from 'node:stream/web'

if (typeof globalThis.TransformStream === 'undefined') {
  // Node `stream/web` 与 DOM lib 的 `TransformStream` 类型不完全一致；运行时兼容即可。
  Object.assign(globalThis, { TransformStream })
}
