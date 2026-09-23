jest.mock('uniswap/src/config', () => ({
  config: {
    apiBaseUrlV2Override: '',
  },
}))

import {
  ALL_NETWORKS_ARG,
  getConnectRpcBaseUrl,
  restQueryEnabled,
} from 'uniswap/src/data/rest/base'
import {
  assignGlobalWindowForTest,
  clearGlobalWindowForTest,
  restoreGlobalWindowAfterTest,
} from 'uniswap/src/test/assignGlobalWindowForTest'

describe('data/rest/base', () => {
  const originalWindow = globalThis.window

  afterEach(() => {
    restoreGlobalWindowAfterTest(originalWindow)
  })

  it('should expose ALL_NETWORKS_ARG for Connect chainId aggregation', () => {
    expect(ALL_NETWORKS_ARG).toBe('ALL_NETWORKS')
  })

  it('should return restQueryEnabled true only when input is truthy and enabled', () => {
    expect(restQueryEnabled({ chainId: '1' }, true)).toBe(true)
    expect(restQueryEnabled({ chainId: '1' }, false)).toBe(false)
    expect(restQueryEnabled(undefined, true)).toBe(false)
    expect(restQueryEnabled(null, true)).toBe(false)
  })

  it('should return /v2 when window is undefined (SSR / RN test)', () => {
    clearGlobalWindowForTest()
    expect(getConnectRpcBaseUrl()).toBe('/v2')
  })

  it('should build localhost Connect baseUrl from current page location', () => {
    assignGlobalWindowForTest({
      location: {
        hostname: 'localhost',
        protocol: 'http:',
        port: '3000',
      },
    })
    expect(getConnectRpcBaseUrl()).toBe('http://localhost:3000/v2')
  })

  it('should mirror 127.0.0.1 host without forcing localhost', () => {
    assignGlobalWindowForTest({
      location: {
        hostname: '127.0.0.1',
        protocol: 'http:',
        port: '4173',
      },
    })
    expect(getConnectRpcBaseUrl()).toBe('http://127.0.0.1:4173/v2')
  })
})
