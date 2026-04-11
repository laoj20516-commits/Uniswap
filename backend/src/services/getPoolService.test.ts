/**
 * getPoolService 单元测试
 *
 * 运行：yarn test --testPathPattern="getPoolService"
 */

import { describe, expect, it, jest, beforeAll, beforeEach } from '@jest/globals'
import { Chain } from '../types/chain.js'
import { TokenStandard } from '../types/graphql.js'
import type { LocalPoolDataSource } from '../types/dataSource.types.js'
import type { GetPoolConfig } from './config/getPoolConfig.js'

let getLocalPool: jest.Mock
let getCached: jest.Mock
let setCached: jest.Mock
let getChainFromChainId: jest.Mock
let isTestnetChainId: jest.Mock
let getGetPoolTTLMs: jest.Mock
let fetchSinglePoolFromSubgraph: jest.Mock
let Pool: new (...args: unknown[]) => any
let getPool: (request: Record<string, unknown>, config?: GetPoolConfig) => Promise<{ pool?: unknown }>

beforeAll(async () => {
  const logStub = {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    http: jest.fn(),
    verbose: jest.fn(),
    silly: jest.fn(),
  }
  await jest.unstable_mockModule('../utils/logger.js', () => ({
    __esModule: true,
    default: logStub,
    logger: logStub,
    getLogger: () => logStub,
    rawLogger: logStub,
  }))

  await jest.unstable_mockModule('../graphql/services/localDataService.js', () => ({
    getLocalPool: jest.fn(),
  }))

  await jest.unstable_mockModule('../graphql/utils/graphQLcache.js', () => ({
    getCached: jest.fn(),
    setCached: jest.fn(),
    clearExpiredEntries: jest.fn(),
  }))

  await jest.unstable_mockModule('../constants/chainAddresses.js', () => ({
    getChainFromChainId: jest.fn(() => Chain.Ethereum),
    isTestnetChainId: jest.fn(() => false),
  }))

  await jest.unstable_mockModule('./routeCacheTTL.js', () => ({
    getGetPoolTTLMs: jest.fn(() => 120_000),
  }))

  await jest.unstable_mockModule('./config/getPoolConfig.js', () => ({
    loadGetPoolConfig: jest.fn(() => ({
      enableCache: true,
      cacheTTL: 120_000,
      enableValidation: true,
      enableDetailedLogging: false,
      filterTestnets: true,
      useSubgraph: true,
      fallbackToLocalData: true,
      subgraphTimeout: 10_000,
      maxRetries: 3,
      retryDelay: 1000,
    })),
  }))

  await jest.unstable_mockModule('../graphql/utils/CacheKeyBuilder.js', () => ({
    CacheKeys: {
      getPool: ({
        chainId,
        poolId,
        protocolVersion,
      }: {
        chainId: number
        poolId: string
        protocolVersion: number
      }) => `getPool:${chainId}:${poolId.toLowerCase().trim()}:${protocolVersion}`,
    },
  }))

  await jest.unstable_mockModule('../graphql/services/getPoolService.subgraph.js', () => ({
    fetchSinglePoolFromSubgraph: jest.fn(),
  }))

  const localData = await import('../graphql/services/localDataService.js')
  const cache = await import('../graphql/utils/graphQLcache.js')
  const chainAddresses = await import('../constants/chainAddresses.js')
  const ttl = await import('./routeCacheTTL.js')
  const subgraph = await import('../graphql/services/getPoolService.subgraph.js')
  const poolsTypes = await import('@uniswap/client-pools/dist/pools/v1/types_pb.js')
  const poolService = await import('./getPoolService.js')

  getLocalPool = localData.getLocalPool as jest.Mock
  getCached = cache.getCached as jest.Mock
  setCached = cache.setCached as jest.Mock
  getChainFromChainId = chainAddresses.getChainFromChainId as jest.Mock
  isTestnetChainId = chainAddresses.isTestnetChainId as jest.Mock
  getGetPoolTTLMs = ttl.getGetPoolTTLMs as jest.Mock
  fetchSinglePoolFromSubgraph = subgraph.fetchSinglePoolFromSubgraph as jest.Mock
  Pool = poolsTypes.Pool as new (...args: unknown[]) => any
  getPool = poolService.getPool as typeof getPool
})

