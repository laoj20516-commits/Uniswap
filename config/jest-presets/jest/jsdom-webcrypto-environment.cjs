/* eslint-env node */
const { webcrypto } = require('node:crypto')
const { TextDecoder, TextEncoder } = require('node:util')
const JSDOMEnvironment = require('jest-environment-jsdom').default

/**
 * jsdom implements `crypto.getRandomValues` / `crypto.randomUUID` but **not** `crypto.subtle`, so every
 * production WebCrypto path (Scantastic RSA-OAEP-SHA256, Keyring AES-GCM/PBKDF2) is unreachable under a
 * plain `testEnvironment: 'jsdom'`. Stubbing `subtle` per test file would assert against the stub instead
 * of the algorithms Chrome actually runs, so install Node's WHATWG `SubtleCrypto` — the same spec surface
 * the browser exposes — for the whole environment.
 *
 * jsdom additionally creates `ArrayBuffer` / typed arrays inside the test vm context, while Node's
 * WebCrypto and jsdom's own webidl conversions brand-check against the Node realm intrinsics. Passing a
 * test-realm buffer therefore fails with "3rd argument is not instance of ArrayBuffer, Buffer,
 * TypedArray, or DataView". Aligning the binary intrinsics (plus `TextEncoder` / `TextDecoder`, which the
 * shared setup already borrows from `node:util`) keeps one realm for encode → encrypt → decrypt → decode.
 */
const BINARY_INTRINSICS = [
  ArrayBuffer,
  DataView,
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
  BigInt64Array,
  BigUint64Array,
]

class JsdomWebCryptoEnvironment extends JSDOMEnvironment {
  constructor(config, context) {
    super(config, context)

    const testGlobal = this.global

    for (const intrinsic of BINARY_INTRINSICS) {
      testGlobal[intrinsic.name] = intrinsic
    }
    testGlobal.TextEncoder = TextEncoder
    testGlobal.TextDecoder = TextDecoder

    // jsdom defines `crypto` as a non-writable accessor on the window; redefine it so the standards
    // surface (including `subtle`) comes from a single implementation.
    Object.defineProperty(testGlobal, 'crypto', {
      configurable: true,
      enumerable: true,
      writable: true,
      value: webcrypto,
    })
  }
}

module.exports = JsdomWebCryptoEnvironment
module.exports.TestEnvironment = JsdomWebCryptoEnvironment
