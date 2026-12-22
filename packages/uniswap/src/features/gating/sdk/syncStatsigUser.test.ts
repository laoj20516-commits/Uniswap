import { createBootstrappedStatsigClientFromInitializeResponse } from 'uniswap/src/features/gating/sdk/createBootstrappedStatsigClient'
import type { StatsigInitializePayload } from 'uniswap/src/features/gating/sdk/serializeStatsigInitializeBootstrapJson'
import type { StatsigUser } from 'uniswap/src/features/gating/sdk/statsig'
import { syncStatsigUser, withLocalStatsigTier } from 'uniswap/src/features/gating/sdk/syncStatsigUser'

const mockLoggerError = jest.fn()

jest.mock('utilities/src/logger/logger', () => ({
  ...jest.requireActual('utilities/src/logger/logger'),
  getLogger: () => ({ error: mockLoggerError, warn: jest.fn(), info: jest.fn(), debug: jest.fn() }),
}))

const LOCAL_PROXY_URL = 'http://localhost:4000/v1/statsig-proxy'
const PRODUCTION_PROXY_URL = 'https://gating.interface.gateway.uniswap.org/v1/statsig-proxy'
const CONNECTED_ADDRESS = '0xd8F80d93620B774eA9Eb13aD821419C142650d2C'

const ANONYMOUS_USER: StatsigUser = { userID: 'device-1', customIDs: { address: '' } }
const CONNECTED_USER: StatsigUser = { userID: 'device-1', customIDs: { address: CONNECTED_ADDRESS } }

const INITIALIZE_RESPONSE: StatsigInitializePayload = {
  feature_gates: {
    'smart-wallet': { name: 'smart-wallet', value: true, rule_id: 'local' },
  },
}

let clientSequence = 0

function createLocalClient(): ReturnType<typeof createBootstrappedStatsigClientFromInitializeResponse> {
  clientSequence += 1
  return createBootstrappedStatsigClientFromInitializeResponse(withLocalStatsigTier(ANONYMOUS_USER), INITIALIZE_RESPONSE, {
    sdkKeyPrefix: `client-sync-statsig-user-test-${clientSequence}`,
  })
}

function initializeResponse(): Response {
  return new Response(JSON.stringify(INITIALIZE_RESPONSE), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('syncStatsigUser', () => {
  let fetchSpy: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    mockLoggerError.mockClear()
    fetchSpy = jest.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    fetchSpy.mockRestore()
  })

  it('should keep gate values when switching to a connected wallet in local backend mode', async () => {
    const client = createLocalClient()
    expect(client.checkGate('smart-wallet')).toBe(true)
    fetchSpy.mockResolvedValueOnce(initializeResponse())

    await syncStatsigUser({ client, user: CONNECTED_USER, proxyUrl: LOCAL_PROXY_URL })

    expect(client.getContext().user.customIDs?.address).toBe(CONNECTED_ADDRESS)
    expect(client.checkGate('smart-wallet')).toBe(true)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, init] = fetchSpy.mock.calls[0] ?? []
    expect(url).toBe(`${LOCAL_PROXY_URL}/initialize`)
    expect(JSON.parse(String(init?.body)).user.customIDs.address).toBe(CONNECTED_ADDRESS)
  })

  it('should not switch user when the request is aborted before initialize resolves', async () => {
    const client = createLocalClient()
    let resolveFetch: (response: Response) => void = () => undefined
    fetchSpy.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        resolveFetch = resolve
      }),
    )
    const controller = new AbortController()

    const pending = syncStatsigUser({
      client,
      user: CONNECTED_USER,
      signal: controller.signal,
      proxyUrl: LOCAL_PROXY_URL,
    })
    controller.abort()
    resolveFetch(initializeResponse())
    await pending

    expect(client.getContext().user.customIDs?.address).toBe('')
    expect(client.checkGate('smart-wallet')).toBe(true)
    expect(mockLoggerError).not.toHaveBeenCalled()
  })

  it('should keep previous values and log when local initialize fails', async () => {
    const client = createLocalClient()
    fetchSpy.mockResolvedValueOnce(new Response('boom', { status: 500 }))

    await syncStatsigUser({ client, user: CONNECTED_USER, proxyUrl: LOCAL_PROXY_URL })

    expect(client.getContext().user.customIDs?.address).toBe('')
    expect(client.checkGate('smart-wallet')).toBe(true)
    expect(mockLoggerError).toHaveBeenCalledTimes(1)
  })

  it('should delegate to updateUserAsync without fetching when not in local backend mode', async () => {
    const client = createLocalClient()
    const updateUserAsyncSpy = jest.spyOn(client, 'updateUserAsync')

    await syncStatsigUser({ client, user: CONNECTED_USER, proxyUrl: PRODUCTION_PROXY_URL })

    expect(updateUserAsyncSpy).toHaveBeenCalledWith(CONNECTED_USER)
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
