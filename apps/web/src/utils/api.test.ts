import type { InternalAxiosRequestConfig } from 'axios'
import api from 'utils/api'
import {
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  CSRF_TRADING_RELATIVE_PATH,
  refreshToken,
} from 'utils/csrf'
import { mocked } from 'test-utils/mocked'

jest.mock('utils/csrf', () => {
  const actual = jest.requireActual<typeof import('utils/csrf')>('utils/csrf')
  return {
    ...actual,
    refreshToken: jest.fn(actual.refreshToken),
  }
})

function mutableEnv(): Record<string, string | undefined> {
  return process.env as Record<string, string | undefined>
}

describe('api axios instance', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    delete mutableEnv().REACT_APP_API_KEY
    document.cookie = `${CSRF_COOKIE_NAME}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`
  })

  it('creates api instance with /api baseURL and axios XSRF cookie/header names', async () => {
    expect(api.defaults.baseURL).toBe('/api')
    expect(api.defaults.withCredentials).toBe(true)
    expect(api.defaults.xsrfCookieName).toBe(CSRF_COOKIE_NAME)
    expect(api.defaults.xsrfHeaderName).toBe(CSRF_HEADER_NAME)
  })

  it('adds csrf and metadata headers for regular backend request when cookie is present', async () => {
    mutableEnv().REACT_APP_API_KEY = 'test-api-key'
    document.cookie = `${CSRF_COOKIE_NAME}=csrf-from-cookie; path=/;`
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
    expect(seenConfig?.headers.get(CSRF_HEADER_NAME)).toBe('csrf-from-cookie')
    expect(seenConfig?.headers.get('x-api-key')).toBe('test-api-key')
    expect(seenConfig?.headers.get('x-request-source')).toBe('web')
    expect(seenConfig?.headers.get('x-app-version')).toBe('1.0.0')
    api.defaults.adapter = originalAdapter
  })

  it('does not re-enter getCsrfToken on csrf bootstrap request', async () => {
    document.cookie = `${CSRF_COOKIE_NAME}=csrf-from-cookie; path=/;`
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

    await api.get(CSRF_TRADING_RELATIVE_PATH)

    expect(seenConfig?.headers.get(CSRF_HEADER_NAME)).toBeUndefined()
    api.defaults.adapter = originalAdapter
  })

  it('retries once on 403 for non-csrf requests after refreshing token', async () => {
    document.cookie = `${CSRF_COOKIE_NAME}=csrf-from-cookie; path=/;`
    mocked(refreshToken).mockResolvedValueOnce('refreshed-csrf')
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
    expect(refreshToken).toHaveBeenCalled()
    api.defaults.adapter = originalAdapter
  })
})
