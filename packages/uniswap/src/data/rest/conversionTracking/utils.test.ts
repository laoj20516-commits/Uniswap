import * as restBase from 'uniswap/src/data/rest/base'
import {
  CONVERSION_LEADS_EXTERNAL_COOKIE_DOMAIN,
  CONVERSION_LEADS_EXTERNAL_COOKIE_NAME,
} from 'uniswap/src/data/rest/conversionTracking/constants'
import { PlatformIdType } from 'uniswap/src/data/rest/conversionTracking/types'
import {
  getConversionProxyApiBaseUrl,
  getExternalConversionLeadsCookie,
} from 'uniswap/src/data/rest/conversionTracking/utils'

describe('getExternalConversionLeadsCookie', () => {
  let cookieStore: string
  let originalCookieDescriptor: PropertyDescriptor | undefined

  beforeAll(() => {
    originalCookieDescriptor = Object.getOwnPropertyDescriptor(document, 'cookie')
  })

  beforeEach(() => {
    cookieStore = ''
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      enumerable: true,
      get() {
        return cookieStore
      },
      set(value: string) {
        if (value.includes('expires=Thu, 01 Jan 1970')) {
          cookieStore = cookieStore
            .split('; ')
            .filter((part) => !part.startsWith(`${CONVERSION_LEADS_EXTERNAL_COOKIE_NAME}=`))
            .join('; ')
          return
        }
        cookieStore = value
      },
    })
  })

  afterEach(() => {
    if (originalCookieDescriptor) {
      Object.defineProperty(document, 'cookie', originalCookieDescriptor)
    }
  })

  it('returns void when cookie is missing', () => {
    expect(getExternalConversionLeadsCookie()).toBeUndefined()
  })

  it('returns { key, value } when cookie has valid JSON from external subdomain', () => {
    document.cookie = `${CONVERSION_LEADS_EXTERNAL_COOKIE_NAME}=${JSON.stringify({
      [PlatformIdType.Reddit]: 'reddit-lead-123',
    })}; Path=/; domain=${CONVERSION_LEADS_EXTERNAL_COOKIE_DOMAIN}`

    const result = getExternalConversionLeadsCookie()

    expect(result).toEqual({
      key: PlatformIdType.Reddit,
      value: 'reddit-lead-123',
    })
  })

  it('returns void when cookie value is invalid JSON', () => {
    document.cookie = `${CONVERSION_LEADS_EXTERNAL_COOKIE_NAME}=not-valid-json; Path=/; domain=${CONVERSION_LEADS_EXTERNAL_COOKIE_DOMAIN}`

    const result = getExternalConversionLeadsCookie()

    expect(result).toBeUndefined()
  })

  it('returns first key/value when cookie has multiple platform keys', () => {
    document.cookie = `${CONVERSION_LEADS_EXTERNAL_COOKIE_NAME}=${JSON.stringify({
      [PlatformIdType.Google]: 'google-lead',
      [PlatformIdType.Reddit]: 'reddit-lead',
    })}; Path=/; domain=${CONVERSION_LEADS_EXTERNAL_COOKIE_DOMAIN}`

    const result = getExternalConversionLeadsCookie()

    expect(result).toBeDefined()
    expect([PlatformIdType.Google, PlatformIdType.Reddit]).toContain(result!.key)
    expect(['google-lead', 'reddit-lead']).toContain(result!.value)
  })
})

describe('getConversionProxyApiBaseUrl', () => {
  const envRecord = process.env as Record<string, string | undefined>
  const KEY = 'REACT_APP_CONVERSION_PROXY_URL'
  const ORIG = envRecord[KEY]

  beforeEach(() => {
    if (ORIG === undefined) {
      delete envRecord[KEY]
    } else {
      envRecord[KEY] = ORIG
    }
  })

  afterEach(() => {
    jest.restoreAllMocks()
    if (ORIG === undefined) {
      delete envRecord[KEY]
    } else {
      envRecord[KEY] = ORIG
    }
  })

  it('should use REACT_APP_CONVERSION_PROXY_URL when set and strip trailing slash', () => {
    envRecord[KEY] = 'https://custom.example/proxy/'
    expect(getConversionProxyApiBaseUrl()).toBe('https://custom.example/proxy')
  })

  it('should trim REACT_APP_CONVERSION_PROXY_URL', () => {
    envRecord[KEY] = '  https://custom.example  '
    expect(getConversionProxyApiBaseUrl()).toBe('https://custom.example')
  })

  it('should delegate to getConnectRpcBaseUrl when using local Connect v2 resolution path', () => {
    envRecord[KEY] = ''
    const spy = jest
      .spyOn(restBase, 'getConnectRpcBaseUrl')
      .mockReturnValue('http://delegated.example/v2')
    expect(getConversionProxyApiBaseUrl()).toBe('http://delegated.example/v2')
    expect(spy).toHaveBeenCalled()
  })
})
