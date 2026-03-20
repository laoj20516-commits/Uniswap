/**
 * rpc 单元测试（唯一数据源：rpcConfig.getOrderedRpcUrls）
 *
 * 测试 getRpcUrl / hasRpcUrl / getRpcProviderByChainId 与 override 行为；
 * URL 顺序与优先级由 rpcConfig.getOrderedRpcUrls 决定，见 rpcConfig.test.ts。
 *
 * 运行：yarn test --testPathPattern="rpc.test"
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

declare const describe: (name: string, fn: () => void) => void;
declare const it: (name: string, fn: () => void | Promise<void>) => void;
declare const expect: (value: any) => {
  toBe: (expected: any) => void;
  toEqual: (expected: any) => void;
  toBeNull: () => void;
  toBeTruthy: () => void;
  toBeFalsy: () => void;
  not: { toHaveBeenCalled: () => void };
  toHaveBeenCalledWith: (...args: any[]) => void;
};
declare const beforeEach: (fn: () => void | Promise<void>) => void;
declare const jest: { fn: (impl?: (...args: any[]) => any) => any; mock: (path: string, factory: () => any) => void };

const mockGetOrderedRpcUrls = jest.fn() as any;

jest.mock('./rpcConfig.js', () => ({
  checkQuickNodeConfig: () => ({ configured: false, message: 'QuickNode not configured' }),
  getOrderedRpcUrls: (chainId: number) => mockGetOrderedRpcUrls(chainId),
}));

import {
  getRpcUrl,
  hasRpcUrl,
  getRpcProviderByChainId,
  setRpcProviderOverride,
  clearRpcProviderOverride,
} from './rpc.js';

describe('rpc (single source: getOrderedRpcUrls)', () => {
  const CHAIN_1 = 1;
  const CHAIN_137 = 137;

  beforeEach(() => {
    mockGetOrderedRpcUrls.mockReset();
    clearRpcProviderOverride();
  });

  describe('getRpcUrl', () => {
    it('should return first URL from getOrderedRpcUrls', () => {
      mockGetOrderedRpcUrls.mockReturnValue(['https://first.example.com', 'https://second.example.com']);
      expect(getRpcUrl(CHAIN_1)).toBe('https://first.example.com');
      expect(mockGetOrderedRpcUrls).toHaveBeenCalledWith(CHAIN_1);
    });

    it('should return null when getOrderedRpcUrls returns empty array', () => {
      mockGetOrderedRpcUrls.mockReturnValue([]);
      expect(getRpcUrl(CHAIN_137)).toBeNull();
    });
  });

  describe('hasRpcUrl', () => {
    it('should return true when getOrderedRpcUrls has at least one URL', () => {
      mockGetOrderedRpcUrls.mockReturnValue(['https://rpc.example.com']);
      expect(hasRpcUrl(CHAIN_1)).toBeTruthy();
    });

    it('should return false when getOrderedRpcUrls is empty', () => {
      mockGetOrderedRpcUrls.mockReturnValue([]);
      expect(hasRpcUrl(CHAIN_137)).toBeFalsy();
    });

    it('should return true when provider override is set (non-null)', () => {
      mockGetOrderedRpcUrls.mockReturnValue([]);
      const mockProvider = { getNetwork: () => Promise.resolve({ chainId: CHAIN_1 }) };
      setRpcProviderOverride(CHAIN_137, mockProvider as any);
      expect(hasRpcUrl(CHAIN_137)).toBeTruthy();
    });

    it('should return false when provider override is set to null', () => {
      mockGetOrderedRpcUrls.mockReturnValue([]);
      setRpcProviderOverride(CHAIN_137, null);
      expect(hasRpcUrl(CHAIN_137)).toBeFalsy();
    });
  });

  describe('getRpcProviderByChainId', () => {
    it('should use override when set', () => {
      mockGetOrderedRpcUrls.mockReturnValue(['https://rpc.example.com']);
      const mockProvider = { getNetwork: () => Promise.resolve({ chainId: CHAIN_1 }) };
      setRpcProviderOverride(CHAIN_1, mockProvider as any);
      const provider = getRpcProviderByChainId(CHAIN_1);
      expect(provider).toBe(mockProvider);
      expect(mockGetOrderedRpcUrls).not.toHaveBeenCalled();
    });

    it('should create JsonRpcProvider from getOrderedRpcUrls[0] when no override', () => {
      mockGetOrderedRpcUrls.mockReturnValue(['https://mainnet.example.com']);
      const provider = getRpcProviderByChainId(CHAIN_1);
      expect(provider).toBeTruthy();
      expect(mockGetOrderedRpcUrls).toHaveBeenCalledWith(CHAIN_1);
    });

    it('should return null when no override and getOrderedRpcUrls empty', () => {
      mockGetOrderedRpcUrls.mockReturnValue([]);
      expect(getRpcProviderByChainId(CHAIN_137)).toBeNull();
    });
  });
});
