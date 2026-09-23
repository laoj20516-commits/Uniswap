/**
 * Summarizes what is present in unifiedDataSource / localPools / local tokens,
 * and maps common runtime log lines to actionable refresh commands.
 * Does not write JSON by itself — use `yarn generate:local-pools-data` etc.
 */

import { runYarnScript } from './localDataMaximizePipeline.js'
import { getBackendRootDir } from '../utils/runtimePaths.js'
import {
  getLocalPools,
  getLocalTokens,
  getLocalPoolsForTokenPair,
  getUnifiedDataSource,
} from '../graphql/services/localDataService.js'
import { getQuoteGraphPairCoverage, type QuoteGraphPairCoverage } from './quoteService.multihop.js'
import type { LocalPoolDataSource, LocalTokenDataSource } from '../types/dataSource.types.js'

export type LocalPoolsSourceKind = 'unified' | 'localPools_only' | 'empty'

export interface LocalDataCoverageSummary {
  generatedAt: string
  poolsSource: LocalPoolsSourceKind
  totalPools: number
  totalTokens: number
  poolsByChain: Record<number, { V2: number; V3: number; V4: number }>
  tokensByChain: Record<number, number>
}

function countPoolsByChainAndProtocol(pools: LocalPoolDataSource[]): LocalDataCoverageSummary['poolsByChain'] {
  const out: LocalDataCoverageSummary['poolsByChain'] = {}
  for (const p of pools) {
    const cid =
      typeof p.chainId === 'number' && !Number.isNaN(p.chainId)
        ? p.chainId
        : Number.parseInt(String(p.chainId ?? ''), 10)
    if (!cid || Number.isNaN(cid)) {continue}
    if (!out[cid]) {out[cid] = { V2: 0, V3: 0, V4: 0 }}
    const pv = p.protocolVersion
    if (pv === 'V2' || pv === 'V3' || pv === 'V4') {
      out[cid][pv] += 1
    }
  }
  return out
}

function countTokensByChain(tokens: LocalTokenDataSource[]): Record<number, number> {
  const out: Record<number, number> = {}
  for (const t of tokens) {
    const cid =
      typeof t.chainId === 'number' && !Number.isNaN(t.chainId)
        ? t.chainId
        : Number.parseInt(String(t.chainId ?? ''), 10)
    if (!cid || Number.isNaN(cid)) {continue}
    out[cid] = (out[cid] ?? 0) + 1
  }
  return out
}

/**
 * Snapshot of local pool/token JSON coverage (same merge rules as quote / GraphQL).
 */
export function getLocalDataCoverageSummary(): LocalDataCoverageSummary {
  const unified = getUnifiedDataSource()
  const hasUnifiedPools = Boolean(unified?.pools && unified.pools.length > 0)
  const pools = getLocalPools()
  let poolsSource: LocalPoolsSourceKind = 'empty'
  if (hasUnifiedPools) {poolsSource = 'unified'}
  else if (pools.length > 0) {poolsSource = 'localPools_only'}

  const tokens = getLocalTokens()
  return {
    generatedAt: new Date().toISOString(),
    poolsSource,
    totalPools: pools.length,
    totalTokens: tokens.length,
    poolsByChain: countPoolsByChainAndProtocol(pools),
    tokensByChain: countTokensByChain(tokens),
  }
}

export interface PairCoverageResult {
  chainId: number
  token0: string
  token1: string
  directPoolCount: number
  protocols: { V2: number; V3: number; V4: number }
}

/**
 * How many local pools match a pair (native/wrapped variants handled inside getLocalPoolsForTokenPair).
 */
