jest.mock('uniswap/src/data/rest/fixtures/connectRestFixtureEnv', () => ({
  getConnectRestFixtureBaseUrl: jest.fn(() => 'https://fixture.example/base'),
  resolveChainIdForExploreRestFixture: jest.fn((chainId: string | undefined) => chainId),
}))

jest.mock('@uniswap/client-explore/dist/uniswap/explore/v1/service_pb', () => ({
  ExploreStatsResponse: {
    fromJson: jest.fn((data: unknown) => ({ __probe: 'ExploreStats' as const, data })),
  },
  ProtocolStatsResponse: {
    fromJson: jest.fn((data: unknown) => ({ __probe: 'ProtocolStats' as const, data })),
  },
  TokenRankingsResponse: {
    fromJson: jest.fn((data: unknown) => ({ __probe: 'TokenRankings' as const, data })),
  },
}))

import {
  ExploreStatsResponse,
  ProtocolStatsResponse,
  TokenRankingsResponse,
} from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'

import {
  fetchExploreStatsFixture,
  fetchProtocolStatsFixture,
  fetchTokenRankingsFixture,
} from 'uniswap/src/data/rest/fixtures/fetchConnectRestExploreFixture'

describe('fetchConnectRestExploreFixture', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    global.fetch = jest.fn() as unknown as typeof fetch
  })

  afterEach(() => {
    global.fetch = originalFetch
    jest.clearAllMocks()
  })

  it('should fetch ExploreStats from expected URL and pass wrapped .data to fromJson', async () => {
    const inner = { stats: {} }
    jest.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ data: inner }),
    } as Response)

    const out = await fetchExploreStatsFixture('137')
    expect(global.fetch).toHaveBeenCalledWith(
      'https://fixture.example/base/ExploreStats.chain137.json',
    )
    expect(ExploreStatsResponse.fromJson).toHaveBeenCalledWith(inner)
    expect(out).toEqual({ __probe: 'ExploreStats', data: inner })
  })

  it('should fetch ProtocolStats and TokenRankings with matching filenames', async () => {
    const p = { a: 1 }
    const t = { b: 2 }

    jest
      .mocked(global.fetch)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: p }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: t }),
      } as Response)

    await fetchProtocolStatsFixture('1')
    expect(global.fetch).toHaveBeenLastCalledWith(
      'https://fixture.example/base/ProtocolStats.chain1.json',
    )
    expect(ProtocolStatsResponse.fromJson).toHaveBeenCalledWith(p)

    await fetchTokenRankingsFixture('1')
    expect(global.fetch).toHaveBeenLastCalledWith(
      'https://fixture.example/base/TokenRankings.chain1.json',
    )
    expect(TokenRankingsResponse.fromJson).toHaveBeenCalledWith(t)
  })

  it('should throw when HTTP response is not ok', async () => {
    jest.mocked(global.fetch).mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({}),
    } as Response)

    await expect(fetchExploreStatsFixture('1')).rejects.toThrow(
      'Connect REST fixture HTTP 404 for https://fixture.example/base/ExploreStats.chain1.json',
    )
  })

  it('should throw when JSON body omits .data', async () => {
    jest.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({}),
    } as Response)

    await expect(fetchExploreStatsFixture('1')).rejects.toThrow(
      'Connect REST fixture missing .data:',
    )
  })
})
