import { setProcessEnvForTests } from 'utilities/src/environment/nodeProcessEnv'
import {
  isLocalStatsigBackendMode,
  isProductionStatsigGatingProxyUrl,
  LOCAL_GATING_API_MOUNT,
  REACT_APP_GATING_USE_LOCAL_KEY,
} from 'utilities/src/environment/statsigGatingEnv'

describe('statsigGatingEnv', () => {
  const savedGatingUseLocal = process.env[REACT_APP_GATING_USE_LOCAL_KEY]

  afterEach(() => {
    setProcessEnvForTests(REACT_APP_GATING_USE_LOCAL_KEY, savedGatingUseLocal)
  })

  it('should detect production gating gateway host', () => {
    expect(
      isProductionStatsigGatingProxyUrl(
        `https://gating.interface.gateway.uniswap.org/v1/statsig-proxy`,
      ),
    ).toBe(true)
    expect(isProductionStatsigGatingProxyUrl(LOCAL_GATING_API_MOUNT)).toBe(false)
  })

  it('should return true for relative /v1/statsig-proxy', () => {
    expect(isLocalStatsigBackendMode('/v1/statsig-proxy')).toBe(true)
  })

  it('should return true for /api/gating when REACT_APP_GATING_USE_LOCAL=1', () => {
    setProcessEnvForTests(REACT_APP_GATING_USE_LOCAL_KEY, '1')
    expect(isLocalStatsigBackendMode('/api/gating')).toBe(true)
  })

  it('should return false for production gateway host even when REACT_APP_GATING_USE_LOCAL=1', () => {
    setProcessEnvForTests(REACT_APP_GATING_USE_LOCAL_KEY, '1')
    expect(
      isLocalStatsigBackendMode('https://gating.interface.gateway.uniswap.org/v1/statsig-proxy'),
    ).toBe(false)
  })

  it('should return false for /api/gating when REACT_APP_GATING_USE_LOCAL=0', () => {
    setProcessEnvForTests(REACT_APP_GATING_USE_LOCAL_KEY, '0')
    expect(isLocalStatsigBackendMode('/api/gating')).toBe(false)
  })

  it('should return false for /api/gating when REACT_APP_GATING_USE_LOCAL is unset (production parity default)', () => {
    setProcessEnvForTests(REACT_APP_GATING_USE_LOCAL_KEY, undefined)
    expect(isLocalStatsigBackendMode('/api/gating')).toBe(false)
  })
})
