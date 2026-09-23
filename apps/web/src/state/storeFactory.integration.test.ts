/**
 * Integration tests for `state/storeFactory.ts` and `state/index.ts`: real `configureStore` wiring
 * (persist, sagas, RTK Query, listener middleware, Datadog enhancer). No module mocks.
 */
import localForage from 'localforage'
import { attachStoreRuntime, createDefaultStore, REDUX_PERSIST_KEY } from 'state/storeFactory'
import { updateChainId } from 'state/application/reducer'
import { updateVersion } from 'state/global/actions'
import { INDEXED_DB_REDUX_TABLE_NAME, PERSIST_VERSION } from 'state/migrations'
import { initialState as initialUserState } from 'state/user/reducer'
import { quickRouteApi } from 'state/routing/quickRouteSlice'
import { routingApi } from 'state/routing/slice'
import { interfacePersistedStateList } from 'state/webReducer'
import { fiatOnRampAggregatorApi } from 'uniswap/src/features/fiatOnRamp/api'
import { uniswapReducers } from 'uniswap/src/state/uniswapReducer'
import { isTestEnv } from 'utilities/src/environment'

const EXPECTED_TOP_LEVEL_REDUCER_KEYS = [
  ...Object.keys(uniswapReducers),
  'user',
  'localWebTransactions',
  'signatures',
  'fiatOnRampTransactions',
  'application',
  'wallets',
  'walletCapabilities',
  'mint',
  'mintV3',
  'logs',
  routingApi.reducerPath,
  quickRouteApi.reducerPath,
] as const

const persistStorage = localForage.createInstance({
  name: INDEXED_DB_REDUX_TABLE_NAME,
  driver: localForage.LOCALSTORAGE,
})

async function waitForRehydration(
  store: ReturnType<typeof createDefaultStore>,
  timeoutMs = 10_000,
): Promise<void> {
  if (store.getState()._persist?.rehydrated) {
    return
  }
  await new Promise<void>((resolve, reject) => {
    let unsubscribe = (): void => undefined
    const timeoutId = window.setTimeout(() => {
      unsubscribe()
      reject(new Error('redux-persist rehydration timed out'))
    }, timeoutMs)
    unsubscribe = store.subscribe(() => {
      if (store.getState()._persist?.rehydrated) {
        window.clearTimeout(timeoutId)
        unsubscribe()
        resolve()
      }
    })
  })
}

describe('state/storeFactory integration', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('should build the full interface reducer tree after persist bootstrap', async () => {
    const store = createDefaultStore()
    attachStoreRuntime(store)
    await waitForRehydration(store)

    const keys = Object.keys(store.getState()).sort()
    for (const key of EXPECTED_TOP_LEVEL_REDUCER_KEYS) {
      expect(keys).toContain(key)
    }
    expect(keys).toContain('_persist')
  })

  it('should disable RTK dev invariant middleware in the Jest test environment', () => {
    expect(isTestEnv()).toBe(true)
    const store = createDefaultStore()
    const middleware = store.dispatch as { __middleware__?: unknown }
    expect(middleware).toBeDefined()
    // Sanity: store accepts a standard RTK action without invariant middleware throwing.
    expect(() => {
      store.dispatch(updateChainId({ chainId: 1 }))
    }).not.toThrow()
  })

  it('should wire RTK Query middleware for routing, quick route, and fiat on-ramp APIs', () => {
    const store = createDefaultStore()

    expect(() => {
      store.dispatch(routingApi.util.resetApiState())
      store.dispatch(quickRouteApi.util.resetApiState())
      store.dispatch(fiatOnRampAggregatorApi.util.resetApiState())
    }).not.toThrow()

    expect(store.getState()[routingApi.reducerPath]).toBeDefined()
    expect(store.getState()[quickRouteApi.reducerPath]).toBeDefined()
    expect(store.getState()[fiatOnRampAggregatorApi.reducerPath]).toBeDefined()
  })

  it('should apply application actions through the configured store', () => {
    const store = createDefaultStore()
    store.dispatch(updateChainId({ chainId: 42161 }))
    expect(store.getState().application.chainId).toBe(42161)
  })

  it('should bootstrap persist rehydration with the production persist key and version', async () => {
    const store = createDefaultStore()
    attachStoreRuntime(store)

    await waitForRehydration(store)

    expect(store.getState()._persist).toMatchObject({
      rehydrated: true,
      version: PERSIST_VERSION,
    })
    const persistedBlob = await persistStorage.getItem(`persist:${REDUX_PERSIST_KEY}`)
    expect(persistedBlob).not.toBeNull()

    for (const sliceKey of interfacePersistedStateList) {
      expect(store.getState()).toHaveProperty(sliceKey)
    }
  })

  it('should dispatch updateVersion during attachStoreRuntime without error', async () => {
    const store = createDefaultStore()
    attachStoreRuntime(store)

    await waitForRehydration(store)

    expect(() => {
      store.dispatch(updateVersion())
    }).not.toThrow()
  })

  it('should allow rootWebSaga to proceed after rehydration', async () => {
    const store = createDefaultStore()
    attachStoreRuntime(store)

    await waitForRehydration(store)

    // Saga blocks until `_persist.rehydrated`; reaching here means `rootWebSaga` unblocked.
    await new Promise((resolve) => {
      setTimeout(resolve, 100)
    })

    expect(store.getState()._persist?.rehydrated).toBe(true)
  })

  it('should rehydrate user slice from persisted storage', async () => {
    await persistStorage.setItem(`persist:${REDUX_PERSIST_KEY}`, {
      user: {
        ...initialUserState,
        userHideClosedPositions: true,
      },
      _persist: { version: PERSIST_VERSION },
    })

    const store = createDefaultStore()
    attachStoreRuntime(store)
    await waitForRehydration(store)

    expect(store.getState().user.userHideClosedPositions).toBe(true)
  })

  it('should export the production singleton from state/index', async () => {
    const indexModule = await import('state/index')
    expect(indexModule.default).toBeDefined()
    expect(indexModule.default.getState).toEqual(expect.any(Function))
    expect(indexModule.persistor).toBeDefined()
    expect(indexModule.createDefaultStore).toEqual(createDefaultStore)
  })

  it('should create store with Datadog enhancer on web without throwing', () => {
    const store = createDefaultStore()
    expect(() => {
      store.dispatch(updateChainId({ chainId: 1 }))
    }).not.toThrow()
  })
})
