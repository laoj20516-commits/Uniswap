/* eslint-disable @typescript-eslint/no-explicit-any */
declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (value: any) => {
  toBe: (expected: any) => void
  toEqual: (expected: any) => void
  toBeNull: () => void
  toBeDefined: () => void
  toHaveLength: (expected: number) => void
}

import {
  batchGetLocalLogoPaths,
  bootstrapLocalDataSourceApi,
  clearCaches,
  clearLocalTokensCache,
  createLocalDataSourceApi,
  getChainIdNumber,
  getHistoricalProtocolStats,
  getHistoricalProtocolStatsByChain,
  getLocalDataSourceApi,
  getLocalFeeData,
  getLocalFeeDataList,
  getLocalHistoricalPrice,
  getLocalHistoricalTVL,
  getLocalHistoricalVolume,
  getLocalLogoPath,
  getLocalMarket,
  getLocalNftCollection,
  getLocalNftCollections,
  getLocalNfts,
  getLocalNftsByChain,
  getLocalPool,
  getLocalPoolDataForMeta,
  getLocalPoolHistoricalPrice,
  getLocalPoolHistoricalVolume,
  getLocalPoolTicks,
  getLocalPools,
  getLocalPoolsByChainId,
  getLocalPoolsForTokenPair,
  getLocalPortfolio,
  getLocalPortfolios,
  getLocalPortfoliosByOwnerAddresses,
  getLocalToken,
  getLocalTokenDataForMeta,
  getLocalTokenForLookup,
  getLocalTokens,
  getLocalTokensByChainId,
  getLocalTransactions,
  getLocalTransactionsByChain,
  getLocalTransactionsByChainAndVersion,
  getPoolIdToAddressMap,
  getTokensByProjectId,
  getTokensFromLocalTokens,
  getTokensFromTokenList,
  getUnifiedDataSource,
  getUnifiedDataSourceMetadata,
  getVersionInfo,
  isLocalDataAvailable,
  isLocalTokenDataSourceArray,
  isTokenListDataSource,
  preloadUnifiedDataForStartup,
} from './localDataService.js'

