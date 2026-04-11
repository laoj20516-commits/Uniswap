/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * ESM + --experimental-vm-modules：`jest.mock` 不会在静态 `import` 之前生效。
 * 使用 `jest.unstable_mockModule` + 动态 `import`，与 connectrpc / getPoolService 测试一致。
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'
import fs from 'fs'
import path from 'path'

/** Jest cwd is backend/; avoid import.meta so ts-jest need not target ESM-only module modes. */
const fixtureDir = path.join(process.cwd(), 'src/graphql/services/__fixtures__/localDataService-runtime')

let clearCaches: () => void
let getLocalTokens: () => any[]
let getLocalToken: (chain: any, address: string) => any
let getLocalLogoPath: (chain: any, address: string) => string | null
let getLocalPoolsByChainId: (chainId: number) => any[]
let getLocalPool: (chainId: number, address: string) => any
let getLocalPoolTicks: (chainId: number, address: string) => any
let getLocalHistoricalPrice: (chain: any, address: string) => any
let getLocalHistoricalTVL: (chain: any, address: string) => any
let createLocalDataSourceApi: (opts?: { preload?: boolean }) => any
let getPoolIdToAddressMap: (chainId: number) => Record<string, string>
let getLocalTransactionsByChainAndVersion: (...args: any[]) => any[]

beforeAll(async () => {
  await jest.unstable_mockModule('../../utils/runtimePaths.js', () => ({
    __esModule: true,
    getBackendWebDir: () => fixtureDir,
    getAppsWebPublicDir: () => fixtureDir,
  }))

  await jest.unstable_mockModule('../../services/listsStore.js', () => ({
    __esModule: true,
    getDefaultListTokensAsLocal: () => [],
    clearListCache: () => undefined,
  }))

  const mod = await import('./localDataService.js')
  clearCaches = mod.clearCaches
  getLocalTokens = mod.getLocalTokens
  getLocalToken = mod.getLocalToken
  getLocalLogoPath = mod.getLocalLogoPath
  getLocalPoolsByChainId = mod.getLocalPoolsByChainId
  getLocalPool = mod.getLocalPool
  getLocalPoolTicks = mod.getLocalPoolTicks
  getLocalHistoricalPrice = mod.getLocalHistoricalPrice
  getLocalHistoricalTVL = mod.getLocalHistoricalTVL
  createLocalDataSourceApi = mod.createLocalDataSourceApi
  getPoolIdToAddressMap = mod.getPoolIdToAddressMap
  getLocalTransactionsByChainAndVersion = mod.getLocalTransactionsByChainAndVersion
})

function writeJson(fileName: string, data: unknown): void {
  fs.mkdirSync(fixtureDir, { recursive: true })
  fs.writeFileSync(path.join(fixtureDir, fileName), JSON.stringify(data), 'utf8')
}

const TOKEN_X = '0x1111111111111111111111111111111111111111'
const TOKEN_Y = '0x2222222222222222222222222222222222222222'
const TOKEN_Z = '0x3333333333333333333333333333333333333333'
const TOKEN_W = '0x4444444444444444444444444444444444444444'
const WETH = '0xc02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'
/** 多链共用地址；与 chainId 组合才唯一（如 1301 = ASTROCHAIN_SEPOLIA / 前端 Unichain Sepolia） */
const WETH_L2_SHARED = '0x4200000000000000000000000000000000000006'
const NATIVE_PLACEHOLDER = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
const POOL_ADDR = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const OWNER_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'

