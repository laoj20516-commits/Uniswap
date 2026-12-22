import path from 'node:path'
import {
  readChainScopedFixture,
  readChainScopedFixtureWireGzip,
  readChainScopedFixtureWireJson,
  getConnectRpcFixtureRuntimeInfo,
} from '../connectrpcFixtureDataSource.js'
import {
  PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS,
  type PlaywrightExploreWarmupChainId,
} from './constants.js'

export interface PlaywrightExploreFixtureReadinessResult {
  ok: boolean
  missingChainIds: string[]
  fixtureDir: string | null
}

function isPlaywrightExploreFixturesEnabled(): boolean {
  return (
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES_EXPLORE === '1' ||
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES_EXPLORE === 'true' ||
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES === '1' ||
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES === 'true'
  )
}

/**
 * Playwright Explore E2E: Connect `/v2` ExploreStats is served from connect-rest-fixtures when enabled.
 * Warmup verifies committed fixtures exist (no in-process getExploreStats compute).
 */
export function verifyPlaywrightExploreFixturesReady(): PlaywrightExploreFixtureReadinessResult {
  if (!isPlaywrightExploreFixturesEnabled()) {
    return {
      ok: false,
      missingChainIds: [...PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS],
      fixtureDir: getConnectRpcFixtureRuntimeInfo().fixtureDir,
    }
  }

  const missingChainIds: string[] = []
  for (const chainId of PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS) {
    const fixture = readChainScopedFixture<unknown>('ExploreStats', chainId as PlaywrightExploreWarmupChainId)
    if (!fixture) {
      missingChainIds.push(chainId)
      continue
    }
    // Pre-build wire JSON + gzip so the first ExploreStats HTTP hit is not parse/stringify/gzip bound.
    void readChainScopedFixtureWireJson('ExploreStats', chainId)
    void readChainScopedFixtureWireGzip('ExploreStats', chainId)
  }

  const { fixtureDir } = getConnectRpcFixtureRuntimeInfo()
  return {
    ok: missingChainIds.length === 0,
    missingChainIds,
    fixtureDir,
  }
}

export function formatPlaywrightExploreFixtureReadinessError(
  result: PlaywrightExploreFixtureReadinessResult,
): string {
  const dirHint = result.fixtureDir
    ? `fixtureDir=${result.fixtureDir}`
    : 'fixtureDir=(not found — set CONNECT_RPC_FIXTURE_DIR or copy apps/web/public/connect-rest-fixtures)'
  return `Missing ExploreStats fixtures for chain(s): ${result.missingChainIds.join(', ')}. ${dirHint}. Generate: yarn workspace uniswap generate:connect-rest-fixtures -- --explore-only && yarn workspace uniswap copy:connect-rest-fixtures-to-web`
}

/** Expected on-disk basenames for Playwright Explore warmup (connect-rest-fixtures layout). */
export function expectedPlaywrightExploreFixtureBasenames(): string[] {
  return PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS.map((chainId) => {
    if (chainId === 'ALL_NETWORKS') {
      return 'ExploreStats.ALL_NETWORKS.json'
    }
    return `ExploreStats.chain${chainId}.json`
  })
}

export function resolvePlaywrightExploreFixturePath(repoRoot: string, basename: string): string {
  return path.join(repoRoot, 'apps', 'web', 'public', 'connect-rest-fixtures', basename)
}
