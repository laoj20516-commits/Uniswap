import { recordE2eIssue } from 'tracing/e2eTraceCollector'
import type { SearchHistoryDiagnosticSnapshot } from 'tracing/playwrightSearchHistoryDiagnostic.types'
import { decodeE2eJsonObjectFromPlaywright, mergeE2eJsonObjects } from 'utilities/src/e2e/jsonObject'
import type { E2eJsonObject, PlaywrightE2eIssueWireInput } from 'utilities/src/e2e/types'

function searchHistoryDiagnosticToE2eContext(
  diagnostic: SearchHistoryDiagnosticSnapshot,
): E2eJsonObject {
  return {
    persistKey: diagnostic.persistKey,
    tokenAddresses: diagnostic.tokenAddresses,
    resultCount: diagnostic.resultCount,
    rehydrated: diagnostic.rehydrated,
    persistedTokenAddresses: diagnostic.persistedTokenAddresses,
    persistedResultCount: diagnostic.persistedResultCount,
  } satisfies E2eJsonObject
}

/** App bundle: merge Playwright wire context with live search-history + stub diagnostics. */
function recordUniversalSearchE2eIssueFromWire(wire: PlaywrightE2eIssueWireInput): void {
  const stubHitsRaw = window.__playwrightE2eUniversalSearchStubHits__ ?? {}
  const diagnostic = window.__playwrightReadSearchHistoryDiagnostic__?.() ?? null
  const baseContext = wire.contextJson ? decodeE2eJsonObjectFromPlaywright(wire.contextJson) : undefined
  recordE2eIssue({
    severity: wire.severity,
    code: wire.code,
    message: wire.message,
    context: mergeE2eJsonObjects(
      baseContext,
      diagnostic ? searchHistoryDiagnosticToE2eContext(diagnostic) : undefined,
      {
        stubHits: {
          searchTokensWeb: Boolean(stubHitsRaw.SearchTokensWeb),
          recentlySearchedAssets: Boolean(stubHitsRaw.RecentlySearchedAssets),
        },
      },
    ),
  })
}

export function registerPlaywrightUniversalSearchE2eIssueOnWindow(): () => void {
  window.__playwrightRecordUniversalSearchE2eIssueFromWire__ = recordUniversalSearchE2eIssueFromWire
  return () => {
    delete window.__playwrightRecordUniversalSearchE2eIssueFromWire__
  }
}
