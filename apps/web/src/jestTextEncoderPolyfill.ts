/**
 * 必须在任何 `import 'viem'` 之前执行：`jestLocalhostApiNocks` 等模块会在加载时拉取 viem，而 viem 依赖 `globalThis.TextEncoder`。
 * ESM 会提升 import，故不能仅在 `setupTests.core` 中间写 `if`；单独文件保证先于其它应用侧 import 求值。
 */
import { Readable } from 'stream'
import { TextDecoder, TextEncoder } from 'util'

if (typeof globalThis.TextEncoder === 'undefined') {
  globalThis.ReadableStream = Readable as unknown as typeof globalThis.ReadableStream
  globalThis.TextEncoder = TextEncoder as any
  globalThis.TextDecoder = TextDecoder as any
}
