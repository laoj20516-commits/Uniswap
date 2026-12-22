import { bootstrapWalletPersistence } from 'connection/bootstrapWalletPersistence'
import { wagmiStoreHasInjectedConnection } from 'connection/walletSessionCleanup'

describe('bootstrapWalletPersistence', () => {
  let savedEthereum: typeof window.ethereum

  beforeEach(() => {
    savedEthereum = window.ethereum
    localStorage.clear()
  })

  afterEach(() => {
    if (savedEthereum === undefined) {
      Reflect.deleteProperty(window, 'ethereum')
    } else {
      window.ethereum = savedEthereum
    }
    localStorage.clear()
  })

  it('should clear orphan injected wagmi session after probe when no provider exists', async () => {
    Reflect.deleteProperty(window, 'ethereum')
    localStorage.setItem(
      'wagmi.store',
      JSON.stringify({
        state: {
          connections: {
            inj: { connector: { id: 'injected' } },
          },
        },
        version: 2,
      }),
    )

    await bootstrapWalletPersistence()

    expect(wagmiStoreHasInjectedConnection()).toBe(false)
  })
})
