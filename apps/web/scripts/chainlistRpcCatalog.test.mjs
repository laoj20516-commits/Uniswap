/**
 * chainlistRpcCatalog unit tests.
 * Run: node --test scripts/chainlistRpcCatalog.test.mjs
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  getChainlistArchiveMainnetForkUrls,
  getChainlistPublicRpcUrls,
  isLikelyArchiveMainnetForkUrl,
  isSuitableChainlistForkUrl,
  resolveChainlistRpcsJsonPath,
} from './chainlistRpcCatalog.mjs'
import { getRepoRootDir } from './utils/repoPaths.mjs'

describe('chainlistRpcCatalog', () => {
  it('should reject wss and builder/mev fork URLs', () => {
    assert.equal(isSuitableChainlistForkUrl('wss://ethereum-rpc.publicnode.com'), false)
    assert.equal(isSuitableChainlistForkUrl('https://rpc.flashbots.net'), false)
    assert.equal(isSuitableChainlistForkUrl('https://rpc.mevblocker.io/fast'), false)
    assert.equal(isSuitableChainlistForkUrl('https://1rpc.io/eth'), true)
  })

  it('should resolve local chainlist rpcs.json path under repo root', () => {
    const repoRoot = getRepoRootDir()
    const filePath = resolveChainlistRpcsJsonPath(repoRoot)
    assert.match(filePath.replace(/\\/g, '/'), /chainlist\.org\/rpcs\.json$/)
  })

  it('should return mainnet HTTPS URLs from local chainlist snapshot', () => {
    const urls = getChainlistPublicRpcUrls({ chainId: 1, repoRoot: getRepoRootDir(), maxUrls: 20 })
    assert.ok(urls.length > 0)
    assert.ok(urls.every((u) => u.startsWith('https://')))
    assert.ok(urls.some((u) => u.includes('llamarpc.com') || u.includes('publicnode.com')))
  })

  it('should dedupe against exclude list', () => {
    const urls = getChainlistPublicRpcUrls({
      chainId: 1,
      repoRoot: getRepoRootDir(),
      maxUrls: 20,
      exclude: ['https://1rpc.io/eth'],
    })
    assert.equal(urls.includes('https://1rpc.io/eth'), false)
  })

  it('should return base chain URLs for chainId 8453', () => {
    const urls = getChainlistPublicRpcUrls({ chainId: 8453, repoRoot: getRepoRootDir(), maxUrls: 10 })
    assert.ok(urls.length > 0)
    assert.ok(urls.every((u) => u.startsWith('https://')))
  })

  it('should filter archive mainnet fork URLs from chainlist snapshot', () => {
    assert.equal(isLikelyArchiveMainnetForkUrl('https://cloudflare-eth.com'), true)
    assert.equal(isLikelyArchiveMainnetForkUrl('https://rpc.payload.de'), false)
    const urls = getChainlistArchiveMainnetForkUrls({ repoRoot: getRepoRootDir(), maxUrls: 20 })
    assert.ok(urls.length > 0)
    assert.ok(urls.every(isLikelyArchiveMainnetForkUrl))
    assert.equal(urls.includes('https://rpc.payload.de'), false)
  })
})