/** pools.v1.ProtocolVersion（与 @uniswap/client-pools types_pb 一致，避免测试文件直接 import ESM protobuf） */
const PV = {
  UNSPECIFIED: 0,
  V2: 1,
  V3: 2,
  V4: 3,
} as const

/** 与 CacheKeyBuilder.getPool 格式一致：getPool:chainId:poolIdLower:protocolVersion */
function getPoolCacheKey(chainId: number, poolId: string, protocolVersion: number): string {
  return `getPool:${chainId}:${poolId.toLowerCase().trim()}:${protocolVersion}`
}

const POOL = '0x1111111111111111111111111111111111111111'
const T0 = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const T1 = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'

function testConfig(overrides: Partial<GetPoolConfig> = {}): GetPoolConfig {
  return {
    enableCache: false,
    cacheTTL: 120_000,
    enableValidation: true,
    enableDetailedLogging: false,
    filterTestnets: true,
    useSubgraph: true,
    fallbackToLocalData: true,
    subgraphTimeout: 10_000,
    maxRetries: 3,
    retryDelay: 1000,
    ...overrides,
  }
}

function token(address: string) {
  return {
    id: `${Chain.Ethereum}:${address}`,
    address,
    chain: Chain.Ethereum,
    decimals: 18,
    name: 'Token',
    symbol: 'TK',
    standard: TokenStandard.Erc20,
  }
}

function v3Local(overrides: Partial<LocalPoolDataSource> = {}): LocalPoolDataSource {
  return {
    context: {},
    id: POOL,
    chain: Chain.Ethereum,
    chainId: 1,
    protocolVersion: 'V3',
    address: POOL,
    token0: token(T0),
    token1: token(T1),
    token0Supply: '1',
    token1Supply: '1',
    feeTier: 3000,
    tick: 42,
    liquidity: '1000',
    sqrtPrice: '79228162514264337593543950336',
    ...overrides,
  }
}

