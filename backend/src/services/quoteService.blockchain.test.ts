// @ts-nocheck — jest.Mock + mockResolvedValue 在 ESM 下推断为 never；本文件跳过严格校验
/**
 * quoteService.blockchain 单元测试（getGasPrice）
 * 测试 getGasPrice 优先级：Infura Gas API → 本地配置 → RPC → 20 gwei 兜底。
 *
 * 运行：yarn test --testPathPattern="quoteService.blockchain"
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { BigNumber } from '@ethersproject/bignumber'

jest.mock('./infuraGasService.js', () => ({
  getGasPriceFromInfuraGasApi: jest.fn(),
}))

jest.mock('../utils/rpcConfig.js', () => ({
  isLocalRpcPreferred: jest.fn(() => false),
}))

jest.mock('./config/quoteServiceConfig.js', () => ({
  loadQuoteServiceConfig: jest.fn(),
}))

jest.mock('../graphql/utils/graphQLcache.js', () => ({
  getCached: jest.fn(),
  setCached: jest.fn(),
  hasCached: jest.fn(),
}))

jest.mock('./routeCacheTTL.js', () => ({
  __esModule: true,
  ...jest.requireActual('./routeCacheTTL.js'),
  getQuoteGasPriceTTLMs: () => 10000,
}))

import * as infuraGasService from './infuraGasService.js'
import * as quoteServiceConfig from './config/quoteServiceConfig.js'
import * as graphQLcache from '../graphql/utils/graphQLcache.js'
import * as rpcConfig from '../utils/rpcConfig.js'
import { getGasPrice, getTokenInfo } from './quoteService.blockchain.js'

const mockGetGasPriceFromInfuraGasApi = jest.mocked(infuraGasService.getGasPriceFromInfuraGasApi)
const mockLoadQuoteServiceConfig = jest.mocked(quoteServiceConfig.loadQuoteServiceConfig)
const mockGetCached = jest.mocked(graphQLcache.getCached)
const mockSetCached = jest.mocked(graphQLcache.setCached)
const mockHasCached = jest.mocked(graphQLcache.hasCached)
const mockIsLocalRpcPreferred = jest.mocked(rpcConfig.isLocalRpcPreferred)

describe('quoteService.blockchain getGasPrice', () => {
  beforeEach(() => {
    mockGetGasPriceFromInfuraGasApi.mockReset()
    mockLoadQuoteServiceConfig.mockReset()
    mockGetCached.mockReset()
    mockSetCached.mockReset()
    mockHasCached.mockReset()
    mockHasCached.mockReturnValue(false)
    mockIsLocalRpcPreferred.mockReturnValue(false)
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

  it('should skip Infura and use local defaultGasPrices when local RPC is preferred', async () => {
    mockIsLocalRpcPreferred.mockReturnValue(true)
    mockGetGasPriceFromInfuraGasApi.mockResolvedValue(BigNumber.from('25000000000'))
    mockLoadQuoteServiceConfig.mockReturnValue({
      defaultGasPrices: { 1: '35000000000' },
    })

    const result = await getGasPrice(1)
    expect(result.toString()).toBe('35000000000')
    expect(mockGetGasPriceFromInfuraGasApi).not.toHaveBeenCalled()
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

describe('quoteService.blockchain getTokenInfo native early return', () => {
  beforeEach(() => {
    mockGetCached.mockReset()
    mockSetCached.mockReset()
    mockHasCached.mockReset()
    mockHasCached.mockReturnValue(false)
  })

  it('should return native display for 0x000… without list/RPC/GraphQL', async () => {
    const info = await getTokenInfo('0x0000000000000000000000000000000000000000', 1)
    expect(info.decimals).toBe(18)
    expect(info.symbol).toBe('ETH')
    expect(info.name).toBeTruthy()
    expect(mockSetCached).toHaveBeenCalled()
  })
})
