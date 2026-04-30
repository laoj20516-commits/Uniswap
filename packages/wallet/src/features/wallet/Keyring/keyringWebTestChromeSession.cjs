'use strict'

/**
 * In-memory `chrome.storage.session` used by `Keyring.test.ts` and opt-in perf tests.
 */
function installChromeSessionStorageMock() {
  let store = {}

  const api = {
    get: async (key, _callback) => {
      if (key === null) {
        return Promise.resolve(store)
      }

      if (typeof key === 'string') {
        return Promise.resolve({ [key]: store[key] })
      }

      if (Array.isArray(key)) {
        return Promise.resolve(
          key.reduce((acc, k) => {
            acc[k] = store[k]
            return acc
          }, {}),
        )
      }

      if (typeof key === 'object' && key !== null) {
        return Promise.resolve(
          Object.keys(key).reduce((acc, k) => {
            const value = store[k] ?? key[k]
            acc[k] = value
            return acc
          }, {}),
        )
      }

      return Promise.resolve({})
    },
    set: async (obj, _cb) => {
      for (const [k, v] of Object.entries(obj)) {
        store[k] = v
      }
      return Promise.resolve()
    },
    remove: async (key, _cb) => {
      if (Array.isArray(key)) {
        key.forEach((k) => {
          delete store[k]
        })
      } else {
        delete store[key]
      }
      return Promise.resolve()
    },
    clear: async () => {
      store = {}
      return Promise.resolve()
    },
  }

  Object.defineProperty(chrome.storage, 'session', {
    value: api,
  })
}

module.exports = { installChromeSessionStorageMock }