beforeEach(() => {
  fs.rmSync(fixtureDir, { recursive: true, force: true })
  fs.mkdirSync(fixtureDir, { recursive: true })

  writeJson('unifiedDataSource.json', {
    tokens: [
      { id: `1:${TOKEN_X}`, chain: 'ETHEREUM', chainId: 1, address: TOKEN_X, symbol: 'U_X', decimals: 18 },
      { id: `1:${WETH}`, chain: 'ETHEREUM', chainId: 1, address: WETH, symbol: 'WETH', decimals: 18 },
      { id: `1:${NATIVE_PLACEHOLDER}`, chain: 'ETHEREUM', chainId: 1, address: NATIVE_PLACEHOLDER, symbol: 'ETH', decimals: 18 },
    ],
    pools: [
      {
        protocolVersion: 'V2',
        chainId: 1,
        id: '1:0x9999999999999999999999999999999999999999',
        address: '0x9999999999999999999999999999999999999999',
      },
      {
        protocolVersion: 'V3',
        chainId: 1,
        id: '0x12345678901234567890123456789012345678901234567890123456789012',
        address: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        token0: {
          id: `1:${TOKEN_X}`,
          address: TOKEN_X,
          chain: 'ETHEREUM',
          chainId: 1,
          symbol: 'U_X',
          decimals: 18,
        },
        token1: {
          id: `1:${TOKEN_Y}`,
          address: TOKEN_Y,
          chain: 'ETHEREUM',
          chainId: 1,
          symbol: 'L_Y',
          decimals: 18,
        },
      },
      {
        protocolVersion: 'V4',
        chainId: 1,
        id: '1:0x8888888888888888888888888888888888888888',
        address: '0x8888888888888888888888888888888888888888',
      },
    ],
    poolIdToAddress: {
      '1': {
        '0xexisting': '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      },
    },
    portfolios: [
      {
        ownerAddress: OWNER_A,
        chain: 'ETHEREUM',
        positions: [],
      },
    ],
  })

  writeJson('localTokens.json', [
    { id: `1:${TOKEN_X}`, chain: 'ETHEREUM', chainId: 1, address: TOKEN_X, symbol: 'L_X', decimals: 18 },
    { id: `1:${TOKEN_Y}`, chain: 'ETHEREUM', chainId: 1, address: TOKEN_Y, symbol: 'L_Y', decimals: 18 },
    // 错误 chain + 正确 chainId：应保留 1301 并对齐为 ASTROCHAIN_SEPOLIA（前端 chainInfo UnichainSepolia → Gql ASTROCHAIN_SEPOLIA）
    {
      id: `1301:${WETH_L2_SHARED}`,
      chain: 'ETHEREUM',
      chainId: 1301,
      address: WETH_L2_SHARED,
      symbol: 'WETH',
      decimals: 18,
    },
  ])

  writeJson('stablecoins.json', [
    { id: `1:${TOKEN_Z}`, chain: 'ETHEREUM', chainId: 1, address: TOKEN_Z, symbol: 'S_Z', decimals: 6 },
    { id: `1:${TOKEN_X}`, chain: 'ETHEREUM', chainId: 1, address: TOKEN_X, symbol: 'S_X', decimals: 6 },
  ])

  writeJson('tokenlist.json', {
    tokens: [
      { id: `1:${TOKEN_W}`, chain: 'ETHEREUM', chainId: 1, address: TOKEN_W, symbol: 'T_W', decimals: 18 },
      { id: `1:${TOKEN_X}`, chain: 'ETHEREUM', chainId: 1, address: TOKEN_X, symbol: 'T_X', decimals: 18 },
    ],
  })

  writeJson('historicalPrice.json', {
    '1': {
      [TOKEN_X.toLowerCase()]: [
        { timestamp: 200, value: 2 },
        { timestamp: 100, value: 1 },
      ],
    },
  })

  writeJson('historicalTVL.json', {
    '1': {
      [TOKEN_X.toLowerCase()]: [
        { timestamp: 123, value: 1000 },
      ],
    },
  })

  writeJson('localTransactions.json', [
    {
      id: 'tx-v2-1',
      chain: 'ETHEREUM',
      protocolVersion: 'V2',
    },
    {
      id: 'tx-v3-1',
      chain: 'ETHEREUM',
      protocolVersion: 'V3',
    },
    {
      id: 'tx-v4-1',
      chain: 'ETHEREUM',
      protocolVersion: 'V4',
    },
  ])

  writeJson('localNfts.json', {
    data: [
      {
        id: 'nft-1',
        chain: 'ETHEREUM',
        collection: { id: 'col-1', chain: 'ETHEREUM' },
      },
    ],
  })

  const logoDir = path.join(fixtureDir, 'token-logos')
  fs.mkdirSync(logoDir, { recursive: true })
  fs.writeFileSync(path.join(logoDir, `1_${TOKEN_X.toLowerCase()}.png`), 'logo-bytes', 'utf8')

  clearCaches()
})

afterAll(() => {
  fs.rmSync(fixtureDir, { recursive: true, force: true })
})

describe('localDataService strong assertions', () => {
  it('token merge: unified/local seed map; stablecoins override symbol/name/decimals; tokenlist fills only missing keys', () => {
    const tokens = getLocalTokens()
    const byAddress = new Map(tokens.map((t) => [String(t.address).toLowerCase(), t]))

    expect(tokens.length >= 6).toBe(true)
    // TOKEN_X 在 unified 为 U_X，stablecoins 同址写入 S_X → 字段级覆盖后 symbol 为 S_X（见 getLocalTokens 第 3 步）
    expect(byAddress.get(TOKEN_X.toLowerCase())?.symbol).toBe('S_X')
    expect(byAddress.get(TOKEN_Y.toLowerCase())?.symbol).toBe('L_Y')
    expect(byAddress.get(TOKEN_Z.toLowerCase())?.symbol).toBe('S_Z')
    expect(byAddress.get(TOKEN_W.toLowerCase())?.symbol).toBe('T_W')
  })

  it('aligns chain from chainId when JSON chain label mismatches (matches frontend Unichain Sepolia → ASTROCHAIN_SEPOLIA)', () => {
    const tokens = getLocalTokens()
    const t = tokens.find((x) => x.chainId === 1301 && String(x.address).toLowerCase() === WETH_L2_SHARED)
    expect(t).toBeDefined()
    expect(t?.chain).toBe('ASTROCHAIN_SEPOLIA')
  })

  it('poolId->address map keeps existing entries and normalizes 64/66 pool id', () => {
    const map = getPoolIdToAddressMap(1)
    expect(map['0xexisting']).toBe('0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb')
    expect(map['0x0012345678901234567890123456789012345678901234567890123456789012']).toBe(
      '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    )
  })

  it('native lookup prefers wrapped-native match before native-placeholder variants', () => {
    const token = getLocalToken('ETHEREUM' as any, 'native')
    expect(token).toBeDefined()
    expect(token?.address?.toLowerCase()).toBe(WETH.toLowerCase())
    expect(token?.symbol).toBe('WETH')
  })

  it('pool branch coverage: chain filtering, pool lookup and tick normalization output', () => {
    const pools = getLocalPoolsByChainId(1)
    expect(pools).toHaveLength(3)

    const pool = getLocalPool(1, POOL_ADDR)
    expect(pool).toBeDefined()

    // no ticks in fixture -> null path
    const ticks = getLocalPoolTicks(1, POOL_ADDR)
    expect(ticks).toBe(null)
  })

  it('historical branch coverage: price sorting and tvl direct lookup', () => {
    const price = getLocalHistoricalPrice('ETHEREUM' as any, TOKEN_X)
    expect(price).toBeDefined()
    expect(price?.[0]?.timestamp).toBe(100)
    expect(price?.[1]?.timestamp).toBe(200)

    const tvl = getLocalHistoricalTVL('ETHEREUM' as any, TOKEN_X)
    expect(tvl).toBeDefined()
    expect(tvl?.[0]?.timestamp).toBe(123)
  })

  it('logo branch coverage: chain-address fallback file hit', () => {
    const logo = getLocalLogoPath('ETHEREUM' as any, TOKEN_X)
    expect(logo).toBe(path.join(fixtureDir, 'token-logos', `1_${TOKEN_X.toLowerCase()}.png`))
  })

  it('api branch coverage: createLocalDataSourceApi getDataSource paths', () => {
    const api = createLocalDataSourceApi({ preload: true })

    const token = api.getDataSource('token', 'ETHEREUM', TOKEN_X)
    const tokens = api.getDataSource('tokens', 1)
    const pool = api.getDataSource('pool', 1, POOL_ADDR)
    const unknown = api.getDataSource('unknown' as any)

    expect(token).toBeDefined()
    expect(Array.isArray(tokens)).toBe(true)
    expect(pool).toBeDefined()
    expect(unknown).toBe(null)
  })

  it('api getDataSource covers tx/nft/portfolio/v3Pair branches', () => {
    const api = createLocalDataSourceApi({ preload: true })

    const v2Tx = api.getDataSource('v2Transactions', 'ETHEREUM') as any[]
    const v3Tx = api.getDataSource('v3Transactions', 'ETHEREUM') as any[]
    const v4Tx = api.getDataSource('v4Transactions', 'ETHEREUM') as any[]
    expect(Array.isArray(v2Tx)).toBe(true)
    expect(Array.isArray(v3Tx)).toBe(true)
    expect(Array.isArray(v4Tx)).toBe(true)
    expect(v2Tx.length).toBe(getLocalTransactionsByChainAndVersion('ETHEREUM' as any, 'V2').length)
    expect(v3Tx.length).toBe(getLocalTransactionsByChainAndVersion('ETHEREUM' as any, 'V3').length)
    expect(v4Tx.length).toBe(getLocalTransactionsByChainAndVersion('ETHEREUM' as any, 'V4').length)

    const portfolios = api.getDataSource('portfolios', [OWNER_A], ['ETHEREUM']) as any[]
    expect(Array.isArray(portfolios)).toBe(true)
    expect(portfolios.length).toBe(1)

    const nftAssets = api.getDataSource('nftAssets', 'ETHEREUM') as any
    const nftCollections = api.getDataSource('nftCollections', 'ETHEREUM') as any
    expect(nftAssets).toBeDefined()
    expect(nftCollections).toBeDefined()
    expect(Array.isArray(nftCollections.edges)).toBe(true)
    expect(nftCollections.edges.length).toBe(1)
    expect(nftCollections.edges[0]?.node?.id).toBe('col-1')

    const v3PoolsForPair = api.getDataSource('v3PoolsForTokenPair', 1, TOKEN_X, TOKEN_Y) as any[]
    expect(Array.isArray(v3PoolsForPair)).toBe(true)
    expect(v3PoolsForPair.length).toBe(1)
    expect(v3PoolsForPair[0]?.protocolVersion).toBe('V3')
    expect(String(v3PoolsForPair[0]?.id).toLowerCase()).toBe(
      '0x12345678901234567890123456789012345678901234567890123456789012',
    )
    expect(String(v3PoolsForPair[0]?.address).toLowerCase()).toBe(POOL_ADDR)

    const v3PoolsForPairByStringChainId = api.getDataSource('v3PoolsForTokenPair', '1' as unknown as number, TOKEN_X, TOKEN_Y) as any[]
    expect(Array.isArray(v3PoolsForPairByStringChainId)).toBe(true)
    expect(v3PoolsForPairByStringChainId.length).toBe(1)
    expect(String(v3PoolsForPairByStringChainId[0]?.address).toLowerCase()).toBe(POOL_ADDR)
    const v3PoolByStringChainId = api.getDataSource('v3Pool', '1' as unknown as number, POOL_ADDR) as any
    expect(v3PoolByStringChainId?.address?.toLowerCase()).toBe(POOL_ADDR)
    const v3PoolByInvalidChainId = api.getDataSource('v3Pool', 'bad' as unknown as number, POOL_ADDR) as any
    expect(v3PoolByInvalidChainId).toBe(null)

    const v2Pair = api.getDataSource('v2Pair', 1, '0x9999999999999999999999999999999999999999') as any
    const v3Pool = api.getDataSource('v3Pool', 1, POOL_ADDR) as any
    const v4Pool = api.getDataSource('v4Pool', 1, '0x8888888888888888888888888888888888888888') as any
    expect(v2Pair?.protocolVersion).toBe('V2')
    expect(v3Pool?.address?.toLowerCase()).toBe(POOL_ADDR)
    expect(v4Pool?.protocolVersion).toBe('V4')
  })
})
