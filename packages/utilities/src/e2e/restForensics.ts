import type { E2eJsonObject } from 'utilities/src/e2e/types'

/** Stable E2E issue codes for ConnectREST ListPools / ListPositions / GetPosition / SDK rebuild. */
export const RestE2eIssueCode = {
  ListPoolsStarted: 'REST_LIST_POOLS_STARTED',
  ListPoolsCompleted: 'REST_LIST_POOLS_COMPLETED',
  ListPoolsEmpty: 'REST_LIST_POOLS_EMPTY',
  ListPoolsFailed: 'REST_LIST_POOLS_FAILED',
  PoolFromRestBuilt: 'REST_POOL_FROM_REST_BUILT',
  PoolFromRestFailed: 'REST_POOL_FROM_REST_FAILED',
  CreateRangeUiGateTimeout: 'REST_CREATE_RANGE_UI_GATE_TIMEOUT',
  ListPositionsStarted: 'REST_LIST_POSITIONS_STARTED',
  ListPositionsCompleted: 'REST_LIST_POSITIONS_COMPLETED',
  ListPositionsEmpty: 'REST_LIST_POSITIONS_EMPTY',
  ListPositionsFailed: 'REST_LIST_POSITIONS_FAILED',
  GetPositionStarted: 'REST_GET_POSITION_STARTED',
  GetPositionCompleted: 'REST_GET_POSITION_COMPLETED',
  GetPositionEmpty: 'REST_GET_POSITION_EMPTY',
  GetPositionFailed: 'REST_GET_POSITION_FAILED',
} as const

export type RestE2eIssueCode = (typeof RestE2eIssueCode)[keyof typeof RestE2eIssueCode]

export const REST_E2E_ISSUE_CODES: ReadonlySet<string> = new Set(Object.values(RestE2eIssueCode))

export function buildRestListPoolsRequestE2eContext(input: {
  chainId?: number
  token0?: string
  token1?: string
  fee?: number
  protocolVersions?: Array<string | number>
  branch?: 'live' | 'fixture' | 'missing_fixture'
  extra?: E2eJsonObject
}): E2eJsonObject {
  return {
    rpc: 'pools.v1.PoolsService/ListPools',
    ...(input.chainId !== undefined ? { chainId: input.chainId } : {}),
    ...(input.token0 ? { token0: input.token0 } : {}),
    ...(input.token1 ? { token1: input.token1 } : {}),
    ...(input.fee !== undefined ? { fee: input.fee } : {}),
    ...(input.protocolVersions ? { protocolVersions: input.protocolVersions } : {}),
    ...(input.branch ? { branch: input.branch } : {}),
    ...(input.extra ?? {}),
  }
}

export function buildRestListPoolsResultE2eContext(input: {
  chainId?: number
  token0?: string
  token1?: string
  fee?: number
  poolCount: number
  poolId?: string
  hasSqrtPriceX96?: boolean
  hasLiquidity?: boolean
  hasTick?: boolean
  latencyMs?: number
  branch?: 'live' | 'fixture' | 'missing_fixture'
  errorMessage?: string
  extra?: E2eJsonObject
}): E2eJsonObject {
  return {
    ...buildRestListPoolsRequestE2eContext({
      chainId: input.chainId,
      token0: input.token0,
      token1: input.token1,
      fee: input.fee,
      branch: input.branch,
    }),
    poolCount: input.poolCount,
    ...(input.poolId ? { poolId: input.poolId } : {}),
    ...(input.hasSqrtPriceX96 !== undefined ? { hasSqrtPriceX96: input.hasSqrtPriceX96 } : {}),
    ...(input.hasLiquidity !== undefined ? { hasLiquidity: input.hasLiquidity } : {}),
    ...(input.hasTick !== undefined ? { hasTick: input.hasTick } : {}),
    ...(input.latencyMs !== undefined ? { latencyMs: input.latencyMs } : {}),
    ...(input.errorMessage ? { errorMessage: input.errorMessage } : {}),
    ...(input.extra ?? {}),
  }
}

export function buildRestListPositionsRequestE2eContext(input: {
  address?: string
  chainIds?: number[]
  protocolVersions?: Array<string | number>
  pageSize?: number
  branch?: 'live' | 'fixture' | 'missing_fixture'
  extra?: E2eJsonObject
}): E2eJsonObject {
  return {
    rpc: 'pools.v1.PoolsService/ListPositions',
    ...(input.address ? { address: input.address } : {}),
    ...(input.chainIds ? { chainIds: input.chainIds } : {}),
    ...(input.protocolVersions ? { protocolVersions: input.protocolVersions } : {}),
    ...(input.pageSize !== undefined ? { pageSize: input.pageSize } : {}),
    ...(input.branch ? { branch: input.branch } : {}),
    ...(input.extra ?? {}),
  }
}

