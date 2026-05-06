import {
  ALL_NETWORKS_ARG,
  getConnectRestFixtureBaseUrl,
  isAggregatedAllNetworksExploreChainId,
  isConnectRestExploreForceBackendMode,
  isConnectRestExploreFixtureActive,
  isConnectRestExploreFixtureEnabled,
  isConnectRestFixtureUseChain1ForAllNetworks,
  resolveChainIdForExploreRestFixture,
  shouldServeExploreConnectRestFixtureForChainId,
} from 'uniswap/src/data/rest/fixtures/connectRestFixtureEnv'
import {
  assignGlobalWindowForTest,
  clearGlobalWindowForTest,
  restoreGlobalWindowAfterTest,
} from 'uniswap/src/test/assignGlobalWindowForTest'

const FIXTURE_ENV = 'REACT_APP_CONNECT_REST_EXPLORE_FIXTURE'
const BASE_ENV = 'REACT_APP_CONNECT_REST_FIXTURE_BASE_URL'
const CHAIN1_FOR_ALL_ENV = 'REACT_APP_CONNECT_REST_FIXTURE_USE_CHAIN1_FOR_ALL_NETWORKS'
const SOURCE_ENV = 'REACT_APP_CONNECT_REST_EXPLORE_SOURCE'

/** `ProcessEnv` index signature is read-only in TS; tests mutate via a widened record. */
function envVar(key: string): string | undefined {
  return (process.env as Record<string, string | undefined>)[key]
}

function setEnv(key: string, value: string | undefined): void {
  const e = process.env as Record<string, string | undefined>
  if (value === undefined) {
    delete e[key]
  } else {
    e[key] = value
  }
}

