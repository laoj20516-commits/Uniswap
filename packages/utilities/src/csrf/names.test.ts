import {
  CSRF_API_LEGACY_PATH,
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  CSRF_PATH_SEGMENT,
  CSRF_ROUTE_PATH,
  CSRF_TRADING_ABSOLUTE_PATH,
  CSRF_TRADING_RELATIVE_PATH,
  urlLooksLikeCsrfTokenEndpoint,
} from 'utilities/src/csrf/names'

describe('csrf names', () => {
  it('keeps cookie, header, and path segment aligned', () => {
    expect(CSRF_COOKIE_NAME).toBe(CSRF_PATH_SEGMENT)
    expect(CSRF_HEADER_NAME).toBe(`x-${CSRF_PATH_SEGMENT}`)
    expect(CSRF_ROUTE_PATH).toBe(`/${CSRF_PATH_SEGMENT}`)
    expect(CSRF_TRADING_RELATIVE_PATH).toBe(`/trading/${CSRF_PATH_SEGMENT}`)
    expect(CSRF_API_LEGACY_PATH).toBe(`/api/${CSRF_PATH_SEGMENT}`)
    expect(CSRF_TRADING_ABSOLUTE_PATH).toBe(`/api/trading/${CSRF_PATH_SEGMENT}`)
  })

  it('detects csrf bootstrap URLs', () => {
    expect(urlLooksLikeCsrfTokenEndpoint('/trading/csrf-token')).toBe(true)
    expect(urlLooksLikeCsrfTokenEndpoint('/api/trading/csrf-token')).toBe(true)
    expect(urlLooksLikeCsrfTokenEndpoint('/v1/quote')).toBe(false)
  })
})