export function buildRestListPositionsResultE2eContext(input: {
  address?: string
  chainIds?: number[]
  protocolVersions?: Array<string | number>
  pageSize?: number
  positionCount: number
  firstTokenId?: string
  firstProtocolVersion?: string | number
  latencyMs?: number
  branch?: 'live' | 'fixture' | 'missing_fixture'
  errorMessage?: string
  extra?: E2eJsonObject
}): E2eJsonObject {
  return {
    ...buildRestListPositionsRequestE2eContext({
      address: input.address,
      chainIds: input.chainIds,
      protocolVersions: input.protocolVersions,
      pageSize: input.pageSize,
      branch: input.branch,
    }),
    positionCount: input.positionCount,
    ...(input.firstTokenId ? { firstTokenId: input.firstTokenId } : {}),
    ...(input.firstProtocolVersion !== undefined
      ? { firstProtocolVersion: input.firstProtocolVersion }
      : {}),
    ...(input.latencyMs !== undefined ? { latencyMs: input.latencyMs } : {}),
    ...(input.errorMessage ? { errorMessage: input.errorMessage } : {}),
    ...(input.extra ?? {}),
  }
}

export function buildRestGetPositionRequestE2eContext(input: {
  owner?: string
  chainId?: number
  protocolVersion?: string | number
  tokenId?: string
  pairAddress?: string
  branch?: 'live' | 'fixture' | 'missing_fixture'
  extra?: E2eJsonObject
}): E2eJsonObject {
  return {
    rpc: 'pools.v1.PoolsService/GetPosition',
    ...(input.owner ? { owner: input.owner } : {}),
    ...(input.chainId !== undefined ? { chainId: input.chainId } : {}),
    ...(input.protocolVersion !== undefined ? { protocolVersion: input.protocolVersion } : {}),
    ...(input.tokenId ? { tokenId: input.tokenId } : {}),
    ...(input.pairAddress ? { pairAddress: input.pairAddress } : {}),
    ...(input.branch ? { branch: input.branch } : {}),
    ...(input.extra ?? {}),
  }
}

export function buildRestGetPositionResultE2eContext(input: {
  owner?: string
  chainId?: number
  protocolVersion?: string | number
  tokenId?: string
  pairAddress?: string
  hasPosition: boolean
  positionTokenId?: string
  feeTier?: string
  tickSpacing?: string
  liquidity?: string
  latencyMs?: number
  branch?: 'live' | 'fixture' | 'missing_fixture'
  errorMessage?: string
  extra?: E2eJsonObject
}): E2eJsonObject {
  return {
    ...buildRestGetPositionRequestE2eContext({
      owner: input.owner,
      chainId: input.chainId,
      protocolVersion: input.protocolVersion,
      tokenId: input.tokenId,
      pairAddress: input.pairAddress,
      branch: input.branch,
    }),
    hasPosition: input.hasPosition,
    ...(input.positionTokenId ? { positionTokenId: input.positionTokenId } : {}),
    ...(input.feeTier ? { feeTier: input.feeTier } : {}),
    ...(input.tickSpacing ? { tickSpacing: input.tickSpacing } : {}),
    ...(input.liquidity ? { liquidity: input.liquidity } : {}),
    ...(input.latencyMs !== undefined ? { latencyMs: input.latencyMs } : {}),
    ...(input.errorMessage ? { errorMessage: input.errorMessage } : {}),
    ...(input.extra ?? {}),
  }
}

export function buildRestPoolFromRestE2eContext(input: {
  protocolVersion: string | number
  hasRestPool: boolean
  hasPoolId: boolean
  poolId?: string
  hasSdkPool: boolean
  reason?: string
  extra?: E2eJsonObject
}): E2eJsonObject {
  return {
    protocolVersion: input.protocolVersion,
    hasRestPool: input.hasRestPool,
    hasPoolId: input.hasPoolId,
    hasSdkPool: input.hasSdkPool,
    ...(input.poolId ? { poolId: input.poolId } : {}),
    ...(input.reason ? { reason: input.reason } : {}),
    ...(input.extra ?? {}),
  }
}

