/**
 * Cold ExploreStats compute in an isolated worker: getExploreStats → memory/Redis cache + connect-rest-fixtures.
 * Shared by Playwright warmup worker and `generate:playwright-explore-fixtures` CLI.
 */
import fs from 'node:fs'
import path from 'node:path'
import { bootstrapLocalDataSourceApi } from '../../graphql/services/localDataService.js'
import {
  loadExploreStatsConfig,
  mergeExploreStatsConfigForChainId,
  type ExploreStatsConfig,
} from '../config/exploreStatsConfig.js'
import { getExploreStats } from '../exploreStatsService.js'
import { getRepoRootDir } from '../../utils/runtimePaths.js'
import { getLogger } from '../../utils/logger.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
import { resetConnectRpcFixtureCachesForTests } from '../connectrpcFixtureDataSource.js'
import { PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS } from './constants.js'
import {
  clearPlaywrightExploreWarmupProgress,
  writePlaywrightExploreWarmupProgress,
} from './workerProgressFile.js'

const EXPLORE_STATS_PATH = '/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats'

/** Playwright / E2E: lighter per-chain payload (matches start-backend-e2e EXPLORE_STATS_PER_CHAIN_SKIP_HEAVY). */
export const PLAYWRIGHT_EXPLORE_STATS_CONFIG_OVERRIDE: Partial<ExploreStatsConfig> = {
  includePoolStats: false,
  includePriceHistory: false,
  includeBoostedApr: false,
}

export function chainIdToExploreStatsFixtureBasename(chainId: string): string {
  if (chainId === 'ALL_NETWORKS') {
    return 'ExploreStats.ALL_NETWORKS.json'
  }
  return `ExploreStats.chain${chainId}.json`
}

/** Canonical fixture mirrors (same as copy-connect-rest-fixtures-to-web + backend static). */
export function resolvePlaywrightExploreFixtureOutputDirs(): string[] {
  const repoRoot = getRepoRootDir()
  return [
    path.join(repoRoot, 'packages', 'uniswap', 'src', 'data', 'rest', 'fixtures', 'generated'),
    path.join(repoRoot, 'apps', 'web', 'public', 'connect-rest-fixtures'),
    path.join(repoRoot, 'backend', 'public', 'web', 'connect-rest-fixtures'),
  ]
}

export function buildExploreStatsFixturePayload(chainId: string, data: unknown): Record<string, unknown> {
  return {
    _meta: {
      generatedAt: new Date().toISOString(),
      fixtureId: chainId === 'ALL_NETWORKS' ? 'exploreStats.ALL_NETWORKS' : `exploreStats.chain${chainId}`,
      source: 'playwright-explore-warmup-worker-getExploreStats',
      path: EXPLORE_STATS_PATH,
      message: { chainId },
    },
    data,
  }
}

export function writeExploreStatsFixtureToDirs(
  chainId: string,
  data: unknown,
  outputDirs: string[],
): string {
  const outFile = chainIdToExploreStatsFixtureBasename(chainId)
  const payload = buildExploreStatsFixturePayload(chainId, data)
  const primaryDir = outputDirs[0]
  const outPath = path.join(primaryDir, outFile)
  fs.mkdirSync(primaryDir, { recursive: true })
  fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  for (const mirrorDir of outputDirs.slice(1)) {
    fs.mkdirSync(mirrorDir, { recursive: true })
    fs.copyFileSync(outPath, path.join(mirrorDir, outFile))
  }
  getLogger().info('playwrightExploreWarmup: wrote ExploreStats fixture', {
    chainId,
    outPath,
    mirrors: outputDirs.slice(1),
  })
  return outFile
}

export function mergePlaywrightExploreFixtureIndex(outputDirs: string[], basenames: string[]): void {
  for (const outputDir of outputDirs) {
    const indexPath = path.join(outputDir, '_fixture-index.json')
    let files: string[] = []
    if (fs.existsSync(indexPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as { files?: string[] }
        files = Array.isArray(parsed.files) ? parsed.files : []
      } catch {
        files = []
      }
    }
    const merged = [...new Set([...files, ...basenames])].sort()
    fs.mkdirSync(outputDir, { recursive: true })
    fs.writeFileSync(indexPath, `${JSON.stringify({ version: 1, files: merged }, null, 2)}\n`, 'utf8')
  }
}

