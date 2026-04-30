import { RuntimeLoader } from '@rive-app/react-canvas'
import { useEffect } from 'react'

function isJestWorker(): boolean {
  return typeof process !== 'undefined' && process.env.JEST_WORKER_ID !== undefined
}

/**
 * Bind a bundled same-origin Rive WASM URL.
 * Exported promise lets app entry await this once before first render, avoiding a race where
 * `useRive` runs first and falls back to unpkg/jsdelivr (then hits CSP/network failures).
 */
export const riveWasmReady: Promise<void> = isJestWorker()
  ? Promise.resolve()
  : import('@rive-app/canvas/rive.wasm')
      .then((wasmModule: { default: string }) => {
        if (wasmModule?.default) {
          RuntimeLoader.setWasmUrl(wasmModule.default)
        }
      })
      .catch((err: unknown) => {
        if (process.env.NODE_ENV === 'development') {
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
