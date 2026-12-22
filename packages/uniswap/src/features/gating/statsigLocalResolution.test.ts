import { LOCAL_STATSIG_CLIENT_SDK_KEY } from 'uniswap/src/features/gating/constants'
import { resolveStatsigApiKeyFromInputs } from 'uniswap/src/features/gating/statsigLocalResolution'
import { resolveBackendAffixedPath } from 'uniswap/src/utils/backendAffixedPath'

describe('resolveStatsigApiKeyFromInputs (local Statsig / config parity)', () => {
  it('should return explicit API key and never local placeholder when set', () => {
    expect(
      resolveStatsigApiKeyFromInputs({
        explicitApiKey: 'client-xxx',
        proxyOverride: '',
        backendBase: 'http://localhost:4000',
      }),
    ).toBe('client-xxx')
  })

  it('should use local placeholder when backend is loopback and no explicit key', () => {
    expect(
      resolveStatsigApiKeyFromInputs({
        explicitApiKey: '',
        proxyOverride: '',
        backendBase: 'http://localhost:4000',
      }),
    ).toBe(LOCAL_STATSIG_CLIENT_SDK_KEY)
    expect(
      resolveStatsigApiKeyFromInputs({
        explicitApiKey: '',
        proxyOverride: '',
        backendBase: 'http://127.0.0.1:4000/',
      }),
    ).toBe(LOCAL_STATSIG_CLIENT_SDK_KEY)
  })

  it('should use local placeholder when STATSIG_PROXY_URL_OVERRIDE-style URL is localhost', () => {
    expect(
      resolveStatsigApiKeyFromInputs({
        explicitApiKey: '',
        proxyOverride: 'http://localhost:4000/v1/statsig-proxy',
        backendBase: '',
      }),
    ).toBe(LOCAL_STATSIG_CLIENT_SDK_KEY)
  })

  it('should use local placeholder when proxy override ends with /v1/statsig-proxy (config.ts parity)', () => {
    expect(
      resolveStatsigApiKeyFromInputs({
        explicitApiKey: '',
        proxyOverride: 'https://example.test/v1/statsig-proxy',
        backendBase: '',
      }),
    ).toBe(LOCAL_STATSIG_CLIENT_SDK_KEY)
  })

  it('should return empty string when no key and non-loopback backend and no local proxy hint', () => {
    expect(
      resolveStatsigApiKeyFromInputs({
        explicitApiKey: '',
        proxyOverride: '',
        backendBase: 'https://api.example.com',
      }),
    ).toBe('')
    expect(
      resolveStatsigApiKeyFromInputs({
        explicitApiKey: '',
        proxyOverride: '',
        backendBase: '',
      }),
    ).toBe('')
  })
})

describe('Statsig proxy URL (CRA localhost + setupProxy)', () => {
  it('should resolve to relative /v1/statsig-proxy when page and backend are loopback', () => {
    expect(resolveBackendAffixedPath('/v1/statsig-proxy', 'http://localhost:4000', 'localhost')).toBe(
      '/v1/statsig-proxy',
    )
  })
})
