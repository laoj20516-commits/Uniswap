import type { E2eJsonObject } from 'utilities/src/e2e/types'
import { isPlaywrightEnv } from 'utilities/src/environment'

export type SwapE2eDiagnosticEvent = {
  ts: number
  source: string
  detail?: E2eJsonObject
}

declare global {
  interface Window {
    __swapE2eDiagnostics?: SwapE2eDiagnosticEvent[]
  }
}

export function isSwapE2eDiagnosticsEnabled(): boolean {
  return isPlaywrightEnv()
}

/** Playwright-only: append swap pipeline events for E2E failure messages. */
export function recordSwapE2eDiagnostic(source: string, detail?: E2eJsonObject): void {
  if (!isSwapE2eDiagnosticsEnabled() || typeof window === 'undefined') {
    return
  }
  window.__swapE2eDiagnostics = window.__swapE2eDiagnostics ?? []
  window.__swapE2eDiagnostics.push({ ts: Date.now(), source, detail })
}

export function readSwapE2eDiagnostics(): SwapE2eDiagnosticEvent[] {
  if (typeof window === 'undefined') {
    return []
  }
  return window.__swapE2eDiagnostics ?? []
}

export function clearSwapE2eDiagnostics(): void {
  if (typeof window === 'undefined') {
    return
  }
  window.__swapE2eDiagnostics = []
}
