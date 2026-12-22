import type { E2eJsonObject } from 'utilities/src/e2e/types'
import { isPlaywrightEnv } from 'utilities/src/environment'

export type LiquidityE2eDiagnosticEvent = {
  ts: number
  source: string
  detail?: E2eJsonObject
}

/** Keep enough multi-step (Permit2 → mint) probes so ConfirmTimeout can locate the stuck step. */
const LIQUIDITY_E2E_DIAGNOSTICS_MAX = 128

declare global {
  interface Window {
    __liquidityE2eDiagnostics?: LiquidityE2eDiagnosticEvent[]
  }
}

export function isLiquidityE2eDiagnosticsEnabled(): boolean {
  return isPlaywrightEnv()
}

/** Playwright-only: append liquidity saga events for E2E failure forensics (ring buffer). */
export function recordLiquidityE2eDiagnostic(source: string, detail?: E2eJsonObject): void {
  if (!isLiquidityE2eDiagnosticsEnabled() || typeof window === 'undefined') {
    return
  }
  const next = window.__liquidityE2eDiagnostics ?? []
  next.push({ ts: Date.now(), source, detail })
  if (next.length > LIQUIDITY_E2E_DIAGNOSTICS_MAX) {
    next.splice(0, next.length - LIQUIDITY_E2E_DIAGNOSTICS_MAX)
  }
  window.__liquidityE2eDiagnostics = next
}

export function readLiquidityE2eDiagnostics(): LiquidityE2eDiagnosticEvent[] {
  if (typeof window === 'undefined') {
    return []
  }
  return window.__liquidityE2eDiagnostics ?? []
}

export function clearLiquidityE2eDiagnostics(): void {
  if (typeof window === 'undefined') {
    return
  }
  window.__liquidityE2eDiagnostics = []
}
