/**
 * Cloud-production Default → EXTRA closed-loop tests.
 *
 * Single matrix: every FALLBACK_RPC_URLS_EXTRA chain under withCloudProductionRpcEnv.
 * Run: yarn workspace backend test:rpc-cloud-default-extra
 * CLI: yarn workspace backend verify:rpc-cloud-default-extra
 */

import { describe, expect, it } from '@jest/globals'
import { loadRepoEnvDefaultsOnce } from '../config/loadRepoEnvDefaults.js'

loadRepoEnvDefaultsOnce()

import { getOrderedRpcUrls } from './rpcConfig.js'
import {
  assertFallbacksExtraMatchesProductionDefinitions,
  expectedExtraFromChainInfoFallback,
  listCloudDefaultExtraChains,
  resolveDefaultBeforeExtra,
  verifyAllCloudProductionDefaultBeforeExtra,
  verifyCloudProductionDefaultBeforeExtra,
  withCloudProductionRpcEnv,
} from './rpcCloudProductionOrder.js'
import { BACKEND_ONLY_FALLBACK_EXTRA_CHAIN_IDS } from './rpcConfig.js'

describe('rpcCloudProductionOrder Default→EXTRA closed-loop', () => {
  it('should match FALLBACK_RPC_URLS_EXTRA to production chainInfo Fallback remainders', () => {
    expect(() => assertFallbacksExtraMatchesProductionDefinitions()).not.toThrow()
    expect(expectedExtraFromChainInfoFallback(1)).toEqual([
      'https://eth-mainnet.public.blastapi.io',
    ])
    expect(expectedExtraFromChainInfoFallback(8453)).toEqual([
      'https://mainnet.base.org/',
      'https://1rpc.io/base',
      'https://base.meowrpc.com',
    ])
    expect(expectedExtraFromChainInfoFallback(43114)).toBeNull()
    expect(expectedExtraFromChainInfoFallback(7777777)).toBeNull()
    expect(BACKEND_ONLY_FALLBACK_EXTRA_CHAIN_IDS).toEqual([43114, 7777777])
  })

  it('should list every EXTRA chain with a matching Default URL', () => {
    const specs = listCloudDefaultExtraChains()
    expect(specs.length).toBeGreaterThanOrEqual(6)
    expect(specs.map((s) => s.chainId)).toEqual(
      expect.arrayContaining([1, 10, 8453, 42161, 43114, 7777777, 11155111]),
    )
    for (const spec of specs) {
      expect(spec.defaultUrl.length).toBeGreaterThan(0)
      expect(spec.extraUrls.length).toBeGreaterThan(0)
    }
  })

  it.each(listCloudDefaultExtraChains())(
    'should order Default before EXTRA for chainId=$chainId under cloud-production env',
    ({ chainId, defaultUrl, extraUrls }) => {
      withCloudProductionRpcEnv(() => {
        const urls = getOrderedRpcUrls(chainId)
        expect(urls[0]).not.toMatch(/127\.0\.0\.1|localhost/i)
        const resolved = resolveDefaultBeforeExtra(urls, chainId)
        expect(resolved.defaultUrl).toBe(defaultUrl)
        expect(resolved.defaultIndex).toBeLessThan(resolved.firstExtraIndex)
        for (const extra of extraUrls) {
          expect(urls).toContain(extra)
          expect(urls.indexOf(defaultUrl)).toBeLessThan(urls.indexOf(extra))
        }
      })
    },
  )

  it('should verifyCloudProductionDefaultBeforeExtra for Zora (7777777)', () => {
    const result = verifyCloudProductionDefaultBeforeExtra(7777777)
    expect(result.defaultUrl).toContain('zora')
    expect(result.firstExtraIndex).toBeGreaterThan(result.defaultIndex)
  })

  it('should verifyAllCloudProductionDefaultBeforeExtra in one closed-loop pass', () => {
    const results = verifyAllCloudProductionDefaultBeforeExtra()
    expect(results.length).toBe(listCloudDefaultExtraChains().length)
  })
})
