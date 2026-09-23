import { describe, expect, it } from '@jest/globals'
import path from 'node:path'
import { getRepoRootDir } from './runtimePaths.js'
import { loadMainnetBytecodeSeedsFromRepo } from './seedAnvilMainnetBytecode.js'

describe('seedAnvilMainnetBytecode', () => {
  it('should load mainnet bytecode seeds from apps/web fixtures (required + optional V4 artifacts)', () => {
    const repoRoot = getRepoRootDir()
    const seeds = loadMainnetBytecodeSeedsFromRepo(repoRoot)
    expect(seeds.length).toBeGreaterThanOrEqual(4)
    const addresses = seeds.map((s) => s.address.toLowerCase())
    expect(addresses).toContain('0xca11bde05977b3631167028862be2a173976ca11')
    expect(addresses).toContain('0x000000000022d473030f116ddee9f6b43ac78ba3')
    expect(addresses).toContain('0x66a9893cc07d91d95644aedd05d03f95e1dba8af')
    expect(addresses).toContain('0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad')
    expect(addresses).toContain('0x19c97dc2a25845c7f9d1d519c8c2d4809c58b43f')
    for (const seed of seeds) {
      expect(seed.deployedBytecode.startsWith('0x')).toBe(true)
      expect(seed.deployedBytecode.length).toBeGreaterThan(4)
    }
    const bytecodeDir = path.join(
      repoRoot,
      'apps',
      'web',
      'src',
      'test-fixtures',
      'anvil',
      'bytecode',
    )
    expect(path.isAbsolute(bytecodeDir)).toBe(true)
  })
})