export function buildRestCreateRangeUiGateE2eContext(input: {
  gate: string
  pagePath?: string
  restSummary?: E2eJsonObject
  lastDiagnosticsSource?: string
  lastDiagnosticsDetail?: E2eJsonObject
  extra?: E2eJsonObject
}): E2eJsonObject {
  return {
    gate: input.gate,
    ...(input.pagePath ? { pagePath: input.pagePath } : {}),
    ...(input.restSummary ? { restSummary: input.restSummary } : {}),
    ...(input.lastDiagnosticsSource ? { lastDiagnosticsSource: input.lastDiagnosticsSource } : {}),
    ...(input.lastDiagnosticsDetail ? { lastDiagnosticsDetail: input.lastDiagnosticsDetail } : {}),
    ...(input.extra ?? {}),
  }
}

type RestDiagBuckets = {
  listStarted: number
  listCompleted: number
  listEmpty: number
  listFailed: number
  poolBuilt: number
  poolFailed: number
  listPositionsStarted: number
  listPositionsCompleted: number
  listPositionsEmpty: number
  listPositionsFailed: number
  getPositionStarted: number
  getPositionCompleted: number
  getPositionEmpty: number
  getPositionFailed: number
  lastList?: E2eJsonObject
  lastPoolRebuild?: E2eJsonObject
  lastListPositions?: E2eJsonObject
  lastGetPosition?: E2eJsonObject
  recentSources: string[]
}

function emptyRestDiagBuckets(): RestDiagBuckets {
  return {
    listStarted: 0,
    listCompleted: 0,
    listEmpty: 0,
    listFailed: 0,
    poolBuilt: 0,
    poolFailed: 0,
    listPositionsStarted: 0,
    listPositionsCompleted: 0,
    listPositionsEmpty: 0,
    listPositionsFailed: 0,
    getPositionStarted: 0,
    getPositionCompleted: 0,
    getPositionEmpty: 0,
    getPositionFailed: 0,
    recentSources: [],
  }
}

function matchesRestSource(source: string, code: string, diagnosticSource: string): boolean {
  return source.includes(code) || source === diagnosticSource
}

type RestDiagCounterKey = Exclude<
  keyof RestDiagBuckets,
  'lastList' | 'lastPoolRebuild' | 'lastListPositions' | 'lastGetPosition' | 'recentSources'
>

type RestDiagLastKey = 'lastList' | 'lastPoolRebuild' | 'lastListPositions' | 'lastGetPosition'

const REST_DIAG_RULES: ReadonlyArray<{
  code: string
  diagnosticSource: string
  counter: RestDiagCounterKey
  last: RestDiagLastKey
}> = [
  {
    code: RestE2eIssueCode.ListPoolsStarted,
    diagnosticSource: 'rest.listPools.started',
    counter: 'listStarted',
    last: 'lastList',
  },
  {
    code: RestE2eIssueCode.ListPoolsCompleted,
    diagnosticSource: 'rest.listPools.completed',
    counter: 'listCompleted',
    last: 'lastList',
  },
  {
    code: RestE2eIssueCode.ListPoolsEmpty,
    diagnosticSource: 'rest.listPools.empty',
    counter: 'listEmpty',
    last: 'lastList',
  },
  {
    code: RestE2eIssueCode.ListPoolsFailed,
    diagnosticSource: 'rest.listPools.failed',
    counter: 'listFailed',
    last: 'lastList',
  },
  {
    code: RestE2eIssueCode.PoolFromRestBuilt,
    diagnosticSource: 'rest.poolFromRest.built',
    counter: 'poolBuilt',
    last: 'lastPoolRebuild',
  },
  {
    code: RestE2eIssueCode.PoolFromRestFailed,
    diagnosticSource: 'rest.poolFromRest.failed',
    counter: 'poolFailed',
    last: 'lastPoolRebuild',
  },
  {
    code: RestE2eIssueCode.ListPositionsStarted,
    diagnosticSource: 'rest.listPositions.started',
    counter: 'listPositionsStarted',
    last: 'lastListPositions',
  },
  {
    code: RestE2eIssueCode.ListPositionsCompleted,
    diagnosticSource: 'rest.listPositions.completed',
    counter: 'listPositionsCompleted',
    last: 'lastListPositions',
  },
  {
    code: RestE2eIssueCode.ListPositionsEmpty,
    diagnosticSource: 'rest.listPositions.empty',
    counter: 'listPositionsEmpty',
    last: 'lastListPositions',
  },
  {
    code: RestE2eIssueCode.ListPositionsFailed,
    diagnosticSource: 'rest.listPositions.failed',
    counter: 'listPositionsFailed',
    last: 'lastListPositions',
  },
  {
    code: RestE2eIssueCode.GetPositionStarted,
    diagnosticSource: 'rest.getPosition.started',
    counter: 'getPositionStarted',
    last: 'lastGetPosition',
  },
  {
    code: RestE2eIssueCode.GetPositionCompleted,
    diagnosticSource: 'rest.getPosition.completed',
    counter: 'getPositionCompleted',
    last: 'lastGetPosition',
  },
  {
    code: RestE2eIssueCode.GetPositionEmpty,
    diagnosticSource: 'rest.getPosition.empty',
    counter: 'getPositionEmpty',
    last: 'lastGetPosition',
  },
  {
    code: RestE2eIssueCode.GetPositionFailed,
    diagnosticSource: 'rest.getPosition.failed',
    counter: 'getPositionFailed',
    last: 'lastGetPosition',
  },
]

