import { describe, expect, it } from '@jest/globals'
import {
  PagesFunctionsE2eIssueCode,
  resolvePagesProxyIssueCode,
  summarizePagesFunctionsDiagnostics,
} from 'utilities/src/e2e/pagesFunctionsForensics'

describe('pagesFunctionsForensics', () => {
  it('exposes stable Pages functions E2E issue codes', () => {
    expect(PagesFunctionsE2eIssueCode.ProxyFailed).toBe('PAGES_PROXY_FAILED')
    expect(PagesFunctionsE2eIssueCode.MetaCompleted).toBe('CF_META_COMPLETED')
    expect(PagesFunctionsE2eIssueCode.OgImageEmpty).toBe('CF_OG_IMAGE_EMPTY')
  })

  it('should mark proxy slow above threshold', () => {
    expect(resolvePagesProxyIssueCode({ ok: true, latencyMs: 6000, statusCode: 200 })).toBe(
      PagesFunctionsE2eIssueCode.ProxySlow,
    )
    expect(resolvePagesProxyIssueCode({ ok: true, latencyMs: 100, statusCode: 200 })).toBe(
      PagesFunctionsE2eIssueCode.ProxyCompleted,
    )
  })

  it('should summarize proxy failures for Create/Swap same-origin hops', () => {
    const summary = summarizePagesFunctionsDiagnostics([
      {
        source: 'pages.proxy.failed',
        detail: { pathname: '/v1/graphql', statusCode: 502 },
      },
    ])
    expect(summary.proxyFailed).toBe(1)
    expect(summary.proxyFailedWithoutSuccess).toBe(true)
    expect(summary.lastProxy).toMatchObject({ pathname: '/v1/graphql' })
  })
})
