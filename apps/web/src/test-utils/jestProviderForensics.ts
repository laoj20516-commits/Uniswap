/**
 * Stable Jest provider-pollution issue codes (same pattern as utilities/e2e/graphqlForensics).
 * Classify recorded CI evidence — do not mock `console.error` to "reproduce" leaks.
 */

export const JestProviderForensicsCode = {
  /** AppTestProviders + autoStartPermitFlow → ConnectionProvider → usePermitAfterConnect → useAsyncMemo fingerprint resolves outside act. */
  AsyncMemoPermitFingerprintActLeak: 'JEST_ASYNC_MEMO_PERMIT_FINGERPRINT_ACT_LEAK',
  /** Isolated renderHook (no ConnectionProvider) — SUT-only useAsyncMemo, no cross-tree setState. */
  AsyncMemoIsolatedNoActLeak: 'JEST_ASYNC_MEMO_ISOLATED_NO_ACT_LEAK',
  /** React act warning on ConnectionProvider without a fingerprint / useAsyncMemo frame in the stack. */
  ConnectionProviderActLeak: 'JEST_CONNECTION_PROVIDER_ACT_LEAK',
} as const

export type JestProviderForensicsCode =
  (typeof JestProviderForensicsCode)[keyof typeof JestProviderForensicsCode]

export type JestHarnessRecommendation = 'renderHookUnit' | 'renderHookAndFlush' | 'renderAndFlush'

/**
 * Recorded from `useAsyncMemo.test.ts` failure after `autoStartPermitFlow` production parity
 * (terminal 812841, jest-fail-on-console flush).
 */
export const RECORDED_ASYNC_MEMO_ACT_LEAK_MESSAGE =
  'Warning: An update to ConnectionProvider inside a test was not wrapped in act(...).'

export const RECORDED_ASYNC_MEMO_ACT_LEAK_STACK = `
${RECORDED_ASYNC_MEMO_ACT_LEAK_MESSAGE}
at children (src/hooks/connectionProvider.tsx:96:38)
at children (src/hooks/permitAfterConnectControl.tsx:20:3)
at setState (src/hooks/useAsyncMemo.ts:74:11)
at children (src/test-utils/appTestProviders.tsx:203:3)
at children (src/test-utils/render.tsx:91:22)
`.trim()

export type JestActWarningEvidence = {
  message: string
  stack?: string
}

export function findReactActWarnings(
  consoleErrorMock: jest.Mock,
): Array<{ message: string; mentionsConnectionProvider: boolean }> {
  return consoleErrorMock.mock.calls
    .map((call) => String(call[0] ?? ''))
    .filter((message) => message.includes('not wrapped in act'))
    .map((message) => ({
      message,
      mentionsConnectionProvider: message.includes('ConnectionProvider'),
    }))
}

export function resolveJestProviderForensicsCode(
  evidence: JestActWarningEvidence,
): JestProviderForensicsCode | null {
  const haystack = `${evidence.message}\n${evidence.stack ?? ''}`
  if (!haystack.includes('not wrapped in act')) {
    return null
  }
  if (
    haystack.includes('ConnectionProvider') &&
    haystack.includes('useAsyncMemo.ts') &&
    haystack.includes('permitAfterConnectControl')
  ) {
    return JestProviderForensicsCode.AsyncMemoPermitFingerprintActLeak
  }
  if (haystack.includes('ConnectionProvider')) {
    return JestProviderForensicsCode.ConnectionProviderActLeak
  }
  return null
}

export function recommendJestHarnessForForensicsCode(
  code: JestProviderForensicsCode,
): JestHarnessRecommendation {
  switch (code) {
    case JestProviderForensicsCode.AsyncMemoIsolatedNoActLeak:
      return 'renderHookUnit'
    case JestProviderForensicsCode.AsyncMemoPermitFingerprintActLeak:
    case JestProviderForensicsCode.ConnectionProviderActLeak:
      return 'renderHookAndFlush'
    default: {
      const _exhaustive: never = code
      return _exhaustive
    }
  }
}

export type JestProviderDiagnosticSummary = {
  actLeakCode: JestProviderForensicsCode | null
  recommendedHarness: JestHarnessRecommendation | null
  mentionsUseAsyncMemoSetState: boolean
  mentionsPermitAfterConnectControl: boolean
}

export function summarizeJestProviderActLeak(
  evidence: JestActWarningEvidence,
): JestProviderDiagnosticSummary {
  const haystack = `${evidence.message}\n${evidence.stack ?? ''}`
  const actLeakCode = resolveJestProviderForensicsCode(evidence)
  return {
    actLeakCode,
    recommendedHarness: actLeakCode ? recommendJestHarnessForForensicsCode(actLeakCode) : null,
    mentionsUseAsyncMemoSetState: haystack.includes('useAsyncMemo.ts'),
    mentionsPermitAfterConnectControl: haystack.includes('permitAfterConnectControl'),
  }
}
