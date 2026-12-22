/**
 * rpcConfig 单元测试：getOrderedRpcUrls 顺序与去重
 *
 * 全系统统一从 repo 根目录 .env.defaults 获取环境变量，测试前加载，不断言「无 env」。
 * 顺序：REACT_APP_LOCAL_ANVIL_FORK（若 true）→ env 覆盖 → QuickNode → Default → Fallback EXTRA。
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
}

import { loadRepoEnvDefaultsOnce } from '../config/loadRepoEnvDefaults.js'

// 与 index.ts / config/env.ts 一致：统一从 repo 根 .env.defaults 加载（幂等）
loadRepoEnvDefaultsOnce()

import { ChainId } from '../types/tradingApi.js'
import {
  FALLBACK_RPC_URLS,
  FALLBACK_RPC_URLS_EXTRA,
  getEnvOverrideRpcUrl,
  getOrderedRpcUrls,
} from './rpcConfig.js'

describe('rpcConfig getOrderedRpcUrls', () => {
  const env = process.env as Record<string, string | undefined>

  it('should return Mainnet Default and Fallback EXTRA in order (Default before EXTRA)', () => {
    const urls = getOrderedRpcUrls(1)
    const defaultUrl = FALLBACK_RPC_URLS[ChainId._1] as string
    const extraUrl = 'https://eth-mainnet.public.blastapi.io'
    expect(urls).toContain(defaultUrl)
    expect(urls).toContain(extraUrl)
    expect(urls.indexOf(defaultUrl)).toBeLessThan(urls.indexOf(extraUrl))
  })

  it('should put RPC_URL_1 first for mainnet when MAINNET_RPC_URL is unset', () => {
    const saved = env.RPC_URL_1
    const savedMain = env.MAINNET_RPC_URL
    const savedEth = env.ETH_RPC_URL
    const savedFork = env.REACT_APP_LOCAL_ANVIL_FORK
    const savedAnvil1 = env.REACT_APP_LOCAL_ANVIL_RPC_1
    env.RPC_URL_1 = 'https://custom.mainnet.example.com'
    delete env.MAINNET_RPC_URL
    delete env.ETH_RPC_URL
    delete env.REACT_APP_LOCAL_ANVIL_FORK
    delete env.REACT_APP_LOCAL_ANVIL_RPC_1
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
      if (savedFork !== undefined) {env.REACT_APP_LOCAL_ANVIL_FORK = savedFork}
      else {delete env.REACT_APP_LOCAL_ANVIL_FORK}
      if (savedAnvil1 !== undefined) {env.REACT_APP_LOCAL_ANVIL_RPC_1 = savedAnvil1}
      else {delete env.REACT_APP_LOCAL_ANVIL_RPC_1}
    }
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

  it('should return Arbitrum Default before Fallback EXTRA', () => {
    const urls = getOrderedRpcUrls(42161)
    const defaultUrl = 'https://arb1.arbitrum.io/rpc'
    const fallbackUrl = 'https://arbitrum.public-rpc.com'
    expect(urls).toContain(defaultUrl)
    expect(urls).toContain(fallbackUrl)
    expect(urls.indexOf(defaultUrl)).toBeLessThan(urls.indexOf(fallbackUrl))
  })

  it('should return Avalanche Default before Fallback EXTRA', () => {
    const urls = getOrderedRpcUrls(43114)
    const defaultUrl = FALLBACK_RPC_URLS[ChainId._43114] as string
    const extra = FALLBACK_RPC_URLS_EXTRA[ChainId._43114]!
    expect(urls).toContain(defaultUrl)
    extra.forEach((u) => expect(urls).toContain(u))
    const defaultIdx = urls.indexOf(defaultUrl)
    extra.forEach((u) => expect(urls.indexOf(u)).toBeGreaterThan(defaultIdx))
  })

  it('should return Base Default before Fallback EXTRA', () => {
    const urls = getOrderedRpcUrls(8453)
    const defaultUrl = FALLBACK_RPC_URLS[ChainId._8453] as string
    expect(urls).toContain(defaultUrl)
    expect(urls).toContain('https://1rpc.io/base')
    expect(urls).toContain('https://base.meowrpc.com')
    const defaultIdx = urls.indexOf(defaultUrl)
    const extra1Idx = urls.indexOf('https://1rpc.io/base')
    const extra2Idx = urls.indexOf('https://base.meowrpc.com')
    expect(defaultIdx).toBeLessThan(extra1Idx)
    expect(extra1Idx).toBeLessThan(extra2Idx)
  })

  it('should return Sepolia Default before all Fallback EXTRA', () => {
    const urls = getOrderedRpcUrls(11155111)
    const defaultUrl = 'https://rpc.sepolia.org/'
    expect(urls).toContain(defaultUrl)
    const extra = FALLBACK_RPC_URLS_EXTRA[ChainId._11155111]!
    extra.forEach((u) => expect(urls).toContain(u))
    const defaultIdx = urls.indexOf(defaultUrl)
    extra.forEach((u) => expect(urls.indexOf(u)).toBeGreaterThan(defaultIdx))
    expect(urls.length).toBeGreaterThanOrEqual(1 + extra.length)
  })

  it('should deduplicate URLs when env equals Default', () => {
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

  it('should return non-empty array for chain with only Default (e.g. Polygon)', () => {
    const urls = getOrderedRpcUrls(137)
    expect(urls.length).toBeGreaterThanOrEqual(1)
    expect(urls).toContain(FALLBACK_RPC_URLS[ChainId._137])
  })

  it('should prepend RPC_LOCAL_NODE_URL before RPC_URL_1 when not exclusive', () => {
    const savedLocal = env.RPC_LOCAL_NODE_URL
    const saved1 = env.RPC_URL_1
    const savedMain = env.MAINNET_RPC_URL
    const savedEx = env.RPC_LOCAL_NODE_EXCLUSIVE
    const savedEth = env.ETH_RPC_URL
    env.RPC_LOCAL_NODE_URL = 'http://127.0.0.1:8545'
    env.RPC_URL_1 = 'https://custom.mainnet.example.com'
    delete env.MAINNET_RPC_URL
    delete env.RPC_LOCAL_NODE_EXCLUSIVE
    delete env.ETH_RPC_URL
    try {
      const urls = getOrderedRpcUrls(1)
      expect(urls[0]).toBe('http://127.0.0.1:8545')
      expect(urls[1]).toBe('https://custom.mainnet.example.com')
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

  it('should prepend local Anvil URL for Base when REACT_APP_LOCAL_ANVIL_FORK=true', () => {
    const saved = env.REACT_APP_LOCAL_ANVIL_FORK
    const savedOverride = env.REACT_APP_LOCAL_ANVIL_RPC_8453
    env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    delete env.REACT_APP_LOCAL_ANVIL_RPC_8453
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
})
