// @ts-nocheck — jest.Mock + mockResolvedValue 在 ESM 下推断为 never，与 unstable_mockModule 搭配时跳过严格校验
/**
 * quoteService.blockchain 单元测试（getGasPrice）
 * 测试 getGasPrice 优先级：Infura Gas API → 本地配置 → RPC → 20 gwei 兜底。
 *
 * 运行：yarn test --testPathPattern="quoteService.blockchain"
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { BigNumber } from '@ethersproject/bignumber'

let getGasPrice: typeof import('./quoteService.blockchain.js').getGasPrice
let mockGetGasPriceFromInfuraGasApi: jest.Mock
let mockLoadQuoteServiceConfig: jest.Mock
let mockGetCached: jest.Mock
let mockSetCached: jest.Mock
let mockHasCached: jest.Mock

beforeAll(async () => {
  mockGetGasPriceFromInfuraGasApi = jest.fn()
  mockLoadQuoteServiceConfig = jest.fn()
  mockGetCached = jest.fn()
  mockSetCached = jest.fn()
  mockHasCached = jest.fn()

  // 在注册 routeCacheTTL mock 之前加载真实模块（本环境 jest.importActual 不可用）
  const routeCacheTTLActual = await import('./routeCacheTTL.js')

  await jest.unstable_mockModule('./infuraGasService.js', () => ({
    getGasPriceFromInfuraGasApi: (chainId: number) => mockGetGasPriceFromInfuraGasApi(chainId),
  }))

  await jest.unstable_mockModule('./config/quoteServiceConfig.js', () => ({
    loadQuoteServiceConfig: () => mockLoadQuoteServiceConfig(),
  }))

  await jest.unstable_mockModule('../graphql/utils/graphQLcache.js', () => ({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    getCached: mockGetCached as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    setCached: mockSetCached as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    hasCached: mockHasCached as any,
  }))

  await jest.unstable_mockModule('./routeCacheTTL.js', () => ({
    __esModule: true,
    ...routeCacheTTLActual,
    getQuoteGasPriceTTLMs: () => 10000,
  }))

  ;({ getGasPrice } = await import('./quoteService.blockchain.js'))
})

describe('quoteService.blockchain getGasPrice', () => {
  beforeEach(() => {
    mockGetGasPriceFromInfuraGasApi.mockReset()
    mockLoadQuoteServiceConfig.mockReset()
    mockGetCached.mockReset()
    mockSetCached.mockReset()
    mockHasCached.mockReset()
    mockHasCached.mockReturnValue(false)
  })

  it('should return value from Infura Gas API when it returns non-zero', async () => {
    const wei = BigNumber.from('25000000000')
    mockGetGasPriceFromInfuraGasApi.mockResolvedValue(wei)
    mockLoadQuoteServiceConfig.mockReturnValue({ defaultGasPrices: {} })

    const result = await getGasPrice(1)
    expect(result).toBeDefined()
    expect(result.toString()).toBe('25000000000')
    expect(mockGetGasPriceFromInfuraGasApi).toHaveBeenCalledWith(1)
  })

  it('should fall back to defaultGasPrices when Infura returns null', async () => {
    mockGetGasPriceFromInfuraGasApi.mockResolvedValue(null)
    mockLoadQuoteServiceConfig.mockReturnValue({
      defaultGasPrices: { 1: '35000000000' },
    })

    const result = await getGasPrice(1)
    expect(result.toString()).toBe('35000000000')
  })

  it('should fall back to 20 gwei when Infura and config have no value for chain', async () => {
    mockGetGasPriceFromInfuraGasApi.mockResolvedValue(null)
    mockLoadQuoteServiceConfig.mockReturnValue({ defaultGasPrices: {} })
    const originalEnv = process.env.USE_LOCAL_ONLY
    process.env.USE_LOCAL_ONLY = 'true'

    const result = await getGasPrice(1)
    process.env.USE_LOCAL_ONLY = originalEnv
    expect(result.toString()).toBe('20000000000')
  })

  it('should use cache when hasCached returns true', async () => {
    mockHasCached.mockReturnValue(true)
    mockGetCached.mockReturnValue('10000000000')

    const result = await getGasPrice(1)
    expect(result.toString()).toBe('10000000000')
    expect(mockGetGasPriceFromInfuraGasApi).not.toHaveBeenCalled()
  })
})