export function getPairCoverage(chainId: number, token0Address: string, token1Address: string): PairCoverageResult {
  const pools = getLocalPoolsForTokenPair(chainId, token0Address, token1Address)
  const protocols = { V2: 0, V3: 0, V4: 0 }
  for (const p of pools) {
    if (p.protocolVersion === 'V2' || p.protocolVersion === 'V3' || p.protocolVersion === 'V4') {
      protocols[p.protocolVersion] += 1
    }
  }
  return {
    chainId,
    token0: token0Address,
    token1: token1Address,
    directPoolCount: pools.length,
    protocols,
  }
}

export interface QuoteGraphPairCoverageReport extends QuoteGraphPairCoverage {
  directPoolCount: number
}

/** Multihop graph + direct pool snapshot for a swap pair (quote / LocalGraphRouteProvider). */
export function getQuoteGraphPairCoverageReport(
  chainId: number,
  tokenIn: string,
  tokenOut: string
): QuoteGraphPairCoverageReport {
  const graph = getQuoteGraphPairCoverage(chainId, tokenIn, tokenOut)
  const directPools = getLocalPoolsForTokenPair(chainId, tokenIn, tokenOut)
  return {
    ...graph,
    directPoolCount: directPools.length,
  }
}

/** Commands referenced in docs / CLI (run from backend package root). */
export const LOCAL_DATA_REFRESH_COMMANDS = {
  poolsFromSubgraph: 'yarn generate:local-pools-data',
  syncUnified: 'yarn sync:subgraph-to-unified',
  addMissingTokens: 'yarn add:missing-tokens',
  /** Pools + missing tokens + transactions + consolidate (official sync loop) */
  syncLocalDataPipeline: 'yarn sync:local-data-pipeline',
  /** Full ordered refresh: tokenlist → pools → tokens → consolidate → RPC/prices → fee/ticks/volume (optional) */
  maximizeLocalData: 'yarn maximize:local-data',
} as const

/**
 * Explains log lines that are *not* fixed by adding JSON (rewards subgraph, gas simulation).
 */
export function explainCommonLocalOnlyLogs(): string {
  return [
    '常见日志含义（不表示 unified JSON「缺一行」就能修好）：',
    '',
    '• Rewards: No pool found in V4 subgraph — 奖励查询走 V4 子图；本地 unified 池列表不等于子图索引。',
    '• USE_LOCAL_ONLY=true, skipping external Pools API — 预期行为；不会拉外网 Pools API。',
    '• quoteService: No direct pools in local data for token pair; continuing with multi-hop — 该交易对没有「直连」本地池；属 info 级，多跳仍可能成交。',
    '• swapRouterEncodeService buildV2Trade failed — 多为 V2 SDK 构造失败（储备/顺序/金额），不一定是缺池子 JSON。',
    '• estimateGas … INSUFFICIENT_FUNDS / underflow — 服务端用占位 from 地址模拟 gas，链上无余额时失败属正常。',
    '',
    '若确实缺池子数据，在 backend 目录执行：',
    `  ${LOCAL_DATA_REFRESH_COMMANDS.syncLocalDataPipeline}`,
    '（子图拉池 → 补池内代币 → 交易 → consolidate unifiedDataSource）',
    '',
    '尽量补全本地 JSON（子图 + 合并 + 代币/价格等）：',
    `  ${LOCAL_DATA_REFRESH_COMMANDS.maximizeLocalData}`,
    '  可加 --quick 跳过较慢步骤；--dry-run 仅列出步骤。',
  ].join('\n')
}

export interface RunRefreshPoolsOptions {
  /** default: backend root (directory with package.json) */
  cwd?: string
}

/**
 * Runs `yarn generate:local-pools-data` in the backend package (subprocess).
 * Returns exit code; stdout/stderr are forwarded when stdio is 'inherit'.
 */
export function runGenerateLocalPoolsData(
  options: RunRefreshPoolsOptions & { stdio?: 'inherit' | 'pipe' }
): Promise<number> {
  const cwd = options.cwd ?? getBackendRootDir()
  const stdio = options.stdio ?? 'inherit'
  return runYarnScript('generate:local-pools-data', { cwd, stdio })
}