function disableConnectFixtureReadsForCompute(): void {
  process.env.CONNECT_RPC_USE_GENERATED_FIXTURES_EXPLORE = '0'
  process.env.CONNECT_RPC_USE_GENERATED_FIXTURES = '0'
  resetConnectRpcFixtureCachesForTests()
}

export interface ColdComputePlaywrightExploreWarmupResult {
  ok: boolean
  chains: string[]
  writtenFixtures: string[]
  durationMs: number
  error?: string
}

/**
 * Real cold-start path: skip cache read, compute ExploreStats, populate cache, persist fixtures.
 * Runs in the warmup worker subprocess only.
 */
export async function coldComputePlaywrightExploreWarmup(options?: {
  forceRegenerateFixtures?: boolean
  reportProgress?: boolean
}): Promise<ColdComputePlaywrightExploreWarmupResult> {
  const startMs = getCurrentTimestamp()
  const outputDirs = resolvePlaywrightExploreFixtureOutputDirs()
  const writtenFixtures: string[] = []
  const completedChainIds: string[] = []
  const startedAt = new Date().toISOString()

  disableConnectFixtureReadsForCompute()
  bootstrapLocalDataSourceApi()

  if (options?.reportProgress !== false) {
    clearPlaywrightExploreWarmupProgress()
  }

  try {
    for (const chainId of PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS) {
      if (options?.reportProgress !== false) {
        writePlaywrightExploreWarmupProgress({
          currentChainId: chainId,
          completedChainIds: [...completedChainIds],
          startedAt,
        })
      }

      const outFile = chainIdToExploreStatsFixtureBasename(chainId)
      const existsEverywhere =
        !options?.forceRegenerateFixtures &&
        outputDirs.every((dir) => fs.existsSync(path.join(dir, outFile)))

      if (existsEverywhere) {
        getLogger().info('playwrightExploreWarmup: skip compute (fixture exists)', { chainId, outFile })
        writtenFixtures.push(outFile)
        completedChainIds.push(chainId)
        continue
      }

      const baseConfig = loadExploreStatsConfig()
      const config = mergeExploreStatsConfigForChainId(
        chainId,
        baseConfig,
        PLAYWRIGHT_EXPLORE_STATS_CONFIG_OVERRIDE,
      )

      getLogger().info('playwrightExploreWarmup: cold compute getExploreStats', { chainId })
      const chainStartMs = getCurrentTimestamp()
      const stats = await getExploreStats(chainId, config, { skipCacheRead: true })
      if (!stats) {
        throw new Error(`getExploreStats returned null for chainId=${chainId}`)
      }

      const written = writeExploreStatsFixtureToDirs(chainId, stats, outputDirs)
      writtenFixtures.push(written)
      completedChainIds.push(chainId)

      getLogger().info('playwrightExploreWarmup: chain compute completed', {
        chainId,
        durationMs: getCurrentTimestamp() - chainStartMs,
      })
    }

    mergePlaywrightExploreFixtureIndex(outputDirs, [...new Set(writtenFixtures)])
    resetConnectRpcFixtureCachesForTests()

    if (options?.reportProgress !== false) {
      writePlaywrightExploreWarmupProgress({
        currentChainId: null,
        completedChainIds: [...completedChainIds],
        startedAt,
      })
    }

    return {
      ok: true,
      chains: [...PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS],
      writtenFixtures: [...new Set(writtenFixtures)],
      durationMs: getCurrentTimestamp() - startMs,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    getLogger().error('playwrightExploreWarmup: cold compute failed', { error: message })
    return {
      ok: false,
      chains: completedChainIds,
      writtenFixtures,
      durationMs: getCurrentTimestamp() - startMs,
      error: message,
    }
  }
}