describe('getPoolService (getPool)', () => {
  beforeEach(() => {
    getLocalPool.mockReset()
    getCached.mockReset()
    setCached.mockReset()
    getChainFromChainId.mockReset()
    isTestnetChainId.mockReset()
    getGetPoolTTLMs.mockReset()
    fetchSinglePoolFromSubgraph.mockReset()

    getChainFromChainId.mockReturnValue(Chain.Ethereum)
    isTestnetChainId.mockReturnValue(false)
    getGetPoolTTLMs.mockReturnValue(120_000)
  })

  it('should throw when protocolVersion is V2 (GetPair only)', async () => {
    await expect(
      getPool(
        { chainId: 1, poolId: POOL, protocolVersion: PV.V2 },
        testConfig()
      )
    ).rejects.toThrow(/GetPair/)
  })

  it('should throw when chainId is missing', async () => {
    await expect(getPool({ poolId: POOL } as { poolId: string }, testConfig())).rejects.toThrow(/chainId/)
  })

  it('should throw when poolId is empty', async () => {
    await expect(getPool({ chainId: 1, poolId: '  ' }, testConfig())).rejects.toThrow(/poolId/)
  })

  it('should throw when filterTestnets and chain is testnet', async () => {
    isTestnetChainId.mockImplementation((id: unknown) => id === 11155111)
    await expect(
      getPool({ chainId: 11155111, poolId: POOL, protocolVersion: PV.V3 }, testConfig())
    ).rejects.toThrow(/Testnet/)
  })

  it('should build cache key with normalized poolId and protocol enum value (aligned with CacheKeys.getPool)', () => {
    expect(getPoolCacheKey(1, '0xAbC', PV.V3)).toBe(`getPool:1:0xabc:${PV.V3}`)
    expect(getPoolCacheKey(137, POOL, PV.UNSPECIFIED)).toBe(`getPool:137:${POOL}:${PV.UNSPECIFIED}`)
  })

  it('should return cached response without calling getLocalPool when cache hits', async () => {
    const cached = { pool: undefined }
    getCached.mockReturnValueOnce(cached as never)

    const cfg = testConfig({ enableCache: true })
    const out = await getPool(
      { chainId: 1, poolId: POOL, protocolVersion: PV.V3 },
      cfg
    )

    expect(out).toBe(cached)
    expect(getLocalPool).not.toHaveBeenCalled()
  })

  it('should return pool when protocolVersion is UNSPECIFIED and local data is V3', async () => {
    getLocalPool.mockReturnValue(v3Local())

    const res = await getPool({ chainId: 1, poolId: POOL }, testConfig())

    expect(res.pool).toBeDefined()
    const pool = res.pool as Record<string, unknown>
    expect(pool?.protocolVersion).toBe(PV.V3)
    expect(pool?.poolId).toBe(POOL.toLowerCase())
    expect(pool?.token0).toBe(T0.toLowerCase())
    expect(pool?.token1).toBe(T1.toLowerCase())
    expect(pool?.tick).toBe(42)
    expect(pool?.fee).toBe(3000)
  })

  it('should return empty pool when request asks V4 but local pool is V3', async () => {
    getLocalPool.mockReturnValue(v3Local())

    const res = await getPool(
      { chainId: 1, poolId: POOL, protocolVersion: PV.V4 },
      testConfig()
    )

    expect(res.pool).toBeUndefined()
  })

  it('should call setCached with getPool key when pool resolved and cache enabled', async () => {
    getLocalPool.mockReturnValue(v3Local())

    await getPool(
      { chainId: 1, poolId: POOL, protocolVersion: PV.V3 },
      testConfig({ enableCache: true })
    )

    const expectedKey = getPoolCacheKey(1, POOL, PV.V3)
    expect(setCached).toHaveBeenCalledTimes(1)
    expect(setCached).toHaveBeenCalledWith(expectedKey, expect.objectContaining({ pool: expect.anything() }), 120_000)
  })

  it('should not call setCached when pool not found', async () => {
    getLocalPool.mockReturnValue(null)

    await getPool(
      { chainId: 1, poolId: POOL, protocolVersion: PV.V3 },
      testConfig({ enableCache: true })
    )

    expect(setCached).not.toHaveBeenCalled()
  })

  it('should skip local lookup when getChainFromChainId returns falsy', async () => {
    getChainFromChainId.mockReturnValue(undefined as never)

    const res = await getPool(
      { chainId: 999999, poolId: POOL, protocolVersion: PV.V3 },
      testConfig({ filterTestnets: false })
    )

    expect(getLocalPool).not.toHaveBeenCalled()
    expect(res.pool).toBeUndefined()
  })

  it('should call subgraph when local misses and useSubgraph is true', async () => {
    getLocalPool.mockReturnValue(null)
    const fake = new Pool()
    Object.assign(fake as unknown as Record<string, unknown>, {
      poolId: POOL.toLowerCase(),
      token0: T0.toLowerCase(),
      token1: T1.toLowerCase(),
    })
    fetchSinglePoolFromSubgraph.mockResolvedValue(fake as never)

    const cfg = testConfig({ useSubgraph: true, enableCache: false })
    const res = await getPool({ chainId: 1, poolId: POOL, protocolVersion: PV.V3 }, cfg)

    expect(fetchSinglePoolFromSubgraph).toHaveBeenCalledTimes(1)
    expect(fetchSinglePoolFromSubgraph).toHaveBeenCalledWith(1, POOL, PV.V3, cfg)
    expect(res.pool).toBe(fake)
  })

  it('should not call subgraph when useSubgraph is false', async () => {
    getLocalPool.mockReturnValue(null)

    await getPool(
      { chainId: 1, poolId: POOL, protocolVersion: PV.V3 },
      testConfig({ useSubgraph: false, enableCache: false })
    )

    expect(fetchSinglePoolFromSubgraph).not.toHaveBeenCalled()
  })

  it('should not call subgraph when local pool hits', async () => {
    getLocalPool.mockReturnValue(v3Local())
    fetchSinglePoolFromSubgraph.mockResolvedValue(null as never)

    await getPool(
      { chainId: 1, poolId: POOL, protocolVersion: PV.V3 },
      testConfig({ useSubgraph: true, enableCache: false })
    )

    expect(fetchSinglePoolFromSubgraph).not.toHaveBeenCalled()
  })
})
