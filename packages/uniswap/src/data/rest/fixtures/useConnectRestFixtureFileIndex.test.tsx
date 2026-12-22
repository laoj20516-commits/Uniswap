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
import {
  coerceConnectRestFixtureFileList,
  useConnectRestFixtureFileIndex,
} from 'uniswap/src/data/rest/fixtures/useConnectRestFixtureFileIndex'
import { renderHook } from 'uniswap/src/test/test-utils'

const envMocks = {
  isConnectRestExploreFixtureActive: isConnectRestExploreFixtureActive as jest.MockedFunction<
    typeof isConnectRestExploreFixtureActive
  >,
  getConnectRestFixtureBaseUrl: getConnectRestFixtureBaseUrl as jest.MockedFunction<
    typeof getConnectRestFixtureBaseUrl
  >,
}

describe('coerceConnectRestFixtureFileList', () => {
  it('treats legacy persisted Set JSON ({}) as empty list', () => {
    expect(coerceConnectRestFixtureFileList({})).toEqual([])
  })

  it('keeps string arrays and drops non-strings', () => {
    expect(coerceConnectRestFixtureFileList(['a.json', 1, 'b.json'])).toEqual(['a.json', 'b.json'])
  })

  it('reads string values from plain objects', () => {
    expect(coerceConnectRestFixtureFileList({ '0': 'x.json', x: 1 })).toEqual(['x.json'])
  })
})

describe('useConnectRestFixtureFileIndex', () => {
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

  it('should return ready with undefined files when fixture mode is off', () => {
    const { result } = renderHook(() => useConnectRestFixtureFileIndex())
    expect(result.current).toEqual({ isReady: true, files: undefined })
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('should load index into a string list when fixture mode is on', async () => {
    envMocks.isConnectRestExploreFixtureActive.mockReturnValue(true)
    jest.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ files: ['a.json', 'b.json', 1, 'c.json'] }),
    } as Response)

    const { result } = renderHook(() => useConnectRestFixtureFileIndex())

    await waitFor(() => {
      expect(result.current.isReady).toBe(true)
    })

    expect(global.fetch).toHaveBeenCalledWith(
      `http://localhost/connect-rest-fixtures-${baseSeq}/_fixture-index.json`,
    )
    expect(result.current.files).toEqual(['a.json', 'b.json', 'c.json'])
  })

  it('should yield empty list when index fetch is not ok', async () => {
    envMocks.isConnectRestExploreFixtureActive.mockReturnValue(true)
    jest.mocked(global.fetch).mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({}),
    } as Response)

    const { result } = renderHook(() => useConnectRestFixtureFileIndex())

    await waitFor(() => {
      expect(result.current.isReady).toBe(true)
    })

    expect(result.current.files).toEqual([])
  })
})
