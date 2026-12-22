/**
 * Ordered yarn steps to refresh backend/src/web JSON so local GraphQL / quote paths
 * have as much data as possible. Requires reachable subgraph (pools) and usually RPC (token info / prices).
 */

import { spawn } from 'child_process'
import { getBackendRootDir } from '../utils/runtimePaths.js'

export interface MaximizePipelineStep {
  id: string
  /** package.json "scripts" key under backend */
  yarnScript: string
  description: string
  /** failure is logged and pipeline continues */
  optional?: boolean
  /** skipped when CLI passes --quick */
  skipInQuick?: boolean
}

/**
 * Default order: token list → pools from subgraph → align tokens → merge unified → RPC token fields → prices → fee → ticks → volume fields.
 * sync:subgraph-to-unified is heavier/alternate; run manually if you need full subgraph-driven unified (see script header).
 */
export const MAX_LOCAL_DATA_PIPELINE: MaximizePipelineStep[] = [
  { id: 'tokenlist', yarnScript: 'build:tokenlist', description: 'Regenerate chainified token list (tokenlist.json)' },
  {
    id: 'pools',
    yarnScript: 'generate:local-pools-data',
    description: 'Fetch V2/V3/V4 pools from subgraph into localPools + merge into unified (config)',
  },
  { id: 'missing-tokens', yarnScript: 'add:missing-tokens', description: 'Add tokens referenced by pools into local token sources' },
  /**
   * Explore：RPC token 元数据 → tokenInfoFromRpc.json → enrich 写回 localTokens.project / market.token（与 prepare:explore-stats-local-data 一致）。
   */
  {
    id: 'token-info-rpc-explore',
    yarnScript: 'generate:token-info-from-rpc',
    description: 'RPC scan → tokenInfoFromRpc.json for enrich:local-tokens-from-rpc (project prefetch)',
    skipInQuick: true,
    optional: true,
  },
  {
    id: 'enrich-tokens-from-rpc-explore',
    yarnScript: 'enrich:local-tokens-from-rpc',
    description: 'Merge tokenInfoFromRpc into localTokens.json (project / placeholders)',
    skipInQuick: true,
    optional: true,
  },
  /**
   * Explore/getTokenPriceHistory 本地快路径：historicalPrice.json（consolidate 再写入 unified.historical.price）。
   * 须在首次 consolidate 之前运行，这样合并进 unified 的 historical 块才含价历；可选失败时仍继续（optional）。
   */
  {
    id: 'historical-price-explore',
    yarnScript: 'generate:historical-price-data',
    description:
      'Fill historicalPrice.json from subgraph for Explore charts (local path; avoids runtime subgraph per token)',
    skipInQuick: true,
    optional: true,
  },
  {
    id: 'enrich-local-tokens-market-explore',
    yarnScript: 'enrich:local-tokens-market',
    description:
      'Explore market: subgraph/CoinGecko → localTokens market price/volume/TVL (after historicalPrice; see enrichLocalTokensMarketFromSources)',
    skipInQuick: true,
    optional: true,
  },
  {
    id: 'consolidate',
    yarnScript: 'consolidate:unified-data-source',
    description: 'Merge web/*.json into unifiedDataSource.json (includes historical.price from historicalPrice.json)',
  },
  {
    id: 'token-info',
    yarnScript: 'fill:token-info-missing-from-list',
    description: 'Fill missing decimals/symbol/etc. via RPC for list tokens',
    skipInQuick: true,
  },
  { id: 'prices', yarnScript: 'add:missing-token-prices', description: 'Backfill missing token prices where script supports it' },
  {
    id: 'fee',
    yarnScript: 'generate:local-fee-data',
    description: 'Regenerate local fee JSON where applicable',
    skipInQuick: true,
    optional: true,
  },
  {
    id: 'protection-info-seed',
    yarnScript: 'seed:local-protection-info',
    description: 'Official-shaped protectionInfo → localFeeData (reference fixture + safetyLevel synthesis, no Blockaid API)',
    skipInQuick: true,
    optional: true,
  },
  {
    id: 'blockaid-fee-protection',
    yarnScript: 'enrich:local-fee-data-blockaid',
    description: 'Optional Blockaid token scan (requires BLOCKAID_API_KEY); seed:local-protection-info covers offline parity',
    skipInQuick: true,
    optional: true,
  },
  {
    id: 'normalize-ticks',
    yarnScript: 'normalize:pool-ticks',
    description: 'Normalize V3/V4 ticks in local JSON',
    skipInQuick: true,
    optional: true,
  },
  {
    id: 'volume30d',
    yarnScript: 'add:volume30d-to-local-pools',
    description: 'Attach 30d volume to local pools when subgraph data exists',
    skipInQuick: true,
    optional: true,
  },
]

export function runYarnScript(
  yarnScript: string,
  options?: { cwd?: string; stdio?: 'inherit' | 'pipe' }
): Promise<number> {
  const cwd = options?.cwd ?? getBackendRootDir()
  const stdio = options?.stdio ?? 'inherit'
  return new Promise((resolve, reject) => {
    const child = spawn('yarn', [yarnScript], {
      cwd,
      stdio,
      shell: true,
      env: process.env,
    })
    child.on('error', reject)
    child.on('close', (code) => resolve(code ?? 1))
  })
}
