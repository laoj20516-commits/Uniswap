import { installWalletConnectUpstreamRequestRewrite } from 'sideEffects.walletConnectUpstreamRewrite'
import { assignFetchImplementationEverywhere } from 'test-utils/jestNockCompatibleFetch'

describe('installWalletConnectUpstreamRequestRewrite', () => {
  let savedFetch: typeof globalThis.fetch

  beforeEach(() => {
    savedFetch = globalThis.fetch.bind(globalThis)
  })

  afterEach(() => {
    assignFetchImplementationEverywhere(savedFetch)
  })

  it('should rewrite verify.walletconnect.org to local proxy on first connect', async () => {
    const received: string[] = []
    assignFetchImplementationEverywhere(((input: RequestInfo | URL) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : (input as Request).url
      received.push(url)
      return Promise.resolve(new Response('ok', { status: 200, statusText: 'OK' }))
    }) as typeof fetch)

    installWalletConnectUpstreamRequestRewrite()

    await window.fetch('https://verify.walletconnect.org/v3/attestation?projectId=test')

    expect(received[0]).toBe('/api/walletconnect-verify/v3/attestation?projectId=test')
  })

  it('should rewrite api.web3modal.org to local proxy', async () => {
    const received: string[] = []
    assignFetchImplementationEverywhere(((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : (input as Request).url
      received.push(url)
      return Promise.resolve(new Response('ok', { status: 200, statusText: 'OK' }))
    }) as typeof fetch)

    installWalletConnectUpstreamRequestRewrite()

    await window.fetch('https://api.web3modal.org/getWallets')

    expect(received[0]).toBe('/api/web3modal/getWallets')
  })

  it('should rewrite URL object inputs without throwing on relative proxy paths', async () => {
    const received: string[] = []
    assignFetchImplementationEverywhere(((input: RequestInfo | URL) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : (input as Request).url
      received.push(url)
      return Promise.resolve(new Response('ok', { status: 200, statusText: 'OK' }))
    }) as typeof fetch)

    installWalletConnectUpstreamRequestRewrite()

    await expect(
      window.fetch(new URL('https://api.web3modal.org/getWallets')),
    ).resolves.toBeDefined()

    expect(received[0]).toBe('/api/web3modal/getWallets')
  })
})
