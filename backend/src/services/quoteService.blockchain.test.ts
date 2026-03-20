/**
 * quoteService.blockchain 单元测试（getGasPrice）
 * 测试 getGasPrice 优先级：Infura Gas API → 本地配置 → RPC → 20 gwei 兜底。
 *
 * 运行：yarn test --testPathPattern="quoteService.blockchain"
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: any) => {
  toBe: (expected: any) => void
  toEqual: (expected: any) => void
  toBeDefined: () => void
  not: { toHaveBeenCalled: () => void }
  toHaveBeenCalledWith: (...args: any[]) => void
}
declare const beforeEach: (fn: () => void | Promise<void>) => void
declare const jest: { fn: (impl?: (...args: any[]) => any) => any; mock: (path: string, factory: () => any) => void }

const mockGetGasPriceFromInfuraGasApi = jest.fn() as any
const mockLoadQuoteServiceConfig = jest.fn() as any
const mockGetCached = jest.fn() as any
const mockSetCached = jest.fn() as any
const mockHasCached = jest.fn() as any

jest.mock('./infuraGasService.js', () => ({
  getGasPriceFromInfuraGasApi: (...args: unknown[]) => mockGetGasPriceFromInfuraGasApi(...args),
}))

jest.mock('./config/quoteServiceConfig.js', () => ({
  loadQuoteServiceConfig: () => mockLoadQuoteServiceConfig(),
}))

jest.mock('../graphql/utils/graphQLcache.js', () => ({
  getCached: (...args: unknown[]) => mockGetCached(...args),
  setCached: (...args: unknown[]) => mockSetCached(...args),
  hasCached: (...args: unknown[]) => mockHasCached(...args),
}))

jest.mock('./routeCacheTTL.js', () => ({
  getQuoteGasPriceTTLMs: () => 10000,
}))

import { BigNumber } from '@ethersproject/bignumber'
import { getGasPrice } from './quoteService.blockchain.js'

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
