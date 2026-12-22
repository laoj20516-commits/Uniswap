import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import fs from 'node:fs'
import path from 'node:path'
import { resetConnectRpcFixtureCachesForTests } from '../connectrpcFixtureDataSource.js'
import { getRepoRootDir } from '../../utils/runtimePaths.js'
import {
  expectedPlaywrightExploreFixtureBasenames,
  resolvePlaywrightExploreFixturePath,
  verifyPlaywrightExploreFixturesReady,
} from './fixtureReadiness.js'

describe('playwrightExploreWarmup fixtureReadiness', () => {
  const envKeys = [
    'CONNECT_RPC_USE_GENERATED_FIXTURES',
    'CONNECT_RPC_USE_GENERATED_FIXTURES_EXPLORE',
  ] as const

  beforeEach(() => {
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES_EXPLORE = '1'
    resetConnectRpcFixtureCachesForTests()
  })

  afterEach(() => {
    for (const key of envKeys) {
      delete process.env[key]
    }
    delete process.env.CONNECT_RPC_FIXTURE_DIR
    resetConnectRpcFixtureCachesForTests()
  })

  it('should list expected Playwright Explore fixture basenames', () => {
    expect(expectedPlaywrightExploreFixtureBasenames()).toEqual([
      'ExploreStats.chain1.json',
      'ExploreStats.chain10.json',
      'ExploreStats.chain42161.json',
      'ExploreStats.ALL_NETWORKS.json',
    ])
  })

  it('should pass when all Playwright ExploreStats fixtures exist on disk', () => {
    const repoRoot = getRepoRootDir()
    for (const basename of expectedPlaywrightExploreFixtureBasenames()) {
      const filePath = resolvePlaywrightExploreFixturePath(repoRoot, basename)
      expect(fs.existsSync(filePath)).toBe(true)
    }
    const result = verifyPlaywrightExploreFixturesReady()
    expect(result.ok).toBe(true)
    expect(result.missingChainIds).toEqual([])
  })

  it('should fail when fixture index omits a required chain file', () => {
    const repoRoot = getRepoRootDir()
    const fixtureDir = path.join(repoRoot, 'apps', 'web', 'public', 'connect-rest-fixtures')
    process.env.CONNECT_RPC_FIXTURE_DIR = fixtureDir
    const indexPath = path.join(fixtureDir, '_fixture-index.json')
    const original = fs.readFileSync(indexPath, 'utf8')
    try {
      const parsed = JSON.parse(original) as { version: number; files: string[] }
      parsed.files = parsed.files.filter((f) => f !== 'ExploreStats.chain10.json')
      fs.writeFileSync(indexPath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8')
      const result = verifyPlaywrightExploreFixturesReady()
      expect(result.ok).toBe(false)
      expect(result.missingChainIds).toContain('10')
    } finally {
      fs.writeFileSync(indexPath, original, 'utf8')
    }
  })
})
