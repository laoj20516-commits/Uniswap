import { RuntimeLoader } from '@rive-app/react-canvas'
import { useEffect } from 'react'
import { isDevEnv, isTestEnv } from 'utilities/src/environment/env'

/**
 * Bind a bundled same-origin Rive WASM URL.
 * Exported promise lets app entry await this once before first render, avoiding a race where
 * `useRive` runs first and falls back to unpkg/jsdelivr (then hits CSP/network failures).
 */
export const riveWasmReady: Promise<void> = isTestEnv()
  ? Promise.resolve()
  : import('@rive-app/canvas/rive.wasm')
      .then((wasmModule: { default: string }) => {
        if (wasmModule?.default) {
          RuntimeLoader.setWasmUrl(wasmModule.default)
        }
      })
      .catch((err: unknown) => {
        if (isDevEnv()) {
          // eslint-disable-next-line no-console
          console.warn('[Rive] Failed to resolve bundled wasm URL; runtime may fallback to CDN.', err)
        }
      })

export default function SetupRiveComponent() {
  useEffect(() => {
    return undefined
  }, [])

  return null
}
