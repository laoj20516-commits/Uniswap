import { Buffer } from 'buffer'
import { isNodeDevelopmentEnv } from 'utilities/src/environment/nodeProcessEnv'

declare global {
  interface Window {
    Buffer: typeof Buffer
  }
}

if (!window.__DEV__) {
  // Same NODE_ENV gate as interface `isDevEnv()`, via the light env helper (no platform split).
  window.__DEV__ = isNodeDevelopmentEnv()
}

if (!window.Buffer) {
  window.Buffer = Buffer
}
