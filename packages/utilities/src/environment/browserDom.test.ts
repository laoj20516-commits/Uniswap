import {
  DEFAULT_WEB_DEV_SERVER_PORT,
  isBrowserDomAvailable,
  isLoopbackBrowserHostname,
  isLocalWebDevServerPage,
  isSecureBrowserPage,
  scheduleIdleCallback,
} from 'utilities/src/environment/browserDom'

describe('browserDom', () => {
  it('should detect jsdom browser context', () => {
    expect(isBrowserDomAvailable()).toBe(true)
  })

  it('should reflect window.location.protocol for secure pages', () => {
    const original = window.location
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...original, protocol: 'https:' },
    })
    expect(isSecureBrowserPage()).toBe(true)

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...original, protocol: 'http:' },
    })
    expect(isSecureBrowserPage()).toBe(false)

    Object.defineProperty(window, 'location', { configurable: true, value: original })
  })

  it('should recognize loopback hostnames used by local web', () => {
    expect(isLoopbackBrowserHostname('localhost')).toBe(true)
    expect(isLoopbackBrowserHostname('127.0.0.1')).toBe(true)
    expect(isLoopbackBrowserHostname('::1')).toBe(true)
    expect(isLoopbackBrowserHostname('example.com')).toBe(false)
  })

  it('should detect default CRA web origin (loopback + port 3000)', () => {
    expect(DEFAULT_WEB_DEV_SERVER_PORT).toBe(3000)
    expect(isLocalWebDevServerPage({ hostname: 'localhost', port: '3000' })).toBe(true)
    expect(isLocalWebDevServerPage({ hostname: '127.0.0.1', port: '3000' })).toBe(true)
    expect(isLocalWebDevServerPage({ hostname: 'localhost', port: '3001' })).toBe(false)
    expect(isLocalWebDevServerPage({ hostname: 'app.uniswap.org', port: '3000' })).toBe(false)
  })

  it('should fall back to setTimeout when requestIdleCallback is unavailable', () => {
    jest.useFakeTimers()
    const callback = jest.fn()
    const original = window.requestIdleCallback
    // @ts-expect-error test stub
    delete window.requestIdleCallback

    scheduleIdleCallback(callback)
    jest.runAllTimers()
    expect(callback).toHaveBeenCalledTimes(1)

    window.requestIdleCallback = original
    jest.useRealTimers()
  })
})
