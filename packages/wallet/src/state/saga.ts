import { combineReducers, Reducer } from '@reduxjs/toolkit'
import { spawn } from 'typed-redux-saga'
import { notificationWatcher } from 'wallet/src/features/notifications/notificationWatcherSaga'
import { initProviders } from 'wallet/src/features/providers/saga'
import {
  sendTokenActions,
  sendTokenReducer,
  sendTokenSaga,
  sendTokenSagaName,
} from 'wallet/src/features/transactions/send/sendTokenSaga'
import { type MonitoredSagaDefinition, SagaState } from 'wallet/src/utils/saga'

export type { MonitoredSaga, MonitoredSagaDefinition } from 'wallet/src/utils/saga'

// Sagas that are spawned at startup
const walletSagas = [initProviders, notificationWatcher] as const

export type MonitoredSagaReducer = Reducer<Record<string, SagaState>>

/**
 * Preserves each entry's concrete `actions.trigger` payload type in the registry literal.
 * For typed dispatch, import saga actions directly (e.g. `sendTokenActions`); dynamic lookup
 * by string (e.g. `useSagaStatus`) only sees shared saga fields.
 */
export function defineMonitoredSagaRegistry<const T>(registry: T): T {
  return registry
}

export function getMonitoredSagaReducers<
  const T extends Record<string, Pick<MonitoredSagaDefinition, 'reducer'>>,
>(monitoredSagas: T): MonitoredSagaReducer {
  return combineReducers(
    Object.keys(monitoredSagas).reduce(
      (acc: { [name: string]: Reducer<SagaState> }, sagaName: string) => {
        // Safe non-null assertion because key `sagaName` comes from `Object.keys(monitoredSagas)`
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        acc[sagaName] = monitoredSagas[sagaName]!.reducer
        return acc
      },
      {},
    ),
  )
}

export const walletMonitoredSagas = defineMonitoredSagaRegistry({
  [sendTokenSagaName]: {
    name: sendTokenSagaName,
    wrappedSaga: sendTokenSaga,
    reducer: sendTokenReducer,
    actions: sendTokenActions,
  },
})

export function* rootWalletSaga() {
  for (const s of walletSagas) {
    yield* spawn(s)
  }

  for (const m of Object.values(walletMonitoredSagas)) {
    yield* spawn(m.wrappedSaga)
  }
}