describe('localDataService safe behavior', () => {
  it('type guards behave correctly', () => {
    expect(isTokenListDataSource({ tokens: [] })).toBe(true)
    expect(isTokenListDataSource([])).toBe(false)
    expect(isLocalTokenDataSourceArray([{ id: '1:0x1' }])).toBe(true)
    expect(isLocalTokenDataSourceArray([])).toBe(false)
  })

  it('metadata/version readers are null-safe', () => {
    const meta = getUnifiedDataSourceMetadata()
    const version = getVersionInfo()
    expect(meta === null || typeof meta === 'object').toBe(true)
    expect(version === null || typeof version === 'object').toBe(true)
  })

  it('token source readers are null-safe', () => {
    const fromTokenList = getTokensFromTokenList()
    const fromLocalTokens = getTokensFromLocalTokens()
    const unified = getUnifiedDataSource()
    const localTokens = getLocalTokens()
    expect(Array.isArray(fromTokenList)).toBe(true)
    expect(Array.isArray(fromLocalTokens)).toBe(true)
    expect(unified === null || typeof unified === 'object').toBe(true)
    expect(Array.isArray(localTokens)).toBe(true)
  })

  it('preload and project index helpers are null-safe', () => {
    const preload = preloadUnifiedDataForStartup()
    expect(typeof preload.resolvedPath).toBe('string')
    expect(typeof preload.fileExists).toBe('boolean')
    expect(typeof preload.tokensCount).toBe('number')

    const projectTokens = getTokensByProjectId('non-existing-project')
    expect(Array.isArray(projectTokens)).toBe(true)
    clearLocalTokensCache()
    const projectTokensAfterClear = getTokensByProjectId('non-existing-project')
    expect(Array.isArray(projectTokensAfterClear)).toBe(true)
  })

  it('getLocalTokensByChainId handles invalid and ALL_NETWORKS inputs', () => {
    expect(getLocalTokensByChainId('invalid-chain-id')).toEqual([])
    expect(getLocalTokensByChainId(-1)).toEqual([])
    const all = getLocalTokensByChainId('ALL_NETWORKS')
    expect(Array.isArray(all)).toBe(true)
  })

  it('getLocalToken returns null safely for missing token', () => {
    const token = getLocalToken('ETHEREUM' as any, '0x0000000000000000000000000000000000000001')
    expect(token === null || typeof token === 'object').toBe(true)
  })

  it('getLocalTokenForLookup handles native/chain-only path safely', () => {
    const token = getLocalTokenForLookup('ETHEREUM' as any, 'native')
    expect(token === null || typeof token === 'object').toBe(true)
    const tokenByEmpty = getLocalTokenForLookup('ETHEREUM' as any, '')
    expect(tokenByEmpty === null || typeof tokenByEmpty === 'object').toBe(true)
  })

  it('getLocalMarket returns null or market object', () => {
    const market = getLocalMarket('ETHEREUM' as any, '0x0000000000000000000000000000000000000001')
    expect(market === null || typeof market === 'object').toBe(true)
  })

  it('getChainIdNumber is null-safe', () => {
    const chainId = getChainIdNumber('ETHEREUM' as any)
    expect(chainId === null || typeof chainId === 'number').toBe(true)
  })

  it('logo batch getter returns map for any input', () => {
    const m = batchGetLocalLogoPaths([
      { chain: 'ETHEREUM' as any, address: '0x0000000000000000000000000000000000000001' },
      { chain: 'POLYGON' as any, address: '0x0000000000000000000000000000000000000002' },
    ])
    expect(m).toBeDefined()
    expect(typeof m.get).toBe('function')
  })

  it('logo batch getter handles empty input', () => {
    const m = batchGetLocalLogoPaths([])
    expect(m).toBeDefined()
    expect(typeof m.get).toBe('function')
  })

  it('single logo getter is null-safe', () => {
    const logo = getLocalLogoPath('ETHEREUM' as any, '0x0000000000000000000000000000000000000001')
    expect(logo === null || typeof logo === 'string').toBe(true)
    const badLogo = getLocalLogoPath('ETHEREUM' as any, undefined as unknown as string)
    expect(badLogo).toBeNull()
  })

  it('pool readers are null-safe', () => {
    const allPools = getLocalPools()
    const poolMap = getPoolIdToAddressMap(1)
    const pools = getLocalPoolsByChainId(1)
    const pool = getLocalPool(1, '0x0000000000000000000000000000000000000001')
    const ticks = getLocalPoolTicks(1, '0x0000000000000000000000000000000000000001')
    const pairPools = getLocalPoolsForTokenPair(
      1,
      '0x0000000000000000000000000000000000000001',
      '0x0000000000000000000000000000000000000002',
    )
    expect(Array.isArray(allPools)).toBe(true)
    expect(poolMap === null || typeof poolMap === 'object').toBe(true)
    expect(Array.isArray(pools)).toBe(true)
    expect(pool === null || typeof pool === 'object').toBe(true)
    expect(ticks === null || Array.isArray(ticks)).toBe(true)
    expect(Array.isArray(pairPools)).toBe(true)
    const badPool = getLocalPool(1, undefined as unknown as string)
    const badTicks = getLocalPoolTicks(1, '' as unknown as string)
    expect(badPool).toBeNull()
    expect(badTicks).toBeNull()
  })

  it('should reuse normalized local pools identity on hot path (no per-call TickMath)', () => {
    const first = getLocalPools()
    const second = getLocalPools()
    expect(second).toBe(first)
    const chainA = getLocalPoolsByChainId(1)
    const chainB = getLocalPoolsByChainId(1)
    expect(chainB).toBe(chainA)
  })

  it('transaction and fee readers are null-safe', () => {
    const txAll = getLocalTransactions()
    const txs = getLocalTransactionsByChain('ETHEREUM' as any)
    const txsV3 = getLocalTransactionsByChainAndVersion('ETHEREUM' as any, 'V3')
    const fee = getLocalFeeData('ETHEREUM' as any, '0x0000000000000000000000000000000000000001')
    const feeList = getLocalFeeDataList()
    expect(Array.isArray(txAll)).toBe(true)
    expect(Array.isArray(txs)).toBe(true)
    expect(Array.isArray(txsV3)).toBe(true)
    expect(fee === null || typeof fee === 'object').toBe(true)
    expect(Array.isArray(feeList)).toBe(true)
    const badFee = getLocalFeeData('ETHEREUM' as any, undefined as unknown as string)
    expect(badFee).toBeNull()
  })

  it('nft readers are null-safe', () => {
    const nfts = getLocalNfts()
    const nftsByChain = getLocalNftsByChain('ETHEREUM' as any)
    const collections = getLocalNftCollections('ETHEREUM' as any)
    const collection = getLocalNftCollection('ETHEREUM' as any, 'unknown-collection')
    const badCollection = getLocalNftCollection('ETHEREUM' as any, undefined as unknown as string)
    expect(Array.isArray(nfts)).toBe(true)
    expect(Array.isArray(nftsByChain)).toBe(true)
    expect(Array.isArray(collections)).toBe(true)
    expect(collection === null || typeof collection === 'object').toBe(true)
    expect(badCollection).toBeNull()
  })

  it('historical readers are null-safe', () => {
    const tvl = getLocalHistoricalTVL(
      'ETHEREUM' as any,
      '0x0000000000000000000000000000000000000001',
    )
    const price = getLocalHistoricalPrice(
      'ETHEREUM' as any,
      '0x0000000000000000000000000000000000000001',
    )
    const priceByChainOnly = getLocalHistoricalPrice('ETHEREUM' as any)
    const volume = getLocalHistoricalVolume(
      'ETHEREUM' as any,
      '0x0000000000000000000000000000000000000001',
    )
    const poolVolume = getLocalPoolHistoricalVolume(
      'ETHEREUM' as any,
      '0x4585fe77225b41b697c938b018e2ac67ac5a20c0',
    )
    const poolPrice = getLocalPoolHistoricalPrice(
      'ETHEREUM' as any,
      '0x4585fe77225b41b697c938b018e2ac67ac5a20c0',
    )
    const protocolStats = getHistoricalProtocolStats()
    const protocolStatsByChain = getHistoricalProtocolStatsByChain('ETHEREUM' as any)
    const badTvl = getLocalHistoricalTVL('ETHEREUM' as any, undefined as unknown as string)
    const badPrice = getLocalHistoricalPrice('ETHEREUM' as any, { bad: true } as unknown as string)
    const badVolume = getLocalHistoricalVolume(
      'ETHEREUM' as any,
      { bad: true } as unknown as string,
    )
    const badPoolVolume = getLocalPoolHistoricalVolume(
      'ETHEREUM' as any,
      { bad: true } as unknown as string,
    )
    const badPoolPrice = getLocalPoolHistoricalPrice(
      'ETHEREUM' as any,
      { bad: true } as unknown as string,
    )
    expect(tvl === null || Array.isArray(tvl)).toBe(true)
    expect(price === null || Array.isArray(price)).toBe(true)
    expect(priceByChainOnly).toBeNull()
    expect(volume === null || Array.isArray(volume)).toBe(true)
    expect(poolVolume === null || Array.isArray(poolVolume)).toBe(true)
    expect(poolPrice === null || Array.isArray(poolPrice)).toBe(true)
    expect(protocolStats === null || typeof protocolStats === 'object').toBe(true)
    expect(protocolStatsByChain === null || Array.isArray(protocolStatsByChain)).toBe(true)
    expect(badTvl).toBeNull()
    expect(badPrice).toBeNull()
    expect(badVolume).toBeNull()
    expect(badPoolVolume).toBeNull()
    expect(badPoolPrice).toBeNull()
  })

  it('portfolio readers are null-safe', () => {
    const portfolios = getLocalPortfolios()
    const portfolio = getLocalPortfolio(
      '0x0000000000000000000000000000000000000001',
      'ETHEREUM' as any,
    )
    const portfolioBatch = getLocalPortfoliosByOwnerAddresses(['0x1', '0x2'], ['ETHEREUM' as any])
    expect(Array.isArray(portfolios)).toBe(true)
    expect(portfolio === null || typeof portfolio === 'object').toBe(true)
    expect(Array.isArray(portfolioBatch)).toBe(true)
  })

  it('portfolio readers tolerate invalid owner input types', () => {
    const badSingle = getLocalPortfolio(undefined as unknown as string, 'ETHEREUM' as any)
    const badBatch = getLocalPortfoliosByOwnerAddresses(
      [undefined as unknown as string, '' as unknown as string],
      ['ETHEREUM' as any],
    )
    expect(badSingle).toBeNull()
    expect(Array.isArray(badBatch)).toBe(true)
    expect(badBatch).toHaveLength(0)
  })

  it('meta readers are null-safe', () => {
    const tokenMeta = getLocalTokenDataForMeta(
      'ETHEREUM' as any,
      '0x0000000000000000000000000000000000000001',
    )
    const poolMeta = getLocalPoolDataForMeta(
      'ETHEREUM' as any,
      '0x0000000000000000000000000000000000000001',
    )
    expect(tokenMeta === null || typeof tokenMeta === 'object').toBe(true)
    expect(poolMeta === null || typeof poolMeta === 'object').toBe(true)
  })

  it('api factory/getter/bootstrap are null-safe and callable', () => {
    const api = createLocalDataSourceApi({ preload: false })
    const apiCached = getLocalDataSourceApi()
    const boot = bootstrapLocalDataSourceApi()
    expect(typeof api.token).toBe('function')
    expect(typeof api.getDataSource).toBe('function')
    expect(typeof apiCached.tokens).toBe('function')
    expect(typeof boot.api.pool).toBe('function')
    expect(boot.stats === null || typeof boot.stats === 'object').toBe(true)
  })

  it('api wrappers are consistent with direct readers', () => {
    const api = createLocalDataSourceApi({ preload: false })

    const directToken = getLocalToken(
      'ETHEREUM' as any,
      '0x0000000000000000000000000000000000000001',
    )
    const apiToken = api.token('ETHEREUM' as any, '0x0000000000000000000000000000000000000001')
    expect((apiToken === null) === (directToken === null)).toBe(true)

    const directPools = getLocalPoolsByChainId(1)
    const apiPools = api.pools(1)
    expect(Array.isArray(apiPools)).toBe(true)
    expect(apiPools.length).toBe(directPools.length)

    const directV3Tx = getLocalTransactionsByChainAndVersion('ETHEREUM' as any, 'V3')
    const apiV3Tx = api.v3Transactions('ETHEREUM' as any)
    expect(Array.isArray(apiV3Tx)).toBe(true)
    expect((apiV3Tx ?? []).length).toBe(directV3Tx.length)

    const directTokenMeta = getLocalTokenDataForMeta(
      'ETHEREUM' as any,
      '0x0000000000000000000000000000000000000001',
    )
    const apiTokenMeta = api.tokenDataForMeta(
      'ETHEREUM' as any,
      '0x0000000000000000000000000000000000000001',
    )
    expect((apiTokenMeta === null) === (directTokenMeta === null)).toBe(true)
  })

  it('availability flag is boolean', () => {
    expect(typeof isLocalDataAvailable()).toBe('boolean')
  })

  it('clearCaches is idempotent and does not throw', () => {
    clearCaches()
    clearCaches()
    const tokens = getLocalTokens()
    expect(Array.isArray(tokens)).toBe(true)
  })
})