function applyRestDiagnosticEvent(
  buckets: RestDiagBuckets,
  source: string,
  detail: E2eJsonObject,
): void {
  buckets.recentSources.push(source)
  for (const rule of REST_DIAG_RULES) {
    if (!matchesRestSource(source, rule.code, rule.diagnosticSource)) {
      continue
    }
    buckets[rule.counter] += 1
    buckets[rule.last] = detail
  }
}

function resolveRestPoolFlags(buckets: RestDiagBuckets): {
  hasPoolId: boolean
  hasSdkPool: boolean
  hasPosition: boolean
} {
  const lastPoolId =
    typeof buckets.lastList?.poolId === 'string'
      ? buckets.lastList.poolId
      : typeof buckets.lastPoolRebuild?.poolId === 'string'
      ? buckets.lastPoolRebuild.poolId
      : undefined
  return {
    hasPoolId: buckets.lastPoolRebuild
      ? buckets.lastPoolRebuild.hasPoolId === true
      : Boolean(lastPoolId),
    hasSdkPool: buckets.lastPoolRebuild?.hasSdkPool === true,
    hasPosition: buckets.lastGetPosition?.hasPosition === true,
  }
}

/**
 * Summarize REST ListPools / ListPositions / GetPosition / SDK-rebuild diagnostics
 * for Create + Increase/Remove forensics (not Create-only ListPools).
 */
export function summarizeRestDiagnostics(
  diagnostics: ReadonlyArray<{ source: string; detail?: E2eJsonObject }>,
): E2eJsonObject {
  const buckets = emptyRestDiagBuckets()
  for (const event of diagnostics) {
    applyRestDiagnosticEvent(buckets, event.source, event.detail ?? {})
  }

  const { hasPoolId, hasSdkPool, hasPosition } = resolveRestPoolFlags(buckets)

  return {
    listStarted: buckets.listStarted,
    listCompleted: buckets.listCompleted,
    listEmpty: buckets.listEmpty,
    listFailed: buckets.listFailed,
    poolBuilt: buckets.poolBuilt,
    poolFailed: buckets.poolFailed,
    listPositionsStarted: buckets.listPositionsStarted,
    listPositionsCompleted: buckets.listPositionsCompleted,
    listPositionsEmpty: buckets.listPositionsEmpty,
    listPositionsFailed: buckets.listPositionsFailed,
    getPositionStarted: buckets.getPositionStarted,
    getPositionCompleted: buckets.getPositionCompleted,
    getPositionEmpty: buckets.getPositionEmpty,
    getPositionFailed: buckets.getPositionFailed,
    hasPoolId,
    hasSdkPool,
    hasPosition,
    /** True when REST returned a poolId but SDK reconstruction never succeeded — hop buttons stay hidden. */
    poolIdWithoutSdkPool: hasPoolId && !hasSdkPool,
    /** True when GetPosition completed empty — Position page stays not-found / no Remove CTA. */
    getPositionWithoutPayload: buckets.getPositionEmpty > 0 && buckets.getPositionCompleted === 0,
    lastList: buckets.lastList ?? null,
    lastPoolRebuild: buckets.lastPoolRebuild ?? null,
    lastListPositions: buckets.lastListPositions ?? null,
    lastGetPosition: buckets.lastGetPosition ?? null,
    recentSources: buckets.recentSources.slice(-16),
  }
}