describe('connectRestFixtureEnv', () => {
  const originalFixture = envVar(FIXTURE_ENV)
  const originalBase = envVar(BASE_ENV)
  const originalChain1ForAll = envVar(CHAIN1_FOR_ALL_ENV)
  const originalSource = envVar(SOURCE_ENV)
  const originalWindow = globalThis.window

  afterEach(() => {
    setEnv(FIXTURE_ENV, originalFixture)
    setEnv(BASE_ENV, originalBase)
    setEnv(CHAIN1_FOR_ALL_ENV, originalChain1ForAll)
    setEnv(SOURCE_ENV, originalSource)
    restoreGlobalWindowAfterTest(originalWindow)
  })

  it('should treat fixture mode as enabled only for 1 or true', () => {
    setEnv(FIXTURE_ENV, undefined)
    expect(isConnectRestExploreFixtureEnabled()).toBe(false)

    setEnv(FIXTURE_ENV, '0')
    expect(isConnectRestExploreFixtureEnabled()).toBe(false)

    setEnv(FIXTURE_ENV, 'true')
    expect(isConnectRestExploreFixtureEnabled()).toBe(true)

    setEnv(FIXTURE_ENV, '1')
    expect(isConnectRestExploreFixtureEnabled()).toBe(true)
  })

  it('should prefer explicit base URL and strip trailing slash', () => {
    setEnv(FIXTURE_ENV, 'true')
    setEnv(BASE_ENV, 'https://cdn.example/fixtures/')
    expect(getConnectRestFixtureBaseUrl()).toBe('https://cdn.example/fixtures')
    expect(isConnectRestExploreFixtureActive()).toBe(true)
  })

  it('should be inactive when flag on but base URL resolves empty', () => {
    setEnv(FIXTURE_ENV, 'true')
    setEnv(BASE_ENV, undefined)
    clearGlobalWindowForTest()
    expect(getConnectRestFixtureBaseUrl()).toBe('')
    expect(isConnectRestExploreFixtureActive()).toBe(false)
  })

  it('should use window.origin when explicit base unset', () => {
    setEnv(FIXTURE_ENV, 'true')
    setEnv(BASE_ENV, undefined)
    assignGlobalWindowForTest({ location: { origin: 'https://app.test' } })
    expect(getConnectRestFixtureBaseUrl()).toBe('https://app.test/connect-rest-fixtures')
    expect(isConnectRestExploreFixtureActive()).toBe(true)
  })

  it('should force live backend mode when source is backend/live/connectrpc', () => {
    setEnv(FIXTURE_ENV, 'true')
    setEnv(BASE_ENV, 'https://cdn.example/fixtures')

    setEnv(SOURCE_ENV, 'backend')
    expect(isConnectRestExploreForceBackendMode()).toBe(true)
    expect(isConnectRestExploreFixtureActive()).toBe(false)

    setEnv(SOURCE_ENV, 'live')
    expect(isConnectRestExploreForceBackendMode()).toBe(true)
    expect(isConnectRestExploreFixtureActive()).toBe(false)

    setEnv(SOURCE_ENV, 'connectrpc')
    expect(isConnectRestExploreForceBackendMode()).toBe(true)
    expect(isConnectRestExploreFixtureActive()).toBe(false)
  })

  it('should not force backend mode for empty or unknown source', () => {
    setEnv(SOURCE_ENV, undefined)
    expect(isConnectRestExploreForceBackendMode()).toBe(false)
    setEnv(SOURCE_ENV, 'fixtures')
    expect(isConnectRestExploreForceBackendMode()).toBe(false)
  })

  it('should treat chain1-for-ALL_NETWORKS as opt-in only', () => {
    setEnv(CHAIN1_FOR_ALL_ENV, undefined)
    expect(isConnectRestFixtureUseChain1ForAllNetworks()).toBe(false)
    setEnv(CHAIN1_FOR_ALL_ENV, 'false')
    expect(isConnectRestFixtureUseChain1ForAllNetworks()).toBe(false)
    setEnv(CHAIN1_FOR_ALL_ENV, 'true')
    expect(isConnectRestFixtureUseChain1ForAllNetworks()).toBe(true)
    setEnv(CHAIN1_FOR_ALL_ENV, '1')
    expect(isConnectRestFixtureUseChain1ForAllNetworks()).toBe(true)
  })

  it('should keep ALL_NETWORKS fixture chain by default', () => {
    setEnv(CHAIN1_FOR_ALL_ENV, undefined)
    expect(resolveChainIdForExploreRestFixture(ALL_NETWORKS_ARG)).toBe(ALL_NETWORKS_ARG)
    expect(resolveChainIdForExploreRestFixture('all_networks')).toBe('all_networks')
    expect(resolveChainIdForExploreRestFixture('137')).toBe('137')
    expect(resolveChainIdForExploreRestFixture(undefined)).toBe(undefined)
  })

  it('should resolve ALL_NETWORKS fixture chain to 1 when compact mode on', () => {
    setEnv(CHAIN1_FOR_ALL_ENV, 'true')
    expect(resolveChainIdForExploreRestFixture(ALL_NETWORKS_ARG)).toBe('1')
    expect(resolveChainIdForExploreRestFixture('all_networks')).toBe('1')
  })

  it('should align localhost vs 127.0.0.1 explicit fixture base with page origin', () => {
    setEnv(FIXTURE_ENV, 'true')
    setEnv(BASE_ENV, 'http://localhost:3000/connect-rest-fixtures')
    assignGlobalWindowForTest({ location: { origin: 'http://127.0.0.1:3000' } })
    expect(getConnectRestFixtureBaseUrl()).toBe('http://127.0.0.1:3000/connect-rest-fixtures')
  })

  it('should detect aggregated ALL_NETWORKS chain id', () => {
    expect(isAggregatedAllNetworksExploreChainId(ALL_NETWORKS_ARG)).toBe(true)
    expect(isAggregatedAllNetworksExploreChainId('all_networks')).toBe(true)
    expect(isAggregatedAllNetworksExploreChainId('1')).toBe(false)
    expect(isAggregatedAllNetworksExploreChainId(undefined)).toBe(false)
    expect(isAggregatedAllNetworksExploreChainId('')).toBe(false)
  })

  it('should serve explore fixture for ALL_NETWORKS when fixture mode active', () => {
    setEnv(FIXTURE_ENV, 'true')
    setEnv(BASE_ENV, undefined)
    assignGlobalWindowForTest({ location: { origin: 'https://app.test' } })
    expect(shouldServeExploreConnectRestFixtureForChainId(ALL_NETWORKS_ARG)).toBe(true)
    expect(shouldServeExploreConnectRestFixtureForChainId('1')).toBe(true)
  })

  it('should not serve explore fixture when fixture mode inactive', () => {
    setEnv(FIXTURE_ENV, undefined)
    assignGlobalWindowForTest({ location: { origin: 'https://app.test' } })
    expect(shouldServeExploreConnectRestFixtureForChainId('1')).toBe(false)
  })
})
