'use strict'

const { URL, URLSearchParams } = require('url')

// React Native's Jest polyfill implements URLSearchParams without `.set` / full WHATWG behavior.
// FlashbotsRpcProvider and other code use `searchParams.set` at module scope; use Node's implementation.
globalThis.URL = URL
globalThis.URLSearchParams = URLSearchParams
