/**
 * rpc 单元测试（唯一数据源：rpcConfig.getOrderedRpcUrls）
 *
 * ESM + --experimental-vm-modules：顶层 jest.mock 不会在静态 import 之前生效，
 * 使用 jest.unstable_mockModule + 动态 import（与 getPoolService / localDataService.strong 测试一致）。
 *
 * 运行：yarn test --testPathPattern="rpc.test"
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'

const mockGetOrderedRpcUrls = jest.fn() as any

let getRpcUrl: typeof import('./rpc.js').getRpcUrl
let hasRpcUrl: typeof import('./rpc.js').hasRpcUrl
let getRpcProviderByChainId: typeof import('./rpc.js').getRpcProviderByChainId
let setRpcProviderOverride: typeof import('./rpc.js').setRpcProviderOverride
let clearRpcProviderOverride: typeof import('./rpc.js').clearRpcProviderOverride

beforeAll(async () => {
  await jest.unstable_mockModule('./rpcConfig.js', () => ({
    checkQuickNodeConfig: () => ({ configured: false, message: 'QuickNode not configured' }),
    getOrderedRpcUrls: (chainId: number) => mockGetOrderedRpcUrls(chainId),
  }))
  const rpc = await import('./rpc.js')
  getRpcUrl = rpc.getRpcUrl
  hasRpcUrl = rpc.hasRpcUrl
  getRpcProviderByChainId = rpc.getRpcProviderByChainId
  setRpcProviderOverride = rpc.setRpcProviderOverride
  clearRpcProviderOverride = rpc.clearRpcProviderOverride
})

describe('rpc (single source: getOrderedRpcUrls)', () => {
  const CHAIN_1 = 1
  const CHAIN_137 = 137

  beforeEach(() => {
    mockGetOrderedRpcUrls.mockReset()
    clearRpcProviderOverride()
  })

  describe('getRpcUrl', () => {
    it('should return first URL from getOrderedRpcUrls', () => {
      mockGetOrderedRpcUrls.mockReturnValue(['https://first.example.com', 'https://second.example.com'])
      expect(getRpcUrl(CHAIN_1)).toBe('https://first.example.com')
      expect(mockGetOrderedRpcUrls).toHaveBeenCalledWith(CHAIN_1)
    })

    it('should return null when getOrderedRpcUrls returns empty array', () => {
      mockGetOrderedRpcUrls.mockReturnValue([])
      expect(getRpcUrl(CHAIN_137)).toBeNull()
    })
  })

  describe('hasRpcUrl', () => {
    it('should return true when getOrderedRpcUrls has at least one URL', () => {
      mockGetOrderedRpcUrls.mockReturnValue(['https://rpc.example.com'])
      expect(hasRpcUrl(CHAIN_1)).toBeTruthy()
    })

    it('should return false when getOrderedRpcUrls is empty', () => {
      mockGetOrderedRpcUrls.mockReturnValue([])
      expect(hasRpcUrl(CHAIN_137)).toBeFalsy()
    })

    it('should return true when provider override is set (non-null)', () => {
      mockGetOrderedRpcUrls.mockReturnValue([])
      const mockProvider = { getNetwork: () => Promise.resolve({ chainId: CHAIN_1 }) }
      setRpcProviderOverride(CHAIN_137, mockProvider as any)
      expect(hasRpcUrl(CHAIN_137)).toBeTruthy()
    })

    it('should return false when provider override is set to null', () => {
      mockGetOrderedRpcUrls.mockReturnValue([])
      setRpcProviderOverride(CHAIN_137, null)
      expect(hasRpcUrl(CHAIN_137)).toBeFalsy()
    })
  })

  describe('getRpcProviderByChainId', () => {
    it('should use override when set', () => {
      mockGetOrderedRpcUrls.mockReturnValue(['https://rpc.example.com'])
      const mockProvider = { getNetwork: () => Promise.resolve({ chainId: CHAIN_1 }) }
      setRpcProviderOverride(CHAIN_1, mockProvider as any)
      const provider = getRpcProviderByChainId(CHAIN_1)
      expect(provider).toBe(mockProvider)
      expect(mockGetOrderedRpcUrls).not.toHaveBeenCalled()
    })

    it('should create JsonRpcProvider from getOrderedRpcUrls[0] when no override', () => {
      mockGetOrderedRpcUrls.mockReturnValue(['https://mainnet.example.com'])
      const provider = getRpcProviderByChainId(CHAIN_1)
      expect(provider).toBeTruthy()
      expect(mockGetOrderedRpcUrls).toHaveBeenCalledWith(CHAIN_1)
    })

    it('should return null when no override and getOrderedRpcUrls empty', () => {
      mockGetOrderedRpcUrls.mockReturnValue([])
      expect(getRpcProviderByChainId(CHAIN_137)).toBeNull()
    })
  })
})
