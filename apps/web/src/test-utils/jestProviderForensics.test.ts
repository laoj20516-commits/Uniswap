import { useAsyncMemo } from 'hooks/useAsyncMemo'
import {
  JestProviderForensicsCode,
  RECORDED_ASYNC_MEMO_ACT_LEAK_MESSAGE,
  RECORDED_ASYNC_MEMO_ACT_LEAK_STACK,
  recommendJestHarnessForForensicsCode,
  resolveJestProviderForensicsCode,
  summarizeJestProviderActLeak,
} from 'test-utils/jestProviderForensics'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { renderHook as renderHookIsolated } from 'test-utils/renderHookUnit'

/**
 * Forensic classification + harness contract (graphqlForensics / tracing pattern).
 * Causal chain is locked via recorded CI stack — not via mocking console.error.
 */
describe('jestProviderForensics', () => {
  it('exposes stable Jest provider issue codes', () => {
    expect(JestProviderForensicsCode.AsyncMemoPermitFingerprintActLeak).toBe(
      'JEST_ASYNC_MEMO_PERMIT_FINGERPRINT_ACT_LEAK',
    )
    expect(JestProviderForensicsCode.AsyncMemoIsolatedNoActLeak).toBe(
      'JEST_ASYNC_MEMO_ISOLATED_NO_ACT_LEAK',
    )
  })

  it('should classify recorded useAsyncMemo CI act leak as permit fingerprint pollution', () => {
    const summary = summarizeJestProviderActLeak({
      message: RECORDED_ASYNC_MEMO_ACT_LEAK_MESSAGE,
      stack: RECORDED_ASYNC_MEMO_ACT_LEAK_STACK,
    })

    expect(summary.actLeakCode).toBe(JestProviderForensicsCode.AsyncMemoPermitFingerprintActLeak)
    expect(summary.mentionsUseAsyncMemoSetState).toBe(true)
    expect(summary.mentionsPermitAfterConnectControl).toBe(true)
    expect(summary.recommendedHarness).toBe('renderHookAndFlush')
  })

  it('should not invent permit fingerprint leak from unrelated act warnings', () => {
    expect(
      resolveJestProviderForensicsCode({
        message: 'Warning: An update to Foo inside a test was not wrapped in act(...).',
      }),
    ).toBeNull()
  })

  it('should recommend renderHookUnit for isolated hook harness code', () => {
    expect(
      recommendJestHarnessForForensicsCode(JestProviderForensicsCode.AsyncMemoIsolatedNoActLeak),
    ).toBe('renderHookUnit')
  })
})

describe('jestProviderForensics harness contract', () => {
  it(`should satisfy ${JestProviderForensicsCode.AsyncMemoIsolatedNoActLeak} with renderHookUnit`, () => {
    const factory = jest.fn(() => Promise.resolve(42))
    const { result } = renderHookIsolated(() =>
      useAsyncMemo(factory, [], null, undefined, { enabled: false }),
    )

    expect(factory).not.toHaveBeenCalled()
    expect(result.current.loading).toBe(false)
    expect(result.current.value).toBe(null)
  })

  it(`should settle provider async work with renderHookAndFlush under production permit parity`, async () => {
    const factory = jest.fn(() => Promise.resolve(42))
    const { result } = await renderHookAndFlush(
      () => useAsyncMemo(factory, [], null, undefined, { enabled: false }),
      { autoStartPermitFlow: true },
    )

    expect(factory).not.toHaveBeenCalled()
    expect(result.current.loading).toBe(false)
    expect(result.current.value).toBe(null)
  })
})
