/* eslint-env node */
// Required before shared setup loads cross-fetch (whatwg-url needs TextEncoder)
if (typeof global.TextEncoder === 'undefined') {
  const { TextEncoder, TextDecoder } = require('util')
  global.TextEncoder = TextEncoder
  global.TextDecoder = TextDecoder
}
