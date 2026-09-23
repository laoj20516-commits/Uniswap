import { onRequest } from './_middleware'
import {
  isGraphqlWebSocketUpgrade,
  proxyRequestToBackend,
  proxyWebSocketToBackend,
} from './utils/proxyToBackend'

jest.mock('./utils/proxyToBackend', () => {
  const actual = jest.requireActual('./utils/proxyToBackend')
  return {
    ...actual,
    isGraphqlWebSocketUpgrade: jest.fn(),
    proxyRequestToBackend: jest.fn(),
    proxyWebSocketToBackend: jest.fn(),
  }
})

const mockedIsGraphqlWebSocketUpgrade = jest.mocked(isGraphqlWebSocketUpgrade)
const mockedProxyRequestToBackend = jest.mocked(proxyRequestToBackend)
const mockedProxyWebSocketToBackend = jest.mocked(proxyWebSocketToBackend)

function createContext(request: Request, next: jest.Mock = jest.fn()) {
  return {
    request,
    env: { BACKEND_ORIGIN: 'http://127.0.0.1:4000' },
    next,
    params: {},
    data: {},
    waitUntil: jest.fn(),
    passThroughOnException: jest.fn(),
  } as unknown as Parameters<typeof onRequest>[0]
}

describe('_middleware onRequest', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockedIsGraphqlWebSocketUpgrade.mockReturnValue(false)
    mockedProxyRequestToBackend.mockResolvedValue(new Response('proxied', { status: 200 }))
    mockedProxyWebSocketToBackend.mockResolvedValue(new Response('upgraded', { status: 200 }))
  })

  it('should proxy GraphQL websocket upgrades to the backend', async () => {
    const request = new Request('http://localhost:3000/v1/graphql', {
      headers: { Upgrade: 'websocket' },
    })
    mockedIsGraphqlWebSocketUpgrade.mockReturnValue(true)

    const response = await onRequest(createContext(request))

    expect(mockedProxyWebSocketToBackend).toHaveBeenCalledWith(request, { BACKEND_ORIGIN: 'http://127.0.0.1:4000' })
    expect(response.status).toBe(200)
  })

  it('should proxy /api and /v1 paths to the backend', async () => {
    const request = new Request('http://localhost:3000/api/permit2/health')
    const response = await onRequest(createContext(request))

    expect(mockedProxyRequestToBackend).toHaveBeenCalledWith(request, { BACKEND_ORIGIN: 'http://127.0.0.1:4000' })
    expect(await response.text()).toBe('proxied')
  })

  it('should not proxy dedicated cloud function API routes', async () => {
    const next = jest.fn().mockResolvedValue(new Response('next', { status: 200 }))
    const request = new Request('http://localhost:3000/api/image/tokens/ethereum/NATIVE')
    const response = await onRequest(createContext(request, next))

    expect(mockedProxyRequestToBackend).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalled()
    expect(await response.text()).toBe('next')
  })

  it('should call next for SPA routes', async () => {
    const next = jest.fn().mockResolvedValue(new Response('spa', { status: 200 }))
    const request = new Request('http://localhost:3000/swap')
    const response = await onRequest(createContext(request, next))

    expect(mockedProxyRequestToBackend).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalled()
    expect(await response.text()).toBe('spa')
  })

  it('should return 502 when backend proxy throws', async () => {
    mockedProxyRequestToBackend.mockRejectedValueOnce(new Error('connection refused'))
    const request = new Request('http://localhost:3000/v1/statsig-proxy')
    const response = await onRequest(createContext(request))

    expect(response.status).toBe(502)
    expect(await response.text()).toBe('connection refused')
  })
})
