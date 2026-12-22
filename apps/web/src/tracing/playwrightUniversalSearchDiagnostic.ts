import type { UniversalSearchUiDiagnosticSnapshot } from 'tracing/playwrightUniversalSearchDiagnostic.types'

let latestUniversalSearchUiDiagnostic: UniversalSearchUiDiagnosticSnapshot | null = null

export function publishUniversalSearchUiDiagnostic(
  snapshot: UniversalSearchUiDiagnosticSnapshot,
): void {
  latestUniversalSearchUiDiagnostic = snapshot
}

function readUniversalSearchUiDiagnosticFromApp(): UniversalSearchUiDiagnosticSnapshot | null {
  return latestUniversalSearchUiDiagnostic
}

export function registerPlaywrightUniversalSearchDiagnosticOnWindow(): () => void {
  window.__playwrightReadUniversalSearchDiagnostic__ = readUniversalSearchUiDiagnosticFromApp
  return () => {
    delete window.__playwrightReadUniversalSearchDiagnostic__
  }
}
