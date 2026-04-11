import {
  getConnectRestFixtureBaseUrl,
  isConnectRestExploreFixtureActive,
  isConnectRestExploreFixtureEnabled,
} from 'uniswap/src/data/rest/fixtures/connectRestFixtureEnv'
import {
  assignGlobalWindowForTest,
  clearGlobalWindowForTest,
  restoreGlobalWindowAfterTest,
} from 'uniswap/src/test/assignGlobalWindowForTest'

const FIXTURE_ENV = 'REACT_APP_CONNECT_REST_EXPLORE_FIXTURE'
const BASE_ENV = 'REACT_APP_CONNECT_REST_FIXTURE_BASE_URL'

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
  const originalWindow = globalThis.window

  afterEach(() => {
    setEnv(FIXTURE_ENV, originalFixture)
    setEnv(BASE_ENV, originalBase)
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
})
