import { Store } from '@reduxjs/toolkit'
import { createMigrate } from 'redux-persist'
import { persistStore } from 'redux-persist'
import { createDefaultStore } from 'state'
import { PERSIST_VERSION } from 'state/migrations'
import { migration29 } from 'state/migrations/29'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { SearchResultType } from 'uniswap/src/features/search/SearchResult'
import { RouterPreference } from 'state/routing/types'
import { initialState as initialSignaturesState } from 'state/signatures/reducer'
import { initialState as initialTransactionsState } from 'state/transactions/reducer'
import { initialState as initialUserState } from 'state/user/reducer'

const defaultState = {
  localWebTransactions: {},
  user: {},
  _persist: {
    rehydrated: true,
    version: PERSIST_VERSION,
  },
  application: {
    chainId: null,
    openModal: null,
  },
  logs: {},
  mint: {
    independentField: 'CURRENCY_A',
    leftRangeTypedValue: '',
    otherTypedValue: '',
    rightRangeTypedValue: '',
    startPriceTypedValue: '',
    typedValue: '',
  },
  mintV3: {
    independentField: 'CURRENCY_A',
    leftRangeTypedValue: '',
    rightRangeTypedValue: '',
    startPriceTypedValue: '',
    typedValue: '',
  },
  searchHistory: {
    results: [],
  },
  wallets: {
    connectedWallets: [],
    switchingChain: false,
  },
  userSettings: {
    currentLanguage: 'en',
    currentCurrency: 'USD',
    hideSmallBalances: true,
    hideSpamTokens: true,
  },
}

describe('redux migrations', () => {
  let store: Store

  beforeEach(() => {
    localStorage.clear()
    // Re-create the store before each test so it starts with undefined state.
    store = createDefaultStore()
  })

  it('clears legacy redux_localstorage_simple values during the initial migration', async () => {
    localStorage.setItem(
      'redux_localstorage_simple_transactions',
      JSON.stringify({ 1: { test: { info: 'transactions' } } }),
    )
    localStorage.setItem(
      'redux_localstorage_simple_user',
      JSON.stringify({ test: 'user', userRouterPreference: 'auto' }),
    )
    localStorage.setItem('redux_localstorage_simple_lists', JSON.stringify({ test: 'lists' }))
    localStorage.setItem(
      'redux_localstorage_simple_signatures',
      JSON.stringify({ test: 'signatures' }),
    )

    persistStore(store)
    // wait for the migration to complete
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(localStorage.getItem('redux_localstorage_simple_transactions')).toBeNull()
    expect(localStorage.getItem('redux_localstorage_simple_user')).toBeNull()
    expect(localStorage.getItem('redux_localstorage_simple_lists')).toBeNull()
    expect(localStorage.getItem('redux_localstorage_simple_signatures')).toBeNull()

    const state = store.getState()
    expect(state).toMatchObject({
      ...defaultState,
      // These are migrated values. (lists removed by migration 28)
      user: {
        test: 'user',
        userRouterPreference: RouterPreference.X,
      },
      signatures: {
        test: 'signatures',
      },
    })
  })

  it('initial state with no previous persisted state', async () => {
    persistStore(store)
    // wait for the migration to complete
    await new Promise((resolve) => setTimeout(resolve, 0))

    const state = store.getState()
    expect(state).toMatchObject(defaultState)
  })

  it('migration 29 slims search history to WEB-6283 minimal shape', async () => {
    const migrator = createMigrate({ 29: migration29 }, { debug: false })
    const v28State = {
      _persist: { version: 28, rehydrated: true },
      searchHistory: {
        results: [
          {
            type: SearchResultType.Token,
            chainId: UniverseChainId.Mainnet,
            address: '0x0000000000000000000000000000000000000001',
            symbol: 'SYM',
            name: 'Name',
          },
        ],
      },
    }
    const result: any = await migrator(v28State, 29)
    expect(result._persist.version).toEqual(29)
    expect(result.searchHistory.results).toHaveLength(1)
    expect(result.searchHistory.results[0]).toMatchObject({
      type: SearchResultType.Token,
      chainId: UniverseChainId.Mainnet,
      address: '0x0000000000000000000000000000000000000001',
    })
    expect(result.searchHistory.results[0]).not.toHaveProperty('symbol')
  })

  it('migrates from a previous version of the state type', async () => {
    localStorage.setItem(
      'persist:interface',
      JSON.stringify({
        user: { ...initialUserState, test: 'user' },
        transactions: initialTransactionsState,
        lists: { byUrl: {} },
        signatures: initialSignaturesState,
        _persist: { version: -1 },
      }),
    )

    persistStore(store)
    // wait for the migration to complete
    await new Promise((resolve) => setTimeout(resolve, 0))

    const state = store.getState()
    expect(state).toMatchObject(defaultState)
  })
})
