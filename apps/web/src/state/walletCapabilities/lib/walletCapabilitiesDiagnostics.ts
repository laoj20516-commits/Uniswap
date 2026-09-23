import { GetCapabilitiesStatus } from 'state/walletCapabilities/types'
import type { GetCapabilitiesResult } from 'state/walletCapabilities/lib/types'
import { recordE2eIssue } from 'tracing/e2eTraceCollector'
import { WALLET_CAPABILITIES_E2E_ISSUE_CODES } from 'utilities/src/e2e/swapForensics'
import type { E2eJsonObject } from 'utilities/src/e2e/types'
import { isPlaywrightEnv } from 'utilities/src/environment/env'

export type WalletCapabilitiesDiagnosticSnapshot = {
  capturedAt: number
  getCapabilitiesStatus: GetCapabilitiesStatus
  atomicSupportedChainIds: string[]
  chainCount: number
  lastOutcome: 'supported' | 'unsupported' | 'timeout' | 'error' | 'unknown'
  lastError?: string
  durationMs?: number
}

declare global {
  interface Window {
    __playwrightReadWalletCapabilitiesDiagnostic__?: () => WalletCapabilitiesDiagnosticSnapshot | null
  }
}

let latestSnapshot: WalletCapabilitiesDiagnosticSnapshot | null = null

function isDiagnosticsEnabled(): boolean {
  return isPlaywrightEnv() || process.env.REACT_APP_PLAYWRIGHT_E2E === '1'
}

export function buildWalletCapabilitiesDiagnosticE2eContext(
  snapshot: WalletCapabilitiesDiagnosticSnapshot,
): E2eJsonObject {
  return {
    capturedAt: snapshot.capturedAt,
    getCapabilitiesStatus: snapshot.getCapabilitiesStatus,
    atomicSupportedChainIds: snapshot.atomicSupportedChainIds,
    chainCount: snapshot.chainCount,
    lastOutcome: snapshot.lastOutcome,
    ...(snapshot.lastError !== undefined ? { lastError: snapshot.lastError } : {}),
    ...(snapshot.durationMs !== undefined ? { durationMs: snapshot.durationMs } : {}),
  } satisfies E2eJsonObject
}

function publish(snapshot: WalletCapabilitiesDiagnosticSnapshot): void {
  latestSnapshot = snapshot
  if (typeof window !== 'undefined') {
    window.__playwrightReadWalletCapabilitiesDiagnostic__ = () => latestSnapshot
  }
}

export function readWalletCapabilitiesDiagnostic(): WalletCapabilitiesDiagnosticSnapshot | null {
  return latestSnapshot
}

/** Publish + diary when capabilities settle Supported (EIP-5792 path can select `/v1/swap_5792`). */
export function publishWalletCapabilitiesSupported(input: {
  byChain: GetCapabilitiesResult
  durationMs?: number
  atomicSupportedChainIds: string[]
}): void {
  const snapshot: WalletCapabilitiesDiagnosticSnapshot = {
    capturedAt: Date.now(),
    getCapabilitiesStatus: GetCapabilitiesStatus.Supported,
    atomicSupportedChainIds: input.atomicSupportedChainIds,
    chainCount: Object.keys(input.byChain).length,
    lastOutcome: 'supported',
    ...(input.durationMs !== undefined ? { durationMs: input.durationMs } : {}),
  }
  publish(snapshot)
  if (!isDiagnosticsEnabled()) {
    return
  }
  recordE2eIssue({
    severity: 'warn',
    code: WALLET_CAPABILITIES_E2E_ISSUE_CODES.SETTLED_SUPPORTED,
    message: 'wallet_getCapabilities settled Supported',
    context: buildWalletCapabilitiesDiagnosticE2eContext(snapshot),
  })
}

/** Publish + diary when capabilities settle Unsupported / null (legacy `/v1/swap`). */
export function publishWalletCapabilitiesUnsupported(input: {
  reason: 'unsupported' | 'timeout' | 'error'
  durationMs?: number
  lastError?: string
}): void {
  const snapshot: WalletCapabilitiesDiagnosticSnapshot = {
    capturedAt: Date.now(),
    getCapabilitiesStatus: GetCapabilitiesStatus.Unsupported,
    atomicSupportedChainIds: [],
    chainCount: 0,
    lastOutcome: input.reason,
    ...(input.lastError !== undefined ? { lastError: input.lastError } : {}),
    ...(input.durationMs !== undefined ? { durationMs: input.durationMs } : {}),
  }
  publish(snapshot)
  if (!isDiagnosticsEnabled()) {
    return
  }
  const code =
    input.reason === 'timeout'
      ? WALLET_CAPABILITIES_E2E_ISSUE_CODES.TIMEOUT
      : input.reason === 'error'
        ? WALLET_CAPABILITIES_E2E_ISSUE_CODES.FETCH_ERROR
        : WALLET_CAPABILITIES_E2E_ISSUE_CODES.SETTLED_UNSUPPORTED
  recordE2eIssue({
    severity: input.reason === 'timeout' || input.reason === 'error' ? 'error' : 'warn',
    code,
    message: `wallet_getCapabilities settled ${input.reason}`,
    context: buildWalletCapabilitiesDiagnosticE2eContext(snapshot),
  })
}

export function publishWalletCapabilitiesUnknownReset(): void {
  const snapshot: WalletCapabilitiesDiagnosticSnapshot = {
    capturedAt: Date.now(),
    getCapabilitiesStatus: GetCapabilitiesStatus.Unknown,
    atomicSupportedChainIds: [],
    chainCount: 0,
    lastOutcome: 'unknown',
  }
  publish(snapshot)
}
