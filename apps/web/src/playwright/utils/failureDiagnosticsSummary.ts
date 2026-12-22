import type { E2eJsonObject } from 'utilities/src/e2e/types'

export type GraphqlRevalidateSummary =
  | { kind: 'ok'; ok: true }
  | { kind: 'failed'; ok: false }
  | { kind: 'skipped'; ok: null; reason: 'revalidation_absent' }
  | { kind: 'unavailable'; ok: null; reason: 'config_diagnostics_missing' }

export type E2eReadyProbeSummary =
  | { kind: 'http'; status: number }
  | { kind: 'probe_error'; status: 0; body: string }
  | { kind: 'missing' }

/** Pure helper: interpret config diagnostics revalidation for console/report (no false negatives). */
export function summarizeGraphqlRevalidate(configDiagnostics: E2eJsonObject | null): GraphqlRevalidateSummary {
  if (!configDiagnostics || typeof configDiagnostics !== 'object') {
    return { kind: 'unavailable', ok: null, reason: 'config_diagnostics_missing' }
  }
  if (!('revalidation' in configDiagnostics) || configDiagnostics.revalidation == null) {
    return { kind: 'skipped', ok: null, reason: 'revalidation_absent' }
  }
  const revalidation = configDiagnostics.revalidation
  if (typeof revalidation === 'object' && revalidation !== null && 'ok' in revalidation) {
    return revalidation.ok === true ? { kind: 'ok', ok: true } : { kind: 'failed', ok: false }
  }
  return { kind: 'skipped', ok: null, reason: 'revalidation_absent' }
}

/** Pure helper: distinguish HTTP status from fetch/probe failures (status 0). */
export function summarizeE2eReadyProbe(
  e2eReady: { status: number; body: string } | null,
): E2eReadyProbeSummary {
  if (!e2eReady) {
    return { kind: 'missing' }
  }
  if (e2eReady.status === 0) {
    return { kind: 'probe_error', status: 0, body: e2eReady.body }
  }
  return { kind: 'http', status: e2eReady.status }
}
