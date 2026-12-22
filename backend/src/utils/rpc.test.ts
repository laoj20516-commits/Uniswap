/**
 * rpc 单元测试（唯一数据源：rpcConfig.getOrderedRpcUrls）
 *
 * Jest 以 CommonJS 执行：顶层 `jest.mock` 先于 `import './rpc.js'`，无需 unstable_mockModule / vm-modules。
 *
 * 运行：yarn test --testPathPattern="rpc.test"
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'

jest.mock('./rpcConfig.js', () => ({
  checkQuickNodeConfig: () => ({ configured: false, message: 'QuickNode not configured' }),
  getOrderedRpcUrls: jest.fn(),
}))

import { getOrderedRpcUrls } from './rpcConfig.js'

const mockGetOrderedRpcUrls = getOrderedRpcUrls as jest.MockedFunction<typeof getOrderedRpcUrls>
import {
  clearRpcProviderOverride,
  getRpcProviderByChainId,
  getRpcUrl,
  hasRpcUrl,
  setRpcProviderOverride,
} from './rpc.js'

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
