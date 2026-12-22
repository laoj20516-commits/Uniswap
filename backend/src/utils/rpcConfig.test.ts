/**
 * rpcConfig 单元测试：getOrderedRpcUrls 顺序与去重
 *
 * 全系统统一从 repo 根目录 .env.defaults 获取环境变量，测试前加载，不断言「无 env」。
 * 顺序：REACT_APP_LOCAL_ANVIL_FORK（若 true）→ env 覆盖 → QuickNode → Default → Fallback EXTRA。
 *
 * Cloud Default→EXTRA 闭环（生产云环境）统一在：
 *   src/utils/rpcCloudProductionOrder.test.ts
 *   yarn workspace backend test:rpc-cloud-default-extra
 *   yarn workspace backend verify:rpc-cloud-default-extra
 *
 * 运行：yarn workspace backend test:rpc-config-and-tier
 * 或：yarn workspace backend test:jest --testPathPattern=rpcConfig.test（run-jest 会将 . 按字面量转义）
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: any) => {
  toBe: (expected: any) => void
  toEqual: (expected: any) => void
  toContain: (expected: any) => void
  toHaveLength: (n: number) => void
  toBeGreaterThan: (n: number) => void
  toBeGreaterThanOrEqual: (n: number) => void
  toBeLessThan: (n: number) => void
  toMatch: (expected: RegExp | string) => void
  not: {
    toBe: (expected: any) => void
    toEqual: (expected: any) => void
    toContain: (expected: any) => void
    toMatch: (expected: RegExp | string) => void
  }
}

import { loadRepoEnvDefaultsOnce } from '../config/loadRepoEnvDefaults.js'

// 与 index.ts / config/env.ts 一致：统一从 repo 根 .env.defaults 加载（幂等）
loadRepoEnvDefaultsOnce()

import { ChainId } from '../types/tradingApi.js'
import {
  FALLBACK_RPC_URLS,
  getEnvOverrideRpcUrl,
  getFallbackRpcUrl,
  getOrderedRpcUrls,
  getOrderedRpcUrlsForQuote,
} from './rpcConfig.js'
import {
  withCloudProductionRpcEnv,
} from './rpcCloudProductionOrder.js'

describe('getFallbackRpcUrl', () => {
  it('should default null|undefined to UniverseChainId.Mainnet Default RPC', () => {
    expect(getFallbackRpcUrl(null)).toBe(FALLBACK_RPC_URLS[ChainId._1])
    expect(getFallbackRpcUrl(undefined)).toBe(FALLBACK_RPC_URLS[ChainId._1])
  })

  it('should return null for non-universe chain ids (toSupportedChainId parity)', () => {
    expect(getFallbackRpcUrl(99999)).toBe(null)
    expect(getFallbackRpcUrl(Number.NaN)).toBe(null)
  })

  it('should return Base Default for ChainId 8453', () => {
    expect(getFallbackRpcUrl(ChainId._8453)).toBe(FALLBACK_RPC_URLS[ChainId._8453])
    expect(getFallbackRpcUrl(8453)).toBe(FALLBACK_RPC_URLS[ChainId._8453])
  })
})

describe('rpcConfig getOrderedRpcUrls', () => {
  const env = process.env as Record<string, string | undefined>

  /**
   * Fork prefers local first but still appends remotes (must not leave exclusive on).
   * Cloud Default→EXTRA matrix lives in rpcCloudProductionOrder.test.ts.
   */
  function withForkPreferLocalNonExclusiveEnv(run: () => void): void {
    const savedEx = env.RPC_LOCAL_NODE_EXCLUSIVE
    delete env.RPC_LOCAL_NODE_EXCLUSIVE
    try {
      run()
    } finally {
      if (savedEx !== undefined) {
        env.RPC_LOCAL_NODE_EXCLUSIVE = savedEx
      } else {
        delete env.RPC_LOCAL_NODE_EXCLUSIVE
      }
    }
  }

  it('should put RPC_URL_1 first for mainnet when MAINNET_RPC_URL is unset', () => {
    withCloudProductionRpcEnv(() => {
      const saved = env.RPC_URL_1
      const savedMain = env.MAINNET_RPC_URL
      const savedEth = env.ETH_RPC_URL
      env.RPC_URL_1 = 'https://custom.mainnet.example.com'
      delete env.MAINNET_RPC_URL
      delete env.ETH_RPC_URL
      try {
        const urls = getOrderedRpcUrls(1)
        expect(urls[0]).toBe('https://custom.mainnet.example.com')
        expect(urls).toContain(FALLBACK_RPC_URLS[ChainId._1])
      } finally {
        if (saved !== undefined) {env.RPC_URL_1 = saved}
        else {delete env.RPC_URL_1}
        if (savedMain !== undefined) {env.MAINNET_RPC_URL = savedMain}
        else {delete env.MAINNET_RPC_URL}
        if (savedEth !== undefined) {env.ETH_RPC_URL = savedEth}
        else {delete env.ETH_RPC_URL}
      }
    })
  })

  it('should put RPC_URL (generic) first when set and RPC_URL_<chainId> is unset', () => {
    const saved = env.RPC_URL
    const saved137 = env.RPC_URL_137
    env.RPC_URL = 'https://generic.example.com'
    delete env.RPC_URL_137
    try {
      const urls = getOrderedRpcUrls(137)
      expect(urls[0]).toBe('https://generic.example.com')
    } finally {
      if (saved !== undefined) {env.RPC_URL = saved}
      else {delete env.RPC_URL}
      if (saved137 !== undefined) {env.RPC_URL_137 = saved137}
      else {delete env.RPC_URL_137}
    }
  })

  it('should prefer MAINNET_RPC_URL over RPC_URL_1 for chain 1 when both differ', () => {
    const saved = env.MAINNET_RPC_URL
    const saved1 = env.RPC_URL_1
    const savedRpc = env.RPC_URL
    const savedLocal = env.RPC_LOCAL_NODE_URL
    const savedEx = env.RPC_LOCAL_NODE_EXCLUSIVE
    const savedEth = env.ETH_RPC_URL
    const savedFork = env.REACT_APP_LOCAL_ANVIL_FORK
    const savedAnvil1 = env.REACT_APP_LOCAL_ANVIL_RPC_1
    env.RPC_URL_1 = 'https://from-defaults.infura.example.com'
    env.MAINNET_RPC_URL = 'https://anvil-fork.example:8545'
    delete env.RPC_URL
    delete env.RPC_LOCAL_NODE_URL
    delete env.RPC_LOCAL_NODE_EXCLUSIVE
    delete env.ETH_RPC_URL
    delete env.REACT_APP_LOCAL_ANVIL_FORK
    delete env.REACT_APP_LOCAL_ANVIL_RPC_1
    try {
      const mainnetUrls = getOrderedRpcUrls(1)
      expect(mainnetUrls[0]).toBe('https://anvil-fork.example:8545')
      const polygonUrls = getOrderedRpcUrls(137)
      expect(polygonUrls).toContain(FALLBACK_RPC_URLS[ChainId._137] as string)
    } finally {
      if (saved !== undefined) {env.MAINNET_RPC_URL = saved}
      else {delete env.MAINNET_RPC_URL}
      if (saved1 !== undefined) {env.RPC_URL_1 = saved1}
      else {delete env.RPC_URL_1}
      if (savedRpc !== undefined) {env.RPC_URL = savedRpc}
      else {delete env.RPC_URL}
      if (savedLocal !== undefined) {env.RPC_LOCAL_NODE_URL = savedLocal}
      else {delete env.RPC_LOCAL_NODE_URL}
      if (savedEx !== undefined) {env.RPC_LOCAL_NODE_EXCLUSIVE = savedEx}
      else {delete env.RPC_LOCAL_NODE_EXCLUSIVE}
      if (savedEth !== undefined) {env.ETH_RPC_URL = savedEth}
      else {delete env.ETH_RPC_URL}
      if (savedFork !== undefined) {env.REACT_APP_LOCAL_ANVIL_FORK = savedFork}
      else {delete env.REACT_APP_LOCAL_ANVIL_FORK}
      if (savedAnvil1 !== undefined) {env.REACT_APP_LOCAL_ANVIL_RPC_1 = savedAnvil1}
      else {delete env.REACT_APP_LOCAL_ANVIL_RPC_1}
    }
  })

  describe('RPC_FALLBACK_URLS_<chainId>', () => {
    const PRIMARY = 'https://primary.sepolia.example/v2/key'
    const SECOND = 'https://second.sepolia.example/v3/key'
    const THIRD = 'https://third.sepolia.example'

    function withSepoliaEnv(fallbacks: string | undefined, run: () => void): void {
      withCloudProductionRpcEnv(() => {
        const saved = { primary: env.RPC_URL_11155111, fallbacks: env.RPC_FALLBACK_URLS_11155111 }
        env.RPC_URL_11155111 = PRIMARY
        if (fallbacks === undefined) {delete env.RPC_FALLBACK_URLS_11155111}
        else {env.RPC_FALLBACK_URLS_11155111 = fallbacks}
        try {
          run()
        } finally {
          if (saved.primary !== undefined) {env.RPC_URL_11155111 = saved.primary}
          else {delete env.RPC_URL_11155111}
          if (saved.fallbacks !== undefined) {env.RPC_FALLBACK_URLS_11155111 = saved.fallbacks}
          else {delete env.RPC_FALLBACK_URLS_11155111}
        }
      })
    }

    it('should try the configured fallbacks, in order, right after RPC_URL_<chainId>', () => {
      withSepoliaEnv(`${SECOND},${THIRD}`, () => {
        expect(getOrderedRpcUrls(ChainId._11155111).slice(0, 3)).toEqual([PRIMARY, SECOND, THIRD])
        expect(getOrderedRpcUrls(11155111).slice(0, 3)).toEqual([PRIMARY, SECOND, THIRD])
      })
    })

    it('should drop blanks, non-http(s) entries and duplicates of RPC_URL_<chainId>', () => {
      withSepoliaEnv(` , ftp://bad.example, ${PRIMARY}, ${SECOND} ,`, () => {
        const urls = getOrderedRpcUrls(11155111)
        expect(urls.slice(0, 2)).toEqual([PRIMARY, SECOND])
        expect(urls.filter((u) => u === PRIMARY)).toHaveLength(1)
        expect(urls.some((u) => u.startsWith('ftp:') || u.trim() === '')).toBe(false)
      })
    })

    it('should leave the order unchanged when unset or blank', () => {
      withSepoliaEnv(undefined, () => {
        const unset = getOrderedRpcUrls(11155111)
        withSepoliaEnv('  ', () => {
          expect(getOrderedRpcUrls(11155111)).toEqual(unset)
        })
        expect(unset[0]).toBe(PRIMARY)
        expect(unset).not.toContain(SECOND)
      })
    })
  })

  it('should deduplicate URLs when env equals Default', () => {
    withCloudProductionRpcEnv(() => {
      const saved = env.RPC_URL_137
      env.RPC_URL_137 = FALLBACK_RPC_URLS[ChainId._137]
      try {
        const urls = getOrderedRpcUrls(137)
        const polygonUrl = FALLBACK_RPC_URLS[ChainId._137]
        expect(urls.filter((u) => u === polygonUrl)).toHaveLength(1)
      } finally {
        if (saved !== undefined) {env.RPC_URL_137 = saved}
        else {delete env.RPC_URL_137}
      }
    })
  })

  it('should return non-empty array for chain with only Default (e.g. Polygon)', () => {
    withCloudProductionRpcEnv(() => {
      const urls = getOrderedRpcUrls(137)
      expect(urls.length).toBeGreaterThanOrEqual(1)
      expect(urls).toContain(FALLBACK_RPC_URLS[ChainId._137])
    })
  })

  it('should place RPC_LOCAL_NODE_URL after remote RPC when local fork is not preferred', () => {
    const savedLocal = env.RPC_LOCAL_NODE_URL
    const saved1 = env.RPC_URL_1
    const savedMain = env.MAINNET_RPC_URL
    const savedEx = env.RPC_LOCAL_NODE_EXCLUSIVE
    const savedEth = env.ETH_RPC_URL
    const savedFork = env.REACT_APP_LOCAL_ANVIL_FORK
    env.RPC_LOCAL_NODE_URL = 'http://127.0.0.1:8545'
    env.RPC_URL_1 = 'https://custom.mainnet.example.com'
    delete env.MAINNET_RPC_URL
    delete env.RPC_LOCAL_NODE_EXCLUSIVE
    delete env.ETH_RPC_URL
    delete env.REACT_APP_LOCAL_ANVIL_FORK
    try {
      const urls = getOrderedRpcUrls(1)
      expect(urls[0]).toBe('https://custom.mainnet.example.com')
      expect(urls[urls.length - 1]).toBe('http://127.0.0.1:8545')
    } finally {
      if (savedLocal !== undefined) {env.RPC_LOCAL_NODE_URL = savedLocal}
      else {delete env.RPC_LOCAL_NODE_URL}
      if (saved1 !== undefined) {env.RPC_URL_1 = saved1}
      else {delete env.RPC_URL_1}
      if (savedMain !== undefined) {env.MAINNET_RPC_URL = savedMain}
      else {delete env.MAINNET_RPC_URL}
      if (savedEx !== undefined) {env.RPC_LOCAL_NODE_EXCLUSIVE = savedEx}
      else {delete env.RPC_LOCAL_NODE_EXCLUSIVE}
      if (savedEth !== undefined) {env.ETH_RPC_URL = savedEth}
      else {delete env.ETH_RPC_URL}
      if (savedFork !== undefined) {env.REACT_APP_LOCAL_ANVIL_FORK = savedFork}
      else {delete env.REACT_APP_LOCAL_ANVIL_FORK}
    }
  })

  it('should prepend RPC_LOCAL_NODE_URL before remote RPC when REACT_APP_LOCAL_ANVIL_FORK=true', () => {
    withForkPreferLocalNonExclusiveEnv(() => {
      const savedLocal = env.RPC_LOCAL_NODE_URL
      const saved1 = env.RPC_URL_1
      const savedMain = env.MAINNET_RPC_URL
      const savedEth = env.ETH_RPC_URL
      const savedFork = env.REACT_APP_LOCAL_ANVIL_FORK
      const savedAnvil1 = env.REACT_APP_LOCAL_ANVIL_RPC_1
      env.RPC_LOCAL_NODE_URL = 'http://127.0.0.1:8545'
      env.RPC_URL_1 = 'https://custom.mainnet.example.com'
      env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
      delete env.MAINNET_RPC_URL
      delete env.ETH_RPC_URL
      delete env.REACT_APP_LOCAL_ANVIL_RPC_1
      try {
        const urls = getOrderedRpcUrls(1)
        expect(urls[0]).toBe('http://127.0.0.1:8545')
        expect(urls[1]).toBe('https://custom.mainnet.example.com')
        expect(urls).toContain(FALLBACK_RPC_URLS[ChainId._1] as string)
      } finally {
        if (savedLocal !== undefined) {env.RPC_LOCAL_NODE_URL = savedLocal}
        else {delete env.RPC_LOCAL_NODE_URL}
        if (saved1 !== undefined) {env.RPC_URL_1 = saved1}
        else {delete env.RPC_URL_1}
        if (savedMain !== undefined) {env.MAINNET_RPC_URL = savedMain}
        else {delete env.MAINNET_RPC_URL}
        if (savedEth !== undefined) {env.ETH_RPC_URL = savedEth}
        else {delete env.ETH_RPC_URL}
        if (savedFork !== undefined) {env.REACT_APP_LOCAL_ANVIL_FORK = savedFork}
        else {delete env.REACT_APP_LOCAL_ANVIL_FORK}
        if (savedAnvil1 !== undefined) {env.REACT_APP_LOCAL_ANVIL_RPC_1 = savedAnvil1}
        else {delete env.REACT_APP_LOCAL_ANVIL_RPC_1}
      }
    })
  })

  it('should keep Zora Default and EXTRA under exclusive when chain has no Anvil pin', () => {
    const keys = [
      'RPC_LOCAL_NODE_EXCLUSIVE',
      'REACT_APP_LOCAL_ANVIL_FORK',
      'REACT_APP_LOCAL_ANVIL_RPC_1',
      'REACT_APP_LOCAL_ANVIL_RPC_8453',
      'RPC_LOCAL_NODE_URL',
      'RPC_URL_7777777',
    ] as const
    const saved: Record<string, string | undefined> = {}
    for (const key of keys) {
      saved[key] = env[key]
    }
    try {
      env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
      env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
      env.REACT_APP_LOCAL_ANVIL_RPC_1 = 'http://127.0.0.1:8545'
      env.REACT_APP_LOCAL_ANVIL_RPC_8453 = 'http://127.0.0.1:8546'
      env.RPC_LOCAL_NODE_URL = 'http://127.0.0.1:8545'
      env.RPC_URL_7777777 = 'https://rpc.zora.energy/'
      const urls = getOrderedRpcUrls(7777777)
      const defaultUrl = FALLBACK_RPC_URLS[ChainId._7777777] as string
      expect(urls.some((u) => u.includes('127.0.0.1'))).toBe(false)
      expect(urls).toContain(defaultUrl)
      expect(urls).toContain('https://zora.drpc.org')
      expect(urls.indexOf(defaultUrl)).toBeLessThan(urls.indexOf('https://zora.drpc.org'))
    } finally {
      for (const key of keys) {
        if (saved[key] !== undefined) {
          env[key] = saved[key]
        } else {
          delete env[key]
        }
      }
    }
  })

  it('should prepend local Anvil URL for mainnet when REACT_APP_LOCAL_ANVIL_FORK=true', () => {
    const saved = env.REACT_APP_LOCAL_ANVIL_FORK
    const savedOverride = env.REACT_APP_LOCAL_ANVIL_RPC_1
    env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    delete env.REACT_APP_LOCAL_ANVIL_RPC_1
    try {
      const urls = getOrderedRpcUrls(1)
      expect(urls[0]).toBe('http://127.0.0.1:8545')
    } finally {
      if (saved !== undefined) {env.REACT_APP_LOCAL_ANVIL_FORK = saved}
      else {delete env.REACT_APP_LOCAL_ANVIL_FORK}
      if (savedOverride !== undefined) {env.REACT_APP_LOCAL_ANVIL_RPC_1 = savedOverride}
      else {delete env.REACT_APP_LOCAL_ANVIL_RPC_1}
    }
  })

  it('should not invent Base :8546 when REACT_APP_LOCAL_ANVIL_RPC_8453 is unset', () => {
    const saved = env.REACT_APP_LOCAL_ANVIL_FORK
    const savedOverride = env.REACT_APP_LOCAL_ANVIL_RPC_8453
    env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    delete env.REACT_APP_LOCAL_ANVIL_RPC_8453
    try {
      const urls = getOrderedRpcUrls(8453)
      expect(urls[0]).not.toBe('http://127.0.0.1:8546')
      expect(urls.some((u) => u.includes('127.0.0.1:8546'))).toBe(false)
    } finally {
      if (saved !== undefined) {env.REACT_APP_LOCAL_ANVIL_FORK = saved}
      else {delete env.REACT_APP_LOCAL_ANVIL_FORK}
      if (savedOverride !== undefined) {env.REACT_APP_LOCAL_ANVIL_RPC_8453 = savedOverride}
      else {delete env.REACT_APP_LOCAL_ANVIL_RPC_8453}
    }
  })

  it('should prepend explicit Base Anvil URL when REACT_APP_LOCAL_ANVIL_RPC_8453 is set', () => {
    const saved = env.REACT_APP_LOCAL_ANVIL_FORK
    const savedOverride = env.REACT_APP_LOCAL_ANVIL_RPC_8453
    env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    env.REACT_APP_LOCAL_ANVIL_RPC_8453 = 'http://127.0.0.1:8546'
    try {
      const urls = getOrderedRpcUrls(8453)
      expect(urls[0]).toBe('http://127.0.0.1:8546')
    } finally {
      if (saved !== undefined) {env.REACT_APP_LOCAL_ANVIL_FORK = saved}
      else {delete env.REACT_APP_LOCAL_ANVIL_FORK}
      if (savedOverride !== undefined) {env.REACT_APP_LOCAL_ANVIL_RPC_8453 = savedOverride}
      else {delete env.REACT_APP_LOCAL_ANVIL_RPC_8453}
    }
  })

  it('should not attach mainnet Anvil :8545 under exclusive Base lists', () => {
    const savedLocal = env.RPC_LOCAL_NODE_URL
    const savedEx = env.RPC_LOCAL_NODE_EXCLUSIVE
    const savedFork = env.REACT_APP_LOCAL_ANVIL_FORK
    const savedAnvil1 = env.REACT_APP_LOCAL_ANVIL_RPC_1
    const savedAnvil8453 = env.REACT_APP_LOCAL_ANVIL_RPC_8453
    const savedRpc = env.RPC_URL
    const savedMain = env.MAINNET_RPC_URL
    env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    env.RPC_LOCAL_NODE_URL = 'http://127.0.0.1:8545'
    env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    env.REACT_APP_LOCAL_ANVIL_RPC_1 = 'http://127.0.0.1:8545'
    delete env.REACT_APP_LOCAL_ANVIL_RPC_8453
    env.RPC_URL = 'http://127.0.0.1:8545'
    env.MAINNET_RPC_URL = 'http://127.0.0.1:8545'
    try {
      const urls = getOrderedRpcUrls(8453)
      expect(urls.some((u) => u.includes('127.0.0.1:8545'))).toBe(false)
      expect(urls.length).toBeGreaterThan(0)
      expect(urls[0]).not.toMatch(/127\.0\.0\.1:854[56]/)
    } finally {
      if (savedLocal !== undefined) {env.RPC_LOCAL_NODE_URL = savedLocal}
      else {delete env.RPC_LOCAL_NODE_URL}
      if (savedEx !== undefined) {env.RPC_LOCAL_NODE_EXCLUSIVE = savedEx}
      else {delete env.RPC_LOCAL_NODE_EXCLUSIVE}
      if (savedFork !== undefined) {env.REACT_APP_LOCAL_ANVIL_FORK = savedFork}
      else {delete env.REACT_APP_LOCAL_ANVIL_FORK}
      if (savedAnvil1 !== undefined) {env.REACT_APP_LOCAL_ANVIL_RPC_1 = savedAnvil1}
      else {delete env.REACT_APP_LOCAL_ANVIL_RPC_1}
      if (savedAnvil8453 !== undefined) {env.REACT_APP_LOCAL_ANVIL_RPC_8453 = savedAnvil8453}
      else {delete env.REACT_APP_LOCAL_ANVIL_RPC_8453}
      if (savedRpc !== undefined) {env.RPC_URL = savedRpc}
      else {delete env.RPC_URL}
      if (savedMain !== undefined) {env.MAINNET_RPC_URL = savedMain}
      else {delete env.MAINNET_RPC_URL}
    }
  })

  it('should keep Base remote failover under exclusive mode when RPC_URL_8453 is set', () => {
    const savedLocal = env.RPC_LOCAL_NODE_URL
    const savedEx = env.RPC_LOCAL_NODE_EXCLUSIVE
    const savedFork = env.REACT_APP_LOCAL_ANVIL_FORK
    const savedAnvil8453 = env.REACT_APP_LOCAL_ANVIL_RPC_8453
    const savedRpc8453 = env.RPC_URL_8453
    const savedBase = env.BASE_RPC_URL
    env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    env.RPC_LOCAL_NODE_URL = 'http://127.0.0.1:8545'
    env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    delete env.REACT_APP_LOCAL_ANVIL_RPC_8453
    env.RPC_URL_8453 = 'https://mainnet.base.org'
    delete env.BASE_RPC_URL
    try {
      const urls = getOrderedRpcUrls(8453)
      expect(urls[0]).toBe('https://mainnet.base.org')
      expect(urls).toContain('https://base-rpc.publicnode.com/')
      expect(urls.length).toBeGreaterThan(1)
    } finally {
      if (savedLocal !== undefined) {env.RPC_LOCAL_NODE_URL = savedLocal}
      else {delete env.RPC_LOCAL_NODE_URL}
      if (savedEx !== undefined) {env.RPC_LOCAL_NODE_EXCLUSIVE = savedEx}
      else {delete env.RPC_LOCAL_NODE_EXCLUSIVE}
      if (savedFork !== undefined) {env.REACT_APP_LOCAL_ANVIL_FORK = savedFork}
      else {delete env.REACT_APP_LOCAL_ANVIL_FORK}
      if (savedAnvil8453 !== undefined) {env.REACT_APP_LOCAL_ANVIL_RPC_8453 = savedAnvil8453}
      else {delete env.REACT_APP_LOCAL_ANVIL_RPC_8453}
      if (savedRpc8453 !== undefined) {env.RPC_URL_8453 = savedRpc8453}
      else {delete env.RPC_URL_8453}
      if (savedBase !== undefined) {env.BASE_RPC_URL = savedBase}
      else {delete env.BASE_RPC_URL}
    }
  })

  it('should respect REACT_APP_LOCAL_ANVIL_RPC_<chainId> for ordered list', () => {
    const saved = env.REACT_APP_LOCAL_ANVIL_FORK
    const savedOverride = env.REACT_APP_LOCAL_ANVIL_RPC_1
    env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    env.REACT_APP_LOCAL_ANVIL_RPC_1 = 'http://127.0.0.1:9999'
    try {
      const urls = getOrderedRpcUrls(1)
      expect(urls[0]).toBe('http://127.0.0.1:9999')
    } finally {
      if (saved !== undefined) {env.REACT_APP_LOCAL_ANVIL_FORK = saved}
      else {delete env.REACT_APP_LOCAL_ANVIL_FORK}
      if (savedOverride !== undefined) {env.REACT_APP_LOCAL_ANVIL_RPC_1 = savedOverride}
      else {delete env.REACT_APP_LOCAL_ANVIL_RPC_1}
    }
  })

  it('should use REACT_APP_RPC_URL_137 when RPC_URL_137 and RPC_URL are unset and RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK=true', () => {
    const saved137 = env.RPC_URL_137
    const savedRpc = env.RPC_URL
    const savedReact = env.REACT_APP_RPC_URL_137
    const savedAllowReact = env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK
    delete env.RPC_URL_137
    delete env.RPC_URL
    env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK = 'true'
    env.REACT_APP_RPC_URL_137 = 'https://react-polygon-only.example/rpc'
    try {
      expect(getEnvOverrideRpcUrl(137)).toBe('https://react-polygon-only.example/rpc')
    } finally {
      if (saved137 !== undefined) {env.RPC_URL_137 = saved137}
      else {delete env.RPC_URL_137}
      if (savedRpc !== undefined) {env.RPC_URL = savedRpc}
      else {delete env.RPC_URL}
      if (savedReact !== undefined) {env.REACT_APP_RPC_URL_137 = savedReact}
      else {delete env.REACT_APP_RPC_URL_137}
      if (savedAllowReact !== undefined) {env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK = savedAllowReact}
      else {delete env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK}
    }
  })

  it('should use REACT_APP_RPC_URL_1 when server mainnet override keys are unset and RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK=true', () => {
    const saved1 = env.RPC_URL_1
    const savedMain = env.MAINNET_RPC_URL
    const savedEth = env.ETH_RPC_URL
    const savedRpc = env.RPC_URL
    const savedReact1 = env.REACT_APP_RPC_URL_1
    const savedReactMain = env.REACT_APP_MAINNET_RPC_URL
    const savedReactPub = env.REACT_APP_PUBLIC_RPC_URL
    const savedReactGen = env.REACT_APP_RPC_URL
    const savedAllowReact = env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK
    delete env.RPC_URL_1
    delete env.MAINNET_RPC_URL
    delete env.ETH_RPC_URL
    delete env.RPC_URL
    delete env.REACT_APP_MAINNET_RPC_URL
    delete env.REACT_APP_PUBLIC_RPC_URL
    delete env.REACT_APP_RPC_URL
    env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK = 'true'
    env.REACT_APP_RPC_URL_1 = 'https://react-mainnet-only.example/rpc'
    try {
      expect(getEnvOverrideRpcUrl(1)).toBe('https://react-mainnet-only.example/rpc')
    } finally {
      if (saved1 !== undefined) {env.RPC_URL_1 = saved1}
      else {delete env.RPC_URL_1}
      if (savedMain !== undefined) {env.MAINNET_RPC_URL = savedMain}
      else {delete env.MAINNET_RPC_URL}
      if (savedEth !== undefined) {env.ETH_RPC_URL = savedEth}
      else {delete env.ETH_RPC_URL}
      if (savedRpc !== undefined) {env.RPC_URL = savedRpc}
      else {delete env.RPC_URL}
      if (savedReact1 !== undefined) {env.REACT_APP_RPC_URL_1 = savedReact1}
      else {delete env.REACT_APP_RPC_URL_1}
      if (savedReactMain !== undefined) {env.REACT_APP_MAINNET_RPC_URL = savedReactMain}
      else {delete env.REACT_APP_MAINNET_RPC_URL}
      if (savedReactPub !== undefined) {env.REACT_APP_PUBLIC_RPC_URL = savedReactPub}
      else {delete env.REACT_APP_PUBLIC_RPC_URL}
      if (savedReactGen !== undefined) {env.REACT_APP_RPC_URL = savedReactGen}
      else {delete env.REACT_APP_RPC_URL}
      if (savedAllowReact !== undefined) {env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK = savedAllowReact}
      else {delete env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK}
    }
  })

  it('should use JSON_RPC_PROVIDER_POLYGON when RPC/REACT unset and RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK=true', () => {
    const saved137 = env.RPC_URL_137
    const savedRpc = env.RPC_URL
    const savedReact = env.REACT_APP_RPC_URL_137
    const savedAllow = env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK
    const sorKey = 'JSON_RPC_PROVIDER_POLYGON'
    const savedSor = env[sorKey]
    delete env.RPC_URL_137
    delete env.RPC_URL
    delete env.REACT_APP_RPC_URL_137
    env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK = 'true'
    env[sorKey] = 'https://sor-polygon-only.example/rpc'
    try {
      expect(getEnvOverrideRpcUrl(137)).toBe('https://sor-polygon-only.example/rpc')
    } finally {
      if (saved137 !== undefined) {env.RPC_URL_137 = saved137}
      else {delete env.RPC_URL_137}
      if (savedRpc !== undefined) {env.RPC_URL = savedRpc}
      else {delete env.RPC_URL}
      if (savedReact !== undefined) {env.REACT_APP_RPC_URL_137 = savedReact}
      else {delete env.REACT_APP_RPC_URL_137}
      if (savedAllow !== undefined) {env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK = savedAllow}
      else {delete env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK}
      if (savedSor !== undefined) {env[sorKey] = savedSor}
      else {delete env[sorKey]}
    }
  })

  it('should not read REACT_APP when RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK is false and server keys are unset', () => {
    const saved137 = env.RPC_URL_137
    const savedRpc = env.RPC_URL
    const savedReact = env.REACT_APP_RPC_URL_137
    const savedAllowReact = env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK
    delete env.RPC_URL_137
    delete env.RPC_URL
    env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK = 'false'
    env.REACT_APP_RPC_URL_137 = 'https://react-should-not-be-used.example/rpc'
    try {
      expect(getEnvOverrideRpcUrl(137)).toBe(null)
    } finally {
      if (saved137 !== undefined) {env.RPC_URL_137 = saved137}
      else {delete env.RPC_URL_137}
      if (savedRpc !== undefined) {env.RPC_URL = savedRpc}
      else {delete env.RPC_URL}
      if (savedReact !== undefined) {env.REACT_APP_RPC_URL_137 = savedReact}
      else {delete env.REACT_APP_RPC_URL_137}
      if (savedAllowReact !== undefined) {env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK = savedAllowReact}
      else {delete env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK}
    }
  })

  it('should ignore REACT_APP_RPC_URL_1 when allowReactAppFallback is false', () => {
    const saved1 = env.RPC_URL_1
    const savedMain = env.MAINNET_RPC_URL
    const savedEth = env.ETH_RPC_URL
    const savedRpc = env.RPC_URL
    const savedReact1 = env.REACT_APP_RPC_URL_1
    delete env.RPC_URL_1
    delete env.MAINNET_RPC_URL
    delete env.ETH_RPC_URL
    delete env.RPC_URL
    env.REACT_APP_RPC_URL_1 = 'https://react-should-not-use.example/rpc'
    try {
      expect(getEnvOverrideRpcUrl(1, { allowReactAppFallback: false })).toBe(null)
    } finally {
      if (saved1 !== undefined) {env.RPC_URL_1 = saved1}
      else {delete env.RPC_URL_1}
      if (savedMain !== undefined) {env.MAINNET_RPC_URL = savedMain}
      else {delete env.MAINNET_RPC_URL}
      if (savedEth !== undefined) {env.ETH_RPC_URL = savedEth}
      else {delete env.ETH_RPC_URL}
      if (savedRpc !== undefined) {env.RPC_URL = savedRpc}
      else {delete env.RPC_URL}
      if (savedReact1 !== undefined) {env.REACT_APP_RPC_URL_1 = savedReact1}
      else {delete env.REACT_APP_RPC_URL_1}
    }
  })

  it('should return only local/env URLs when RPC_LOCAL_NODE_EXCLUSIVE is true', () => {
    const savedLocal = env.RPC_LOCAL_NODE_URL
    const savedEx = env.RPC_LOCAL_NODE_EXCLUSIVE
    const saved1 = env.RPC_URL_1
    const savedRpc = env.RPC_URL
    const savedMain = env.MAINNET_RPC_URL
    const savedEth = env.ETH_RPC_URL
    env.RPC_LOCAL_NODE_EXCLUSIVE = 'true'
    env.RPC_LOCAL_NODE_URL = 'http://127.0.0.1:8545'
    delete env.RPC_URL_1
    delete env.RPC_URL
    delete env.MAINNET_RPC_URL
    delete env.ETH_RPC_URL
    try {
      const urls = getOrderedRpcUrls(1)
      expect(urls).toEqual(['http://127.0.0.1:8545'])
    } finally {
      if (savedLocal !== undefined) {env.RPC_LOCAL_NODE_URL = savedLocal}
      else {delete env.RPC_LOCAL_NODE_URL}
      if (savedEx !== undefined) {env.RPC_LOCAL_NODE_EXCLUSIVE = savedEx}
      else {delete env.RPC_LOCAL_NODE_EXCLUSIVE}
      if (saved1 !== undefined) {env.RPC_URL_1 = saved1}
      else {delete env.RPC_URL_1}
      if (savedRpc !== undefined) {env.RPC_URL = savedRpc}
      else {delete env.RPC_URL}
      if (savedMain !== undefined) {env.MAINNET_RPC_URL = savedMain}
      else {delete env.MAINNET_RPC_URL}
      if (savedEth !== undefined) {env.ETH_RPC_URL = savedEth}
      else {delete env.ETH_RPC_URL}
    }
  })

  it('should ignore remote MAINNET_RPC_URL when exclusive Anvil is already resolved', () => {
    const savedLocal = env.RPC_LOCAL_NODE_URL
    const savedEx = env.RPC_LOCAL_NODE_EXCLUSIVE
    const savedMain = env.MAINNET_RPC_URL
    const savedFork = env.REACT_APP_LOCAL_ANVIL_FORK
    const savedAnvil1 = env.REACT_APP_LOCAL_ANVIL_RPC_1
    env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    env.RPC_LOCAL_NODE_URL = 'http://127.0.0.1:8545'
    env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    env.REACT_APP_LOCAL_ANVIL_RPC_1 = 'http://127.0.0.1:8545'
    env.MAINNET_RPC_URL = 'https://eth-mainnet.g.alchemy.com/v2/test'
    try {
      expect(getOrderedRpcUrls(1)).toEqual(['http://127.0.0.1:8545'])
    } finally {
      if (savedLocal !== undefined) {env.RPC_LOCAL_NODE_URL = savedLocal}
      else {delete env.RPC_LOCAL_NODE_URL}
      if (savedEx !== undefined) {env.RPC_LOCAL_NODE_EXCLUSIVE = savedEx}
      else {delete env.RPC_LOCAL_NODE_EXCLUSIVE}
      if (savedMain !== undefined) {env.MAINNET_RPC_URL = savedMain}
      else {delete env.MAINNET_RPC_URL}
      if (savedFork !== undefined) {env.REACT_APP_LOCAL_ANVIL_FORK = savedFork}
      else {delete env.REACT_APP_LOCAL_ANVIL_FORK}
      if (savedAnvil1 !== undefined) {env.REACT_APP_LOCAL_ANVIL_RPC_1 = savedAnvil1}
      else {delete env.REACT_APP_LOCAL_ANVIL_RPC_1}
    }
  })

  it('should honor deprecated RPC_ALLOW_REACT_APP_FALLBACK when RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK is unset', () => {
    const saved137 = env.RPC_URL_137
    const savedRpc = env.RPC_URL
    const savedReact = env.REACT_APP_RPC_URL_137
    const savedNew = env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK
    const savedOld = env.RPC_ALLOW_REACT_APP_FALLBACK
    delete env.RPC_URL_137
    delete env.RPC_URL
    delete env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK
    env.RPC_ALLOW_REACT_APP_FALLBACK = 'true'
    env.REACT_APP_RPC_URL_137 = 'https://deprecated-alias.example/rpc'
    try {
      expect(getEnvOverrideRpcUrl(137)).toBe('https://deprecated-alias.example/rpc')
    } finally {
      if (saved137 !== undefined) {env.RPC_URL_137 = saved137}
      else {delete env.RPC_URL_137}
      if (savedRpc !== undefined) {env.RPC_URL = savedRpc}
      else {delete env.RPC_URL}
      if (savedReact !== undefined) {env.REACT_APP_RPC_URL_137 = savedReact}
      else {delete env.REACT_APP_RPC_URL_137}
      if (savedNew !== undefined) {env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK = savedNew}
      else {delete env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK}
      if (savedOld !== undefined) {env.RPC_ALLOW_REACT_APP_FALLBACK = savedOld}
      else {delete env.RPC_ALLOW_REACT_APP_FALLBACK}
    }
  })

  it('should ignore deprecated RPC_ALLOW_REACT_APP_FALLBACK when RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK is explicitly false', () => {
    const saved137 = env.RPC_URL_137
    const savedRpc = env.RPC_URL
    const savedReact = env.REACT_APP_RPC_URL_137
    const savedNew = env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK
    const savedOld = env.RPC_ALLOW_REACT_APP_FALLBACK
    delete env.RPC_URL_137
    delete env.RPC_URL
    env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK = 'false'
    env.RPC_ALLOW_REACT_APP_FALLBACK = 'true'
    env.REACT_APP_RPC_URL_137 = 'https://should-not-use.example/rpc'
    try {
      expect(getEnvOverrideRpcUrl(137)).toBe(null)
    } finally {
      if (saved137 !== undefined) {env.RPC_URL_137 = saved137}
      else {delete env.RPC_URL_137}
      if (savedRpc !== undefined) {env.RPC_URL = savedRpc}
      else {delete env.RPC_URL}
      if (savedReact !== undefined) {env.REACT_APP_RPC_URL_137 = savedReact}
      else {delete env.REACT_APP_RPC_URL_137}
      if (savedNew !== undefined) {env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK = savedNew}
      else {delete env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK}
      if (savedOld !== undefined) {env.RPC_ALLOW_REACT_APP_FALLBACK = savedOld}
      else {delete env.RPC_ALLOW_REACT_APP_FALLBACK}
    }
  })

  it('should demote Anvil in getOrderedRpcUrlsForQuote when subgraph-first prefers live RPC', () => {
    const savedFork = env.REACT_APP_LOCAL_ANVIL_FORK
    const savedExclusive = env.RPC_LOCAL_NODE_EXCLUSIVE
    const savedLocalOnly = env.USE_LOCAL_ONLY
    const savedSubgraph = env.QUOTE_USE_SUBGRAPH_FIRST
    const savedPrefer = env.QUOTE_PREFER_LIVE_RPC
    env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    delete env.RPC_LOCAL_NODE_EXCLUSIVE
    env.USE_LOCAL_ONLY = 'false'
    env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    delete env.QUOTE_PREFER_LIVE_RPC
    try {
      const all = getOrderedRpcUrls(1)
      const quote = getOrderedRpcUrlsForQuote(1)
      expect(all.length).toBeGreaterThan(0)
      expect(quote.length).toBeGreaterThan(0)
      // Wallet/rpc-proxy may still put Anvil first; quote tip probes must prefer live Infura/QN.
      if (all[0]?.includes('8545')) {
        expect(quote[0]?.includes('8545')).toBe(false)
        expect(quote.some((u) => u.includes('8545'))).toBe(true)
      }
    } finally {
      if (savedFork !== undefined) {env.REACT_APP_LOCAL_ANVIL_FORK = savedFork}
      else {delete env.REACT_APP_LOCAL_ANVIL_FORK}
      if (savedExclusive !== undefined) {env.RPC_LOCAL_NODE_EXCLUSIVE = savedExclusive}
      else {delete env.RPC_LOCAL_NODE_EXCLUSIVE}
      if (savedLocalOnly !== undefined) {env.USE_LOCAL_ONLY = savedLocalOnly}
      else {delete env.USE_LOCAL_ONLY}
      if (savedSubgraph !== undefined) {env.QUOTE_USE_SUBGRAPH_FIRST = savedSubgraph}
      else {delete env.QUOTE_USE_SUBGRAPH_FIRST}
      if (savedPrefer !== undefined) {env.QUOTE_PREFER_LIVE_RPC = savedPrefer}
      else {delete env.QUOTE_PREFER_LIVE_RPC}
    }
  })

  it('should keep Anvil first in getOrderedRpcUrlsForQuote when Anvil exclusive E2E mode', () => {
    const savedFork = env.REACT_APP_LOCAL_ANVIL_FORK
    const savedExclusive = env.RPC_LOCAL_NODE_EXCLUSIVE
    const savedLocalOnly = env.USE_LOCAL_ONLY
    const savedSubgraph = env.QUOTE_USE_SUBGRAPH_FIRST
    const savedPrefer = env.QUOTE_PREFER_LIVE_RPC
    env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    env.USE_LOCAL_ONLY = 'false'
    env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    delete env.QUOTE_PREFER_LIVE_RPC
    try {
      const all = getOrderedRpcUrls(1)
      const quote = getOrderedRpcUrlsForQuote(1)
      expect(quote).toEqual(all)
      if (all[0]?.includes('8545')) {
        expect(quote[0]?.includes('8545')).toBe(true)
      }
    } finally {
      if (savedFork !== undefined) {env.REACT_APP_LOCAL_ANVIL_FORK = savedFork}
      else {delete env.REACT_APP_LOCAL_ANVIL_FORK}
      if (savedExclusive !== undefined) {env.RPC_LOCAL_NODE_EXCLUSIVE = savedExclusive}
      else {delete env.RPC_LOCAL_NODE_EXCLUSIVE}
      if (savedLocalOnly !== undefined) {env.USE_LOCAL_ONLY = savedLocalOnly}
      else {delete env.USE_LOCAL_ONLY}
      if (savedSubgraph !== undefined) {env.QUOTE_USE_SUBGRAPH_FIRST = savedSubgraph}
      else {delete env.QUOTE_USE_SUBGRAPH_FIRST}
      if (savedPrefer !== undefined) {env.QUOTE_PREFER_LIVE_RPC = savedPrefer}
      else {delete env.QUOTE_PREFER_LIVE_RPC}
    }
  })

  it('should match getOrderedRpcUrls in getOrderedRpcUrlsForQuote when Anvil fork is off', () => {
    const savedFork = env.REACT_APP_LOCAL_ANVIL_FORK
    const savedExclusive = env.RPC_LOCAL_NODE_EXCLUSIVE
    const savedLocalOnly = env.USE_LOCAL_ONLY
    const savedSubgraph = env.QUOTE_USE_SUBGRAPH_FIRST
    const savedPrefer = env.QUOTE_PREFER_LIVE_RPC
    delete env.REACT_APP_LOCAL_ANVIL_FORK
    delete env.RPC_LOCAL_NODE_EXCLUSIVE
    env.USE_LOCAL_ONLY = 'false'
    env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    delete env.QUOTE_PREFER_LIVE_RPC
    try {
      expect(getOrderedRpcUrlsForQuote(1)).toEqual(getOrderedRpcUrls(1))
    } finally {
      if (savedFork !== undefined) {env.REACT_APP_LOCAL_ANVIL_FORK = savedFork}
      else {delete env.REACT_APP_LOCAL_ANVIL_FORK}
      if (savedExclusive !== undefined) {env.RPC_LOCAL_NODE_EXCLUSIVE = savedExclusive}
      else {delete env.RPC_LOCAL_NODE_EXCLUSIVE}
      if (savedLocalOnly !== undefined) {env.USE_LOCAL_ONLY = savedLocalOnly}
      else {delete env.USE_LOCAL_ONLY}
      if (savedSubgraph !== undefined) {env.QUOTE_USE_SUBGRAPH_FIRST = savedSubgraph}
      else {delete env.QUOTE_USE_SUBGRAPH_FIRST}
      if (savedPrefer !== undefined) {env.QUOTE_PREFER_LIVE_RPC = savedPrefer}
      else {delete env.QUOTE_PREFER_LIVE_RPC}
    }
  })
})
