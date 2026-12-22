import { describe, expect, it } from '@jest/globals'
import {
  E2E_UNIVERSAL_SEARCH_ISSUE_CODES,
  formatUniversalSearchDiagnosticForSlack,
  inferGraphqlOperationFromFailure,
} from 'utilities/src/e2e/universalSearchIssues'

describe('universalSearchIssues', () => {
  it('should infer SearchTokensWeb from failure reason', () => {
    expect(
      inferGraphqlOperationFromFailure({
        failureReason: 'SearchTokensWeb failed: status=503 query=uni',
      }),
    ).toBe('SearchTokensWeb')
  })

  it('should format stub hits and rehydrated for Slack', () => {
    const lines = formatUniversalSearchDiagnosticForSlack({
      rehydrated: true,
      resultCount: 0,
      persistedResultCount: 0,
      persistKey: null,
      stubHits: { searchTokensWeb: false, recentlySearchedAssets: true },
      graphqlOperation: 'SearchTokensWeb',
      searchQuery: 'uni',
      debouncedSearchQuery: 'uni',
      searchRevampEnabled: false,
      querySkipped: false,
      rawSearchTokensCount: 1,
      filteredSearchTokensCount: 0,
      responseSearchTokensCount: 1,
      tokensLoading: false,
    })
    expect(lines.join('\n')).toContain('rehydrated: true')
    expect(lines.join('\n')).toContain('SearchTokensWeb=miss')
    expect(lines.join('\n')).toContain('RecentlySearchedAssets=hit')
    expect(lines.join('\n')).toContain('raw=1 filtered=0')
    expect(lines.join('\n')).toContain('responseTokens: 1')
  })

  it('should expose stable issue codes', () => {
    expect(E2E_UNIVERSAL_SEARCH_ISSUE_CODES.HISTORY_EMPTY).toBe('UNIVERSAL_SEARCH_HISTORY_EMPTY')
  })
})
