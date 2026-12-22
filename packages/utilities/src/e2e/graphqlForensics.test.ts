import { describe, expect, it } from '@jest/globals'
import {
  GraphqlE2eIssueCode,
  isGraphqlE2eTraceOperation,
  resolveGraphqlE2eIssueCode,
  summarizeGraphqlDiagnostics,
} from 'utilities/src/e2e/graphqlForensics'

describe('graphqlForensics', () => {
  it('exposes stable GraphQL E2E issue codes', () => {
    expect(GraphqlE2eIssueCode.SearchTokensEmpty).toBe('GQL_SEARCH_TOKENS_EMPTY')
    expect(GraphqlE2eIssueCode.OpFailed).toBe('GQL_OP_FAILED')
  })

  it('should allowlist SearchTokens / TokenProjects for the closed loop', () => {
    expect(isGraphqlE2eTraceOperation('SearchTokens')).toBe(true)
    expect(isGraphqlE2eTraceOperation('SearchTokensWeb')).toBe(true)
    expect(isGraphqlE2eTraceOperation('TokenProjects')).toBe(true)
    expect(isGraphqlE2eTraceOperation('ExploreStats')).toBe(false)
  })

  it('should map SearchTokensWeb phases to search-specific codes', () => {
    expect(resolveGraphqlE2eIssueCode('SearchTokensWeb', 'empty')).toBe(
      GraphqlE2eIssueCode.SearchTokensEmpty,
    )
    expect(resolveGraphqlE2eIssueCode('RecentlySearchedAssets', 'completed')).toBe(
      GraphqlE2eIssueCode.OpCompleted,
    )
  })

  it('should flag searchEmptyWithoutSuccess for Create / navbar forensics', () => {
    const summary = summarizeGraphqlDiagnostics([
      {
        source: 'graphql.SearchTokens.empty',
        detail: { graphqlOperation: 'SearchTokens', resultCount: 0 },
      },
    ])
    expect(summary.searchEmpty).toBe(1)
    expect(summary.searchCompleted).toBe(0)
    expect(summary.searchEmptyWithoutSuccess).toBe(true)
    expect(summary.lastSearch).toMatchObject({ resultCount: 0 })
  })

  it('should not invent GraphQL completion from unrelated diagnostics', () => {
    const summary = summarizeGraphqlDiagnostics([
      { source: 'rest.listPools.completed', detail: { poolCount: 1 } },
    ])
    expect(summary.started).toBe(0)
    expect(summary.searchStarted).toBe(0)
    expect(summary.searchEmptyWithoutSuccess).toBe(false)
  })
})
