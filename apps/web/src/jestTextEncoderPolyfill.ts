/**
 * Must evaluate before any `import 'viem'`: modules such as `jestLocalhostApiNocks` pull viem at load
 * time, and viem reads `globalThis.TextEncoder`. ESM hoists imports, so an inline `if` in
 * `setupTests.core` would run too late; this dedicated file stays the first application-side import.
 *
 * Prefer Node's WHATWG constructors from `util` / `stream/web` (same surfaces Chrome exposes) — do not
 * substitute Node's classic `stream.Readable` for `ReadableStream`.
 *
 * Assignments use a narrow cast only because TypeScript's DOM + `@types/node` declare parallel WHATWG
 * constructor types that are structurally the same at runtime.
 */
import { ReadableStream as NodeReadableStream } from 'stream/web'
import { TextDecoder as NodeTextDecoder, TextEncoder as NodeTextEncoder } from 'util'

if (typeof globalThis.TextEncoder === 'undefined') {
  globalThis.TextEncoder = NodeTextEncoder as typeof globalThis.TextEncoder
}
if (typeof globalThis.TextDecoder === 'undefined') {
  globalThis.TextDecoder = NodeTextDecoder as typeof globalThis.TextDecoder
}
if (typeof globalThis.ReadableStream === 'undefined') {
  globalThis.ReadableStream = NodeReadableStream as typeof globalThis.ReadableStream
}
