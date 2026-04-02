/**
 * rpcConfig 单元测试：getOrderedRpcUrls 顺序与去重
 *
 * 全系统统一从 repo 根目录 .env.defaults 获取环境变量，测试前加载，不断言「无 env」。
 * 顺序：env 覆盖 → QuickNode → Default(FALLBACK_RPC_URLS) → Fallback(FALLBACK_RPC_URLS_EXTRA)。
 *
 * 运行：yarn test --testPathPattern="rpcConfig.test"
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

import path from 'path'
import dotenv from 'dotenv'
import { getRepoRootDir } from './runtimePaths.js'

// 与 index.ts / config/env.ts 一致：统一从 .env.defaults 加载
const repoRoot = getRepoRootDir()
const defaultsPath = path.join(repoRoot, '.env.defaults')
dotenv.config({ path: defaultsPath, override: false })

import { ChainId } from '../types/tradingApi.js'
import {
  FALLBACK_RPC_URLS,
  FALLBACK_RPC_URLS_EXTRA,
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
    env.RPC_URL_1 = 'https://custom.mainnet.example.com'
    delete env.MAINNET_RPC_URL
    try {
      const urls = getOrderedRpcUrls(1)
      expect(urls[0]).toBe('https://custom.mainnet.example.com')
      expect(urls).toContain(FALLBACK_RPC_URLS[ChainId._1])
    } finally {
      if (saved !== undefined) env.RPC_URL_1 = saved
      else delete env.RPC_URL_1
      if (savedMain !== undefined) env.MAINNET_RPC_URL = savedMain
      else delete env.MAINNET_RPC_URL
    }
  })

  it('should put RPC_URL (generic) first when set', () => {
    const saved = env.RPC_URL
    env.RPC_URL = 'https://generic.example.com'
    try {
      const urls = getOrderedRpcUrls(137)
      expect(urls[0]).toBe('https://generic.example.com')
    } finally {
      if (saved !== undefined) env.RPC_URL = saved
      else delete env.RPC_URL
    }
  })

  it('should prefer MAINNET_RPC_URL over RPC_URL_1 for chain 1 when both differ', () => {
    const saved = env.MAINNET_RPC_URL
    const saved1 = env.RPC_URL_1
    const savedRpc = env.RPC_URL
    const savedLocal = env.RPC_LOCAL_NODE_URL
    const savedEx = env.RPC_LOCAL_NODE_EXCLUSIVE
    env.RPC_URL_1 = 'https://from-defaults.infura.example.com'
    env.MAINNET_RPC_URL = 'https://anvil-fork.example:8545'
    delete env.RPC_URL
    delete env.RPC_LOCAL_NODE_URL
    delete env.RPC_LOCAL_NODE_EXCLUSIVE
    try {
      const mainnetUrls = getOrderedRpcUrls(1)
      expect(mainnetUrls[0]).toBe('https://anvil-fork.example:8545')
      const polygonUrls = getOrderedRpcUrls(137)
      expect(polygonUrls).toContain(FALLBACK_RPC_URLS[ChainId._137] as string)
    } finally {
      if (saved !== undefined) env.MAINNET_RPC_URL = saved
      else delete env.MAINNET_RPC_URL
      if (saved1 !== undefined) env.RPC_URL_1 = saved1
      else delete env.RPC_URL_1
      if (savedRpc !== undefined) env.RPC_URL = savedRpc
      else delete env.RPC_URL
      if (savedLocal !== undefined) env.RPC_LOCAL_NODE_URL = savedLocal
      else delete env.RPC_LOCAL_NODE_URL
      if (savedEx !== undefined) env.RPC_LOCAL_NODE_EXCLUSIVE = savedEx
      else delete env.RPC_LOCAL_NODE_EXCLUSIVE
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
      if (saved !== undefined) env.RPC_URL_137 = saved
      else delete env.RPC_URL_137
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
    env.RPC_LOCAL_NODE_URL = 'http://127.0.0.1:8545'
    env.RPC_URL_1 = 'https://custom.mainnet.example.com'
    delete env.MAINNET_RPC_URL
    delete env.RPC_LOCAL_NODE_EXCLUSIVE
    try {
      const urls = getOrderedRpcUrls(1)
      expect(urls[0]).toBe('http://127.0.0.1:8545')
      expect(urls[1]).toBe('https://custom.mainnet.example.com')
    } finally {
      if (savedLocal !== undefined) env.RPC_LOCAL_NODE_URL = savedLocal
      else delete env.RPC_LOCAL_NODE_URL
      if (saved1 !== undefined) env.RPC_URL_1 = saved1
      else delete env.RPC_URL_1
      if (savedMain !== undefined) env.MAINNET_RPC_URL = savedMain
      else delete env.MAINNET_RPC_URL
      if (savedEx !== undefined) env.RPC_LOCAL_NODE_EXCLUSIVE = savedEx
      else delete env.RPC_LOCAL_NODE_EXCLUSIVE
    }
  })

  it('should return only local/env URLs when RPC_LOCAL_NODE_EXCLUSIVE is true', () => {
    const savedLocal = env.RPC_LOCAL_NODE_URL
    const savedEx = env.RPC_LOCAL_NODE_EXCLUSIVE
    const saved1 = env.RPC_URL_1
    const savedRpc = env.RPC_URL
    const savedMain = env.MAINNET_RPC_URL
    env.RPC_LOCAL_NODE_EXCLUSIVE = 'true'
    env.RPC_LOCAL_NODE_URL = 'http://127.0.0.1:8545'
    delete env.RPC_URL_1
    delete env.RPC_URL
    delete env.MAINNET_RPC_URL
    try {
      const urls = getOrderedRpcUrls(1)
      expect(urls).toEqual(['http://127.0.0.1:8545'])
    } finally {
      if (savedLocal !== undefined) env.RPC_LOCAL_NODE_URL = savedLocal
      else delete env.RPC_LOCAL_NODE_URL
      if (savedEx !== undefined) env.RPC_LOCAL_NODE_EXCLUSIVE = savedEx
      else delete env.RPC_LOCAL_NODE_EXCLUSIVE
      if (saved1 !== undefined) env.RPC_URL_1 = saved1
      else delete env.RPC_URL_1
      if (savedRpc !== undefined) env.RPC_URL = savedRpc
      else delete env.RPC_URL
      if (savedMain !== undefined) env.MAINNET_RPC_URL = savedMain
      else delete env.MAINNET_RPC_URL
    }
  })
})
