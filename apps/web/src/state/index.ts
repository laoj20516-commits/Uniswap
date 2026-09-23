import { attachStoreRuntime, createDefaultStore } from 'state/storeFactory'

export { createDefaultStore, attachStoreRuntime } from 'state/storeFactory'

const store = createDefaultStore()
export const persistor = attachStoreRuntime(store)

export default store
