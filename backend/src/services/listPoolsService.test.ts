/**
 * ListPoolsService unit tests — V4 StateView fallback + Create-compatible Pool shape.
 */

import { describe, expect, it, jest, beforeEach } from '@jest/globals'
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { ListPoolsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb.js'

jest.mock('./v4PoolStateViewService.js', () => ({
  fetchV4PoolStateFromStateView: jest.fn(),
  fetchV4PoolSlot0FromStateView: jest.fn(),
  fetchV4PoolSpotPricesFromStateView: jest.fn(),
  normalizeV4PoolIdBytes32: jest.fn((id: string) =>
    /^0x[0-9a-f]{64}$/i.test(id) ? id.toLowerCase() : null,
  ),
}))

jest.mock('../graphql/services/localDataService.js', () => ({
  getLocalPoolsByChainId: jest.fn(() => []),
  getLocalPoolsForTokenPair: jest.fn(() => []),
}))

jest.mock('../graphql/services/listPoolsService.subgraph.js', () => ({
  fetchPoolsFromSubgraph: jest.fn(async () => []),
}))

jest.mock('../utils/shouldScheduleModuleCleanup.js', () => ({
  shouldScheduleModuleCleanup: () => false,
}))

import { fetchV4PoolStateFromStateView } from './v4PoolStateViewService.js'
import { getLocalPoolsForTokenPair } from '../graphql/services/localDataService.js'
import { getListPools } from './listPoolsService.js'
import { computeV4PoolIdFromPoolKey } from './v4PoolKeyUtils.js'

const mockedStateView = fetchV4PoolStateFromStateView as jest.MockedFunction<
  typeof fetchV4PoolStateFromStateView
>
const mockedLocalPair = getLocalPoolsForTokenPair as jest.MockedFunction<typeof getLocalPoolsForTokenPair>

describe('getListPools V3 local tickSpacing', () => {
  beforeEach(() => {
    mockedStateView.mockReset()
    mockedLocalPair.mockReset()
    mockedLocalPair.mockReturnValue([])
  })

  it('should set V3 tickSpacing from fee via TICK_SPACINGS (not 0)', async () => {
    const wbtc = '0x2260fac5e5542a1ff1381c32f1a44bc2c5996c59'
    const weth = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
    mockedLocalPair.mockReturnValueOnce([
      {
        id: '1:0xcbcdf9626bc03e24f779434178a73a0b4bad62ed',
        chain: 'ETHEREUM',
        chainId: 1,
        protocolVersion: 'V3',
        address: '0xcbcdf9626bc03e24f779434178a73a0b4bad62ed',
        feeTier: 3000,
        tick: 0,
        liquidity: '1000',
        sqrtPrice: '79228162514264337593543950336',
        totalValueLockedUSD: { value: 1_000_000, currency: 'USD' },
        token0: {
          id: `1:${wbtc}`,
          address: wbtc,
          chain: 'ETHEREUM',
          decimals: 8,
          name: 'Wrapped BTC',
          symbol: 'WBTC',
          standard: 'ERC20',
        },
        token1: {
          id: `1:${weth}`,
          address: weth,
          chain: 'ETHEREUM',
          decimals: 18,
          name: 'Wrapped Ether',
          symbol: 'WETH',
          standard: 'ERC20',
        },
      },
    ] as never)

    const response = await getListPools(
      {
        chainId: 1,
        token0: wbtc,
        token1: weth,
        protocolVersions: [ProtocolVersion.V3],
        pageSize: 10,
      },
      {
        enableCache: false,
        useSubgraph: false,
        enableDetailedLogging: false,
        filterTestnets: false,
        minTvlUsd: 0,
      },
    )

    expect(response.pools).toHaveLength(1)
    expect(response.pools[0]!.fee).toBe(3000)
    expect(response.pools[0]!.tickSpacing).toBe(60)
    // sqrt 1.0 → tick 0; REST tick must match sqrt for getPoolFromRest / SDK PRICE_BOUNDS
    expect(response.pools[0]!.sqrtPriceX96).toBe('79228162514264337593543950336')
    expect(response.pools[0]!.tick).toBe(0)
    expect(mockedStateView).not.toHaveBeenCalled()
  })

  it('should emit tick derived from sqrtPrice even when local JSON tick is stale', async () => {
    const wbtc = '0x2260fac5e5542a1ff1381c32f1a44bc2c5996c59'
    const weth = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
    // sqrt at tick 0, but stale tick field that would otherwise PRICE_BOUNDS
    mockedLocalPair.mockReturnValueOnce([
      {
        id: '1:0xcbcdf9626bc03e24f779434178a73a0b4bad62ed',
        chain: 'ETHEREUM',
        chainId: 1,
        protocolVersion: 'V3',
        address: '0xcbcdf9626bc03e24f779434178a73a0b4bad62ed',
        feeTier: 3000,
        tick: 999999,
        liquidity: '1000',
        sqrtPrice: '79228162514264337593543950336',
        totalValueLockedUSD: { value: 1_000_000, currency: 'USD' },
        token0: {
          id: `1:${wbtc}`,
          address: wbtc,
          chain: 'ETHEREUM',
          decimals: 8,
          name: 'Wrapped BTC',
          symbol: 'WBTC',
          standard: 'ERC20',
        },
        token1: {
          id: `1:${weth}`,
          address: weth,
          chain: 'ETHEREUM',
          decimals: 18,
          name: 'Wrapped Ether',
          symbol: 'WETH',
          standard: 'ERC20',
        },
      },
    ] as never)

    const response = await getListPools(
      {
        chainId: 1,
        token0: wbtc,
        token1: weth,
        protocolVersions: [ProtocolVersion.V3],
        pageSize: 10,
      },
      {
        enableCache: false,
        useSubgraph: false,
        enableDetailedLogging: false,
        filterTestnets: false,
        minTvlUsd: 0,
      },
    )

    expect(response.pools).toHaveLength(1)
    expect(response.pools[0]!.sqrtPriceX96).toBe('79228162514264337593543950336')
    expect(response.pools[0]!.tick).toBe(0)
  })
})

describe('getListPools V4 StateView fallback', () => {
  beforeEach(() => {
    mockedStateView.mockReset()
    mockedLocalPair.mockReset()
    mockedLocalPair.mockReturnValue([])
  })

  it('should return Create-compatible V4 Pool from StateView when Connect JSON uses PROTOCOL_VERSION_V4 string', async () => {
    const currency0 = '0x0000000000000000000000000000000000000000'
    const currency1 = '0xdac17f958d2ee523a2206206994597c13d831ec7'
    const fee = 3000
    const tickSpacing = 60
    const hooks = '0x0000000000000000000000000000000000000000'
    const poolId = computeV4PoolIdFromPoolKey({
      currency0,
      currency1,
      fee,
      tickSpacing,
      hooks,
    })

    mockedStateView.mockResolvedValueOnce({
      slot0: {
        sqrtPriceX96: '79228162514264337593543950336',
        tick: 0,
        protocolFee: 0,
        lpFee: fee,
      },
      liquidity: '1000000',
    })

    const response = await getListPools(
      {
        chainId: 1,
        token0: currency0,
        token1: currency1,
        fee,
        hooks,
        tickSpacing,
        // Connect / protobuf JSON wire format (not numeric enum)
        protocolVersions: ['PROTOCOL_VERSION_V4'] as unknown as ProtocolVersion[],
        pageSize: 10,
      },
      {
        enableCache: false,
        useSubgraph: false,
        enableDetailedLogging: false,
        filterTestnets: false,
        minTvlUsd: 0,
      },
    )

    expect(mockedStateView.mock.calls).toEqual([[1, poolId]])
    expect(response.pools).toHaveLength(1)
    expect(response.pools[0]!.poolId.toLowerCase()).toBe(poolId.toLowerCase())
    expect(response.pools[0]!.fee).toBe(fee)
    expect(response.pools[0]!.sqrtPriceX96).toBeTruthy()
  })

  it('should return Create-compatible V4 Pool from StateView when local and subgraph are empty', async () => {
    const currency0 = '0x0000000000000000000000000000000000000000'
    const currency1 = '0xdac17f958d2ee523a2206206994597c13d831ec7'
    const fee = 3000
    const tickSpacing = 60
    const hooks = '0x0000000000000000000000000000000000000000'
    const poolId = computeV4PoolIdFromPoolKey({
      currency0,
      currency1,
      fee,
      tickSpacing,
      hooks,
    })

    mockedStateView.mockResolvedValueOnce({
      slot0: {
        sqrtPriceX96: '79228162514264337593543950336',
        tick: 0,
        protocolFee: 0,
        lpFee: fee,
      },
      liquidity: '1000000',
    })

    const response = await getListPools(
      {
        chainId: 1,
        token0: currency0,
        token1: currency1,
        fee,
        hooks,
        tickSpacing,
        protocolVersions: [ProtocolVersion.V4],
        pageSize: 10,
      },
      {
        enableCache: false,
        useSubgraph: true,
        enableDetailedLogging: false,
        filterTestnets: false,
        minTvlUsd: 0,
      },
    )

    expect(mockedStateView.mock.calls).toEqual([[1, poolId]])
    expect(response).toBeInstanceOf(ListPoolsResponse)
    expect(response.pools).toHaveLength(1)
    const pool = response.pools[0]!
    expect(pool.protocolVersion).toBe(ProtocolVersion.V4)
    expect(pool.poolId.toLowerCase()).toBe(poolId.toLowerCase())
    expect(pool.fee).toBe(fee)
    expect(pool.tickSpacing).toBe(tickSpacing)
    expect(pool.sqrtPriceX96).toBe('79228162514264337593543950336')
    expect(pool.liquidity).toBe('1000000')
    expect(pool.tick).toBe(0)
    expect(pool.token0.toLowerCase()).toBe(currency0)
    expect(pool.token1.toLowerCase()).toBe(currency1)
    expect(pool.hooks?.address?.toLowerCase()).toBe(hooks)
    expect(mockedStateView).toHaveBeenCalledWith(1, poolId)
  })

  it('should return empty pools when StateView has no initialized pool', async () => {
    mockedStateView.mockResolvedValueOnce(null)

    const response = await getListPools(
      {
        chainId: 1,
        token0: '0x0000000000000000000000000000000000000000',
        token1: '0xdac17f958d2ee523a2206206994597c13d831ec7',
        fee: 3000,
        hooks: '0x0000000000000000000000000000000000000000',
        protocolVersions: [ProtocolVersion.V4],
      },
      {
        enableCache: false,
        useSubgraph: false,
        enableDetailedLogging: false,
        filterTestnets: false,
        minTvlUsd: 0,
      },
    )

    expect(response.pools).toHaveLength(0)
  })

  it('should not call StateView when fee is omitted (cannot form PoolKey)', async () => {
    const response = await getListPools(
      {
        chainId: 1,
        token0: '0x0000000000000000000000000000000000000000',
        token1: '0xdac17f958d2ee523a2206206994597c13d831ec7',
        protocolVersions: [ProtocolVersion.V4],
      },
      {
        enableCache: false,
        useSubgraph: false,
        enableDetailedLogging: false,
        filterTestnets: false,
        minTvlUsd: 0,
      },
    )

    expect(response.pools).toHaveLength(0)
    expect(mockedStateView).not.toHaveBeenCalled()
  })
})
