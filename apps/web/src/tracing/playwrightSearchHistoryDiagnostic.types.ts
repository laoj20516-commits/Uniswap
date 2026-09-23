/** Playwright E2E search history diagnostic shape — types only (no Redux/store imports). */
export type SearchHistoryDiagnosticSnapshot = {
  /** localForage key when persisted blob exists */
  persistKey: string | null
  /** Token addresses from redux in-memory (source of truth for Recent searches UI) */
  tokenAddresses: string[]
  /** Total searchHistory entries in redux */
  resultCount: number
  /** redux-persist rehydration flag */
  rehydrated: boolean | null
  /** Token addresses read from persisted storage (may lag redux by persist throttle) */
  persistedTokenAddresses: string[]
  persistedResultCount: number
}
