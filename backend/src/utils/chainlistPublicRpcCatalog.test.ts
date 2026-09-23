/**
 * chainlistPublicRpcCatalog unit tests
 * Run: yarn workspace backend test:jest --testPathPattern=chainlistPublicRpcCatalog.test
 */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
  toBeGreaterThan: (n: number) => void
  toEqual: (expected: unknown) => void
  not: { toContain: (expected: unknown) => void }
}

import { ChainId } from '../types/tradingApi.js'
import {
  getChainlistPublicRpcUrlsForChain,
  isSuitableChainlistPublicRpcUrl,
  resolveChainlistRpcsJsonPath,
} from './chainlistPublicRpcCatalog.js'
import { getRepoRootDir } from './runtimePaths.js'
import { getOrderedRpcUrls } from './rpcConfig.js'

describe('chainlistPublicRpcCatalog', () => {
  it('should filter unsuitable public RPC URLs', () => {
    expect(isSuitableChainlistPublicRpcUrl('https://1rpc.io/eth')).toBe(true)
    expect(isSuitableChainlistPublicRpcUrl('wss://1rpc.io/eth')).toBe(false)
    expect(isSuitableChainlistPublicRpcUrl('https://rpc.flashbots.net')).toBe(false)
  })

  it('should load mainnet URLs from local chainlist snapshot', () => {
    const path = resolveChainlistRpcsJsonPath(getRepoRootDir())
    expect(path.length).toBeGreaterThan(0)
    const urls = getChainlistPublicRpcUrlsForChain(1, { maxUrls: 8 })
    expect(urls.length).toBeGreaterThan(0)
    expect(urls.every((u) => u.startsWith('https://'))).toBe(true)
  })

  it('should append chainlist URLs after curated fallbacks in getOrderedRpcUrls', () => {
    const urls = getOrderedRpcUrls(ChainId._1)
    const blastIdx = urls.indexOf('https://eth-mainnet.public.blastapi.io')
    expect(blastIdx).toBeGreaterThan(-1)
    const chainlistOnly = getChainlistPublicRpcUrlsForChain(1, {
      exclude: [
        'https://ethereum.publicnode.com',
        'https://eth-mainnet.public.blastapi.io',
        'https://gateway.tenderly.co/public/mainnet',
        'https://rpc.ankr.com/eth',
      ],
    })
    if (chainlistOnly[0]) {
      expect(urls.indexOf(chainlistOnly[0])).toBeGreaterThan(blastIdx)
    }
  })
})
