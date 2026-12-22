import 'polyfill-object.fromentries'

import { ResizeObserver } from '@juggle/resize-observer'
import flat from 'array.prototype.flat'
import flatMap from 'array.prototype.flatmap'
import { Buffer } from 'buffer'

flat.shim()
flatMap.shim()

// Window.Buffer type is now defined in types/global.d.ts
//
// SSR / Node / Jest `testEnvironment: "node"` / tooling may import this module without a browser `window`.
// Only patch globals when `window` exists (browser or jsdom).
if (typeof window !== 'undefined') {
  if (!window.__DEV__) {
    window.__DEV__ = process.env.NODE_ENV === 'development'
  }

  if (!window.Buffer) {
    window.Buffer = Buffer
  }

  if (!window.ResizeObserver) {
    window.ResizeObserver = ResizeObserver
  }
}
