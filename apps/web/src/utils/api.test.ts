import type { InternalAxiosRequestConfig } from 'axios'
import api from 'utils/api'

function mutableEnv(): Record<string, string | undefined> {
  return process.env as Record<string, string | undefined>
}

describe('api axios instance', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    delete mutableEnv().REACT_APP_API_KEY
    document.cookie = 'csrf-token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;'
  })

  it('creates api instance with /api baseURL', async () => {
    expect(api.defaults.baseURL).toBe('/api')
    expect(api.defaults.withCredentials).toBe(true)
  })

  it('adds csrf and metadata headers for regular backend request', async () => {
    mutableEnv().REACT_APP_API_KEY = 'test-api-key'
    document.cookie = 'csrf-token=csrf-from-cookie; path=/;'
    const originalAdapter = api.defaults.adapter
    let seenConfig: InternalAxiosRequestConfig | undefined
    api.defaults.adapter = (async (config) => {
      seenConfig = config
      return {
        data: { ok: true },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      } as never
    }) as typeof api.defaults.adapter

    await api.get('/permit2/list')

    expect(seenConfig?.withCredentials).toBe(true)
    expect(seenConfig?.headers['x-csrf-token']).toBe('csrf-from-cookie')
    expect(seenConfig?.headers['x-api-key']).toBe('test-api-key')
    expect(seenConfig?.headers['x-request-source']).toBe('web')
    expect(seenConfig?.headers['x-app-version']).toBe('1.0.0')
    api.defaults.adapter = originalAdapter
  })

  it('does not re-enter getCsrfToken on csrf bootstrap request', async () => {
    document.cookie = 'csrf-token=csrf-from-cookie; path=/;'
    const originalAdapter = api.defaults.adapter
    let seenConfig: InternalAxiosRequestConfig | undefined
    api.defaults.adapter = (async (config) => {
      seenConfig = config
      return {
        data: { token: 'ok' },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      } as never
    }) as typeof api.defaults.adapter

    await api.get('/trading/csrf-token')

    expect(seenConfig?.headers['x-csrf-token']).toBeUndefined()
    api.defaults.adapter = originalAdapter
  })

  it('retries once on 403 for non-csrf requests after refreshing token', async () => {
    document.cookie = 'csrf-token=csrf-from-cookie; path=/;'
    const originalAdapter = api.defaults.adapter
    let calls = 0
    api.defaults.adapter = (async (config) => {
      calls += 1
      if (calls === 1) {
        return Promise.reject({
          response: { status: 403 },
          config,
        })
      }
      return {
        data: { ok: true },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      } as never
    }) as typeof api.defaults.adapter

    const res = await api.get('/permit2/submit')

    expect(res).toMatchObject({ data: { ok: true }, status: 200 })
    expect(calls).toBe(2)
    api.defaults.adapter = originalAdapter
  })
})
