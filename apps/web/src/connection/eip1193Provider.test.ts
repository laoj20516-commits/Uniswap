import {
  EIP6963_ANNOUNCE_PROVIDER,
  EIP6963_REQUEST_PROVIDER,
  ETHEREUM_INITIALIZED_EVENT,
  isBrowserEthereumProviderAvailable,
  requestEip6963Providers,
  waitForEip1193Provider,
} from 'connection/eip1193Provider'

describe('eip1193Provider', () => {
  let savedEthereum: typeof window.ethereum

  beforeEach(() => {
    savedEthereum = window.ethereum
  })

  afterEach(() => {
    if (savedEthereum === undefined) {
      Reflect.deleteProperty(window, 'ethereum')
    } else {
      window.ethereum = savedEthereum
    }
  })

  it('should resolve immediately when window.ethereum exists', async () => {
    window.ethereum = { isMetaMask: true } as unknown as NonNullable<typeof window.ethereum>
    await expect(waitForEip1193Provider({ timeoutMs: 50 })).resolves.toBe(true)
    expect(isBrowserEthereumProviderAvailable()).toBe(true)
  })

  it('should dispatch eip6963:requestProvider', () => {
    Reflect.deleteProperty(window, 'ethereum')
    const spy = jest.fn()
    window.addEventListener(EIP6963_REQUEST_PROVIDER, spy)
    requestEip6963Providers()
    expect(spy).toHaveBeenCalled()
  })

  it('should resolve true after ethereum#initialized', async () => {
    Reflect.deleteProperty(window, 'ethereum')
    const pending = waitForEip1193Provider({ timeoutMs: 500 })
    window.ethereum = { isMetaMask: true } as unknown as NonNullable<typeof window.ethereum>
    window.dispatchEvent(new Event(ETHEREUM_INITIALIZED_EVENT))
    await expect(pending).resolves.toBe(true)
  })

  it('should resolve false after timeout when no provider appears', async () => {
    Reflect.deleteProperty(window, 'ethereum')
    await expect(waitForEip1193Provider({ timeoutMs: 30 })).resolves.toBe(false)
  })

  it('should resolve true after eip6963:announceProvider when ethereum is set', async () => {
    Reflect.deleteProperty(window, 'ethereum')
    const pending = waitForEip1193Provider({ timeoutMs: 500 })
    window.ethereum = {} as unknown as NonNullable<typeof window.ethereum>
    window.dispatchEvent(new Event(EIP6963_ANNOUNCE_PROVIDER))
    await expect(pending).resolves.toBe(true)
  })
})
