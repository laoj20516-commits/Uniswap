jest.mock('uniswap/src/data/rest/fixtures/connectRestFixtureEnv', () => {
  const actual = jest.requireActual<
    typeof import('uniswap/src/data/rest/fixtures/connectRestFixtureEnv')
  >('uniswap/src/data/rest/fixtures/connectRestFixtureEnv')
  return {
    ...actual,
    isConnectRestExploreFixtureActive: jest.fn(() => false),
    getConnectRestFixtureBaseUrl: jest.fn(() => 'http://localhost/connect-rest-fixtures'),
  }
})

import { waitFor } from '@testing-library/react-native'
import {
  getConnectRestFixtureBaseUrl,
  isConnectRestExploreFixtureActive,
} from 'uniswap/src/data/rest/fixtures/connectRestFixtureEnv'
import { usePoolsRestFixtureBranch } from 'uniswap/src/data/rest/restFixtureBranch'
import { renderHook } from 'uniswap/src/test/test-utils'

const envMocks = {
  isConnectRestExploreFixtureActive: isConnectRestExploreFixtureActive as jest.MockedFunction<
    typeof isConnectRestExploreFixtureActive
  >,
  getConnectRestFixtureBaseUrl: getConnectRestFixtureBaseUrl as jest.MockedFunction<
    typeof getConnectRestFixtureBaseUrl
  >,
}

describe('usePoolsRestFixtureBranch', () => {
  const originalFetch = global.fetch
  let baseSeq = 0

  beforeEach(() => {
    global.fetch = jest.fn() as unknown as typeof fetch
    envMocks.isConnectRestExploreFixtureActive.mockReturnValue(false)
    baseSeq += 1
    envMocks.getConnectRestFixtureBaseUrl.mockReturnValue(
      `http://localhost/connect-rest-fixtures-${baseSeq}`,
    )
  })

  afterEach(() => {
    global.fetch = originalFetch
    jest.clearAllMocks()
  })

  it('should enable live branch only when fixtures inactive', () => {
    const { result, rerender } = renderHook(
      (basename: string | null, live: boolean) => usePoolsRestFixtureBranch(basename, live),
      { initialProps: ['GetPair.hash.json', true] as [string | null, boolean] },
    )

    expect(result.current.useLiveBranch).toBe(true)
    expect(result.current.useFixtureBranch).toBe(false)

    rerender(['GetPair.hash.json', false])
    expect(result.current.useLiveBranch).toBe(false)
    expect(result.current.useFixtureBranch).toBe(false)
  })

  it('should prefer fixture branch when basename is listed in index', async () => {
    envMocks.isConnectRestExploreFixtureActive.mockReturnValue(true)
    jest.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ files: ['GetPair.hash.json'] }),
    } as Response)

    const { result } = renderHook(
      (basename: string | null, live: boolean) => usePoolsRestFixtureBranch(basename, live),
      { initialProps: ['GetPair.hash.json', true] as [string | null, boolean] },
    )

    await waitFor(() => {
      expect(result.current.useFixtureBranch).toBe(true)
    })
    expect(result.current.useLiveBranch).toBe(false)
  })

  it('should stay fixture-only when basename missing from index', async () => {
    envMocks.isConnectRestExploreFixtureActive.mockReturnValue(true)
    jest.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ files: ['other.json'] }),
    } as Response)

    const { result } = renderHook(
      (basename: string | null, live: boolean) => usePoolsRestFixtureBranch(basename, live),
      { initialProps: ['GetPair.missing.json', true] as [string | null, boolean] },
    )

    await waitFor(() => {
      expect(result.current.missingFixture).toBe(true)
    })
    expect(result.current.useLiveBranch).toBe(false)
    expect(result.current.useFixtureBranch).toBe(false)
    expect(result.current.missingFixtureMessage).toContain('GetPair.missing.json')
  })
})
