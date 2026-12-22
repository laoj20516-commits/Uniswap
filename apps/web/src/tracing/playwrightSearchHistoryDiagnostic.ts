import localForage from 'localforage'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import store, { persistor } from 'state/index'
import { INDEXED_DB_REDUX_TABLE_NAME } from 'state/migrations'
import { REDUX_PERSIST_KEY } from 'state/storeFactory'
import { SearchResultType } from 'uniswap/src/features/search/SearchResult'
import type { SearchHistoryDiagnosticSnapshot } from 'tracing/playwrightSearchHistoryDiagnostic.types'

const persistStorage = localForage.createInstance({
  name: INDEXED_DB_REDUX_TABLE_NAME,
  driver: localForage.LOCALSTORAGE,
})

function extractTokenAddresses(
  results: Array<{ type?: number; address?: string | null }> | undefined,
): string[] {
  return (results ?? [])
    .filter((entry) => entry?.type === SearchResultType.Token)
    .map((entry) => {
      if (entry?.address) {
        return String(entry.address)
      }
      // WEB-6283 / tokenAddressOrNativeAddress: native rows persist `address: null`.
      return NATIVE_CHAIN_ID
    })
}

function readReduxSearchHistorySnapshot(): Pick<
  SearchHistoryDiagnosticSnapshot,
  'tokenAddresses' | 'resultCount' | 'rehydrated'
> {
  const results = store.getState().searchHistory?.results ?? []
  return {
    tokenAddresses: extractTokenAddresses(results),
    resultCount: results.length,
    rehydrated: store.getState()._persist?.rehydrated ?? null,
  }
}

async function readPersistedSearchHistorySnapshot(): Promise<
  Pick<SearchHistoryDiagnosticSnapshot, 'persistKey' | 'persistedTokenAddresses' | 'persistedResultCount'>
> {
  const persistKey = `${INDEXED_DB_REDUX_TABLE_NAME}/persist:${REDUX_PERSIST_KEY}`
  try {
    const blob = (await persistStorage.getItem(`persist:${REDUX_PERSIST_KEY}`)) as
      | { searchHistory?: { results?: Array<{ type?: number; address?: string | null }> } }
      | null
    if (!blob || typeof blob !== 'object') {
      return { persistKey: null, persistedTokenAddresses: [], persistedResultCount: 0 }
    }
    const persistedTokenAddresses = extractTokenAddresses(blob.searchHistory?.results)
    return {
      persistKey,
      persistedTokenAddresses,
      persistedResultCount: blob.searchHistory?.results?.length ?? 0,
    }
  } catch {
    return { persistKey: null, persistedTokenAddresses: [], persistedResultCount: 0 }
  }
}

/** Sync redux read for Playwright poll (Recent searches uses in-memory searchHistory). */
function readSearchHistoryDiagnosticFromAppSync(): SearchHistoryDiagnosticSnapshot {
  const redux = readReduxSearchHistorySnapshot()
  return {
    ...redux,
    persistKey: null,
    persistedTokenAddresses: [],
    persistedResultCount: 0,
  }
}

/** Redux + localForage persist (after optional flush). */
async function readSearchHistoryDiagnosticFromApp(): Promise<SearchHistoryDiagnosticSnapshot> {
  const redux = readReduxSearchHistorySnapshot()
  const persisted = await readPersistedSearchHistorySnapshot()
  return {
    ...redux,
    ...persisted,
  }
}

export function registerPlaywrightSearchHistoryDiagnosticOnWindow(): () => void {
  window.__playwrightReadSearchHistoryDiagnostic__ = readSearchHistoryDiagnosticFromAppSync
  window.__playwrightReadSearchHistoryDiagnosticAsync__ = async () => {
    try {
      await persistor.flush()
    } catch {
      // ignore flush errors in diagnostic path
    }
    return readSearchHistoryDiagnosticFromApp()
  }
  return () => {
    delete window.__playwrightReadSearchHistoryDiagnostic__
    delete window.__playwrightReadSearchHistoryDiagnosticAsync__
  }
}
