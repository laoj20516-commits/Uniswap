/** Playwright E2E universal search UI diagnostic shape — types only (no runtime imports). */
export type UniversalSearchUiDiagnosticSnapshot = {
  searchRevampEnabled: boolean
  legacySearchOpen: boolean
  searchValue: string
  debouncedSearchQuery: string
  hasInput: boolean
  tokensLoading: boolean
  rawSearchTokensCount: number
  filteredSearchTokensCount: number
  apolloError: string | null
  querySkipped: boolean
}
