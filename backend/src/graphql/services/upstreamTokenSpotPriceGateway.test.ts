/**
 * USD spot upstream price fallback for quote synthesis (production TokenSpotPrice parity).
 *
 * Run: yarn workspace backend test --testPathPattern="usdSpotUpstream"
 */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Chain as ChainEnum } from '../../types/graphql.js'

jest.mock('../../utils/logger.js', () => {
  const logStub = {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  }
  return {
    __esModule: true,
    default: logStub,
    getLogger: () => logStub,
  }
})

jest.mock('../queries/interface/readUniswapDataApiMirrorGraphql.js', () => ({
  readUniswapDataApiMirrorGraphql: jest.fn(() => 'query TokenSpotPrice { token { id } }'),
}))

jest.mock('./upstreamTokenPriceGateway.js', () => ({
  officialInterfaceTokenPriceAddress: jest.fn((_: unknown, addr: string) => addr.toLowerCase()),
  fetchPriceHistoryPointsFromUpstreamGateway: jest.fn(),
}))

jest.mock('./tokenMarketUpstreamEnv.js', () => ({
  __esModule: true,
  readTokenMarketUpstreamEnv: () => ({
    fallbackEnabled: true,
    graphqlUrl: 'https://graphql.interface.gateway.uniswap.org/v1/graphql',
    minPoints: 40,
    origin: 'https://app.uniswap.org',
    timeoutMs: 12_000,
  }),
}))

jest.mock('axios', () => ({
  __esModule: true,
  default: {
    post: jest.fn(),
  },
}))

import axios from 'axios'
import { fetchPriceHistoryPointsFromUpstreamGateway } from './upstreamTokenPriceGateway.js'
import { fetchUsdSpotPriceFromUpstreamGateway } from './upstreamTokenSpotPriceGateway.js'

const axiosPost = axios.post as jest.MockedFunction<typeof axios.post>
const fetchHistory = fetchPriceHistoryPointsFromUpstreamGateway as jest.MockedFunction<
  typeof fetchPriceHistoryPointsFromUpstreamGateway
>

beforeEach(() => {
  axiosPost.mockReset()
  fetchHistory.mockReset()
})

describe('fetchUsdSpotPriceFromUpstreamGateway', () => {
  it('should return USD price from mirrored TokenSpotPrice gateway response', async () => {
    axiosPost.mockResolvedValueOnce({
      data: {
        data: {
          token: {
            project: {
              markets: [{ currency: 'USD', price: { value: 0.42 } }],
            },
          },
        },
      },
    } as never)

    const price = await fetchUsdSpotPriceFromUpstreamGateway(
      ChainEnum.Bnb,
      '0x4fa7c69a7b69f8bc48233024d546bc299d6b03bf',
    )

    expect(price).toBe(0.42)
    expect(fetchHistory).not.toHaveBeenCalled()
  })

  it('should return null when TokenSpotPrice has no price (no TokenPrice history fallback)', async () => {
    axiosPost.mockResolvedValueOnce({
      data: { data: { token: { project: { markets: [] } } } },
    } as never)

    const price = await fetchUsdSpotPriceFromUpstreamGateway(
      ChainEnum.Bnb,
      '0x4fa7c69a7b69f8bc48233024d546bc299d6b03bf',
    )

    expect(price).toBeNull()
    expect(fetchHistory).not.toHaveBeenCalled()
  })
})
