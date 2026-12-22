import {
  summarizeE2eReadyProbe,
  summarizeGraphqlRevalidate,
} from 'playwright/utils/failureDiagnosticsSummary'

describe('summarizeGraphqlRevalidate', () => {
  it('should return skipped when revalidation is absent (revalidate=false contract)', () => {
    expect(summarizeGraphqlRevalidate({ branch: 'live' })).toEqual({
      kind: 'skipped',
      ok: null,
      reason: 'revalidation_absent',
    })
  })

  it('should return ok true when revalidation.ok is true', () => {
    expect(summarizeGraphqlRevalidate({ revalidation: { ok: true } })).toEqual({
      kind: 'ok',
      ok: true,
    })
  })

  it('should return failed when revalidation.ok is false', () => {
    expect(summarizeGraphqlRevalidate({ revalidation: { ok: false } })).toEqual({
      kind: 'failed',
      ok: false,
    })
  })

  it('should return unavailable when config diagnostics is null', () => {
    expect(summarizeGraphqlRevalidate(null)).toEqual({
      kind: 'unavailable',
      ok: null,
      reason: 'config_diagnostics_missing',
    })
  })
})

describe('summarizeE2eReadyProbe', () => {
  it('should mark status 0 as probe_error', () => {
    expect(summarizeE2eReadyProbe({ status: 0, body: 'ECONNRESET' })).toEqual({
      kind: 'probe_error',
      status: 0,
      body: 'ECONNRESET',
    })
  })

  it('should pass through HTTP status', () => {
    expect(summarizeE2eReadyProbe({ status: 200, body: 'ok' })).toEqual({
      kind: 'http',
      status: 200,
    })
  })

  it('should return missing when probe is null', () => {
    expect(summarizeE2eReadyProbe(null)).toEqual({ kind: 'missing' })
  })
})
