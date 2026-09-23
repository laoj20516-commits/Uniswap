import { describe, expect, it } from '@jest/globals'
import {
  enrichE2eIssueRecord,
  mergeE2eIssueCorrelationContext,
} from 'utilities/src/e2e/correlation'

describe('mergeE2eIssueCorrelationContext', () => {
  it('should inject requestId from proxy correlation into issue context', () => {
    const merged = mergeE2eIssueCorrelationContext(
      { foo: 'bar' },
      {
        requestId: 'req_abc',
        correlationId: 'corr_xyz',
        proxyRoute: '/api/trading/v1/quote',
        proxyStatusCode: 404,
      },
    )
    expect(merged).toEqual({
      foo: 'bar',
      requestId: 'req_abc',
      correlationId: 'corr_xyz',
      proxyRoute: '/api/trading/v1/quote',
      proxyStatusCode: 404,
    })
  })

  it('should not overwrite GraphQL issue requestId or attach unrelated amplitude proxyRoute', () => {
    const merged = mergeE2eIssueCorrelationContext(
      {
        graphqlOperation: 'SearchTokensWeb',
        searchQuery: 'eth',
        requestId: 'gql_abc123',
        branch: 'live',
      },
      {
        requestId: 'req_amplitude',
        correlationId: 'req_amplitude',
        proxyRoute: '/v1/amplitude-proxy',
        proxyStatusCode: 200,
      },
    )
    expect(merged).toEqual({
      graphqlOperation: 'SearchTokensWeb',
      searchQuery: 'eth',
      requestId: 'gql_abc123',
      branch: 'live',
    })
  })
})

describe('enrichE2eIssueRecord', () => {
  it('should promote requestId from context and correlation', () => {
    const issue = enrichE2eIssueRecord(
      {
        severity: 'error',
        code: 'HTTP_500',
        message: 'fail',
        recordedAt: 1,
        path: '/',
        href: '/',
        source: 'frontend',
        context: { requestId: 'req_ctx' },
      },
      { requestId: 'req_proxy' },
    )
    expect(issue.requestId).toBe('req_ctx')
    expect(issue.context?.requestId).toBe('req_ctx')
  })
})
