jest.mock('uniswap/src/data/rest/fixtures/connectRestFixtureEnv', () => ({
  getConnectRestFixtureBaseUrl: jest.fn(() => 'https://fixture.example/base'),
}))

import { fetchConnectRestFixtureWrappedData } from 'uniswap/src/data/rest/fixtures/fetchConnectRestFixtureWrappedData'

describe('fetchConnectRestFixtureWrappedData', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    global.fetch = jest.fn() as unknown as typeof fetch
  })

  afterEach(() => {
    global.fetch = originalFetch
    jest.clearAllMocks()
  })

  it('should fetch URL with basename, return .data, and strip leading slashes in basename', async () => {
    const inner = { pair: {} }
    jest.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ data: inner, _meta: { ok: true } }),
    } as Response)

    const out = await fetchConnectRestFixtureWrappedData('/GetPair.abc.json')
    expect(global.fetch).toHaveBeenCalledWith('https://fixture.example/base/GetPair.abc.json')
    expect(out).toEqual(inner)
  })

  it('should throw when HTTP is not ok', async () => {
    jest.mocked(global.fetch).mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({}),
    } as Response)

    await expect(fetchConnectRestFixtureWrappedData('x.json')).rejects.toThrow(
      'Connect REST fixture HTTP 500 for https://fixture.example/base/x.json',
    )
  })

  it('should throw when body omits .data', async () => {
    jest.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ foo: 1 }),
    } as Response)

    await expect(fetchConnectRestFixtureWrappedData('x.json')).rejects.toThrow(
      'Connect REST fixture missing .data:',
    )
  })
})
