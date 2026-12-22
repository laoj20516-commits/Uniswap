import { dappStore } from 'src/app/features/dapp/store'
import { call } from 'typed-redux-saga'
import { getLogger } from 'utilities/src/logger/logger'

// Initialize Dapp Store
export function* initDappStore() {
  getLogger().debug('dappStoreSaga', 'initDappStore', 'Initializing Dapp Store')
  yield* call(dappStore.init)
}
