import { configureStore } from '@reduxjs/toolkit'
import { setupListeners } from '@reduxjs/toolkit/query/react'
import localForage from 'localforage'
import { type Persistor, PersistConfig, persistReducer, persistStore } from 'redux-persist'
import createSagaMiddleware from 'redux-saga'
import { updateVersion } from 'state/global/actions'
import {
  INDEXED_DB_REDUX_TABLE_NAME,
  PERSIST_VERSION,
  customCreateMigrate,
  migrations,
} from 'state/migrations'
import { quickRouteApi } from 'state/routing/quickRouteSlice'
import { routingApi } from 'state/routing/slice'
import { rootWebSaga } from 'state/sagas/root'
import { walletCapabilitiesListenerMiddleware } from 'state/walletCapabilities/reducer'
import { InterfaceState, interfacePersistedStateList, interfaceReducer } from 'state/webReducer'
import { fiatOnRampAggregatorApi } from 'uniswap/src/features/fiatOnRamp/api'
import { delegationListenerMiddleware } from 'uniswap/src/features/smartWallet/delegation/slice'
import { isTestEnv } from 'utilities/src/environment'
import { createDatadogReduxEnhancer } from 'utilities/src/logger/datadog/Datadog'
import { ALLOW_ANALYTICS_ATOM_KEY } from 'utilities/src/telemetry/analytics/analyticsIntegration'

const persistConfig: PersistConfig<InterfaceState> = {
  key: 'interface',
  version: PERSIST_VERSION,
  storage: localForage.createInstance({
    name: INDEXED_DB_REDUX_TABLE_NAME,
    driver: localForage.LOCALSTORAGE,
  }),
  migrate: customCreateMigrate(migrations, { debug: false }),
  whitelist: interfacePersistedStateList,
  throttle: 1000, // ms
  serialize: false,
  // The typescript definitions are wrong - we need this to be false for unserialized storage to work.
  // We need unserialized storage for inspectable db entries for debugging.
  // @ts-expect-error
  deserialize: false,
  // Production never enables redux-persist debug logging (avoids rehydrate key spam in dev).
  debug: false,
}

const persistedReducer = persistReducer(persistConfig, interfaceReducer)

const sagaMiddleware = createSagaMiddleware()

function getAllowAnalyticsFromLocalStorage(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return true
    }
    return window.localStorage.getItem(ALLOW_ANALYTICS_ATOM_KEY) !== 'false'
  } catch {
    return true
  }
}

const dataDogReduxEnhancer = createDatadogReduxEnhancer({
  shouldLogReduxState: (): boolean => {
    const allowAnalytics = getAllowAnalyticsFromLocalStorage()
    // Do not log the state if a user has opted out of analytics.
    return !!allowAnalytics
  },
})

/** Redux-persist storage key (localStorage: `persist:${REDUX_PERSIST_KEY}`). */
export const REDUX_PERSIST_KEY = persistConfig.key

export function createDefaultStore() {
  const store = configureStore({
    reducer: persistedReducer,
    enhancers: (defaultEnhancers) => defaultEnhancers.concat(dataDogReduxEnhancer),
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        thunk: true,
        immutableCheck: false,
        serializableCheck: isTestEnv()
          ? false
          : {
              warnAfter: 128,
              // meta.arg and meta.baseQueryMeta are defaults. payload.trade is a nonserializable return value, but that's ok
              // because we are not adding it into any persisted store that requires serialization (e.g. localStorage)
              ignoredActionPaths: ['meta.arg', 'meta.baseQueryMeta', 'payload.trade'],
              ignoredPaths: [routingApi.reducerPath, quickRouteApi.reducerPath],
              ignoredActions: [
                // ignore the redux-persist actions
                'persist/PERSIST',
                'persist/REHYDRATE',
                'persist/PURGE',
                'persist/FLUSH',
              ],
            },
      })
        .concat(routingApi.middleware)
        .concat(quickRouteApi.middleware)
        .concat(fiatOnRampAggregatorApi.middleware)
        .concat(sagaMiddleware)
        .concat(walletCapabilitiesListenerMiddleware.middleware)
        .concat(delegationListenerMiddleware.middleware),
  })
  sagaMiddleware.run(rootWebSaga)

  return store
}

export type AppStore = ReturnType<typeof createDefaultStore>

/**
 * Production bootstrap: persist rehydration, RTK Query listeners, and `updateVersion` dispatch.
 * Separated from `createDefaultStore` so integration tests can build isolated stores.
 */
export function attachStoreRuntime(store: AppStore): Persistor {
  const persistor = persistStore(store)
  setupListeners(store.dispatch)
  store.dispatch(updateVersion())
  return persistor
}
