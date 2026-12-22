import type { PartialMessage } from '@bufbuild/protobuf'
import type { ConnectError } from '@connectrpc/connect'
import type { UseQueryResult } from '@tanstack/react-query'
import type {
  ListPoolsRequest,
  ListPoolsResponse,
} from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { useEffect, useRef } from 'react'
import {
  recordRestE2eDiagnostic,
  recordRestE2eTraceIssue,
  recordRestE2eTraceSpan,
} from 'uniswap/src/data/rest/restE2eTrace'
import {
  RestE2eIssueCode,
  buildRestListPoolsRequestE2eContext,
  buildRestListPoolsResultE2eContext,
} from 'utilities/src/e2e/restForensics'
import type { E2eJsonObject } from 'utilities/src/e2e/types'
import { isPlaywrightEnv } from 'utilities/src/environment'

type ListPoolsBranch = 'live' | 'fixture' | 'missing_fixture'

function requestKey(input?: PartialMessage<ListPoolsRequest>): string {
  return [
    input?.chainId ?? '',
    input?.token0 ?? '',
    input?.token1 ?? '',
    input?.fee ?? '',
    Array.isArray(input?.protocolVersions) ? input.protocolVersions.join(',') : '',
  ].join('|')
}

function requestContext(
  input: PartialMessage<ListPoolsRequest> | undefined,
  branch: ListPoolsBranch,
): E2eJsonObject {
  return buildRestListPoolsRequestE2eContext({
    chainId: typeof input?.chainId === 'number' ? input.chainId : undefined,
    token0: typeof input?.token0 === 'string' ? input.token0 : undefined,
    token1: typeof input?.token1 === 'string' ? input.token1 : undefined,
    fee: typeof input?.fee === 'number' ? input.fee : undefined,
    protocolVersions: Array.isArray(input?.protocolVersions)
      ? (input.protocolVersions as Array<string | number>)
      : undefined,
    branch,
  })
}

function firstPoolFields(data: ListPoolsResponse | undefined): {
  poolCount: number
  poolId?: string
  hasSqrtPriceX96: boolean
  hasLiquidity: boolean
  hasTick: boolean
} {
  const pools = data?.pools ?? []
  const first = pools[0] as
    | {
        poolId?: string
        sqrtPriceX96?: string
        liquidity?: string
        tick?: number | string
      }
    | undefined
  return {
    poolCount: pools.length,
    ...(first?.poolId ? { poolId: first.poolId } : {}),
    hasSqrtPriceX96: Boolean(first?.sqrtPriceX96),
    hasLiquidity: Boolean(first?.liquidity),
    hasTick: first?.tick !== undefined && first?.tick !== null && String(first.tick) !== '',
  }
}

function emitListPoolsStarted(baseContext: E2eJsonObject): void {
  recordRestE2eDiagnostic('rest.listPools.started', baseContext)
  recordRestE2eTraceIssue({
    severity: 'warn',
    code: RestE2eIssueCode.ListPoolsStarted,
    message: 'ListPools request started',
    context: baseContext,
  })
}

function emitListPoolsFailed(
  input: PartialMessage<ListPoolsRequest> | undefined,
  branch: ListPoolsBranch,
  latencyMs: number | undefined,
  error: unknown,
): void {
  const context = buildRestListPoolsResultE2eContext({
    chainId: typeof input?.chainId === 'number' ? input.chainId : undefined,
    token0: typeof input?.token0 === 'string' ? input.token0 : undefined,
    token1: typeof input?.token1 === 'string' ? input.token1 : undefined,
    fee: typeof input?.fee === 'number' ? input.fee : undefined,
    branch,
    poolCount: 0,
    latencyMs,
    errorMessage: error instanceof Error ? error.message : String(error),
  })
  recordRestE2eDiagnostic('rest.listPools.failed', context)
  recordRestE2eTraceIssue({
    severity: 'error',
    code: RestE2eIssueCode.ListPoolsFailed,
    message: 'ListPools request failed',
    context,
  })
  recordRestE2eTraceSpan({
    name: 'ListPools failed',
    op: 'rest.list_pools',
    durationMs: latencyMs ?? 0,
    data: context,
  })
}

function emitListPoolsSuccess(
  input: PartialMessage<ListPoolsRequest> | undefined,
  branch: ListPoolsBranch,
  latencyMs: number | undefined,
  data: ListPoolsResponse,
): void {
  const fields = firstPoolFields(data)
  const context = buildRestListPoolsResultE2eContext({
    chainId: typeof input?.chainId === 'number' ? input.chainId : undefined,
    token0: typeof input?.token0 === 'string' ? input.token0 : undefined,
    token1: typeof input?.token1 === 'string' ? input.token1 : undefined,
    fee: typeof input?.fee === 'number' ? input.fee : undefined,
    branch,
    poolCount: fields.poolCount,
    poolId: fields.poolId,
    hasSqrtPriceX96: fields.hasSqrtPriceX96,
    hasLiquidity: fields.hasLiquidity,
    hasTick: fields.hasTick,
    latencyMs,
  })

  if (fields.poolCount === 0) {
    recordRestE2eDiagnostic('rest.listPools.empty', context)
    recordRestE2eTraceIssue({
      severity: 'warn',
      code: RestE2eIssueCode.ListPoolsEmpty,
      message: 'ListPools returned zero pools',
      context,
    })
  } else {
    recordRestE2eDiagnostic('rest.listPools.completed', context)
    recordRestE2eTraceIssue({
      severity: 'warn',
      code: RestE2eIssueCode.ListPoolsCompleted,
      message: `ListPools returned ${fields.poolCount} pool(s)`,
      context,
    })
  }
  recordRestE2eTraceSpan({
    name: 'ListPools',
    op: 'rest.list_pools',
    durationMs: latencyMs ?? 0,
    data: context,
  })
}

/**
 * Playwright-only: emit ListPools start/complete/empty/fail into the shared E2E ring + issue bus.
 */
export function useListPoolsE2eTrace(params: {
  input?: PartialMessage<ListPoolsRequest>
  branch: ListPoolsBranch
  enabled: boolean
  query: UseQueryResult<ListPoolsResponse, ConnectError>
}): void {
  const { input, branch, enabled, query } = params
  const startedAtRef = useRef<number | null>(null)
  const lastPhaseKeyRef = useRef<string>('')

  useEffect(() => {
    if (!isPlaywrightEnv() || !enabled) {
      return
    }

    const key = requestKey(input)
    const baseContext = requestContext(input, branch)

    if (query.isFetching) {
      const phaseKey = `${key}|started`
      if (lastPhaseKeyRef.current !== phaseKey) {
        lastPhaseKeyRef.current = phaseKey
        startedAtRef.current = Date.now()
        emitListPoolsStarted(baseContext)
      }
      return
    }

    const latencyMs = startedAtRef.current !== null ? Date.now() - startedAtRef.current : undefined

    if (query.isError) {
      const phaseKey = `${key}|failed|${query.errorUpdatedAt}`
      if (lastPhaseKeyRef.current === phaseKey) {
        return
      }
      lastPhaseKeyRef.current = phaseKey
      emitListPoolsFailed(input, branch, latencyMs, query.error)
      return
    }

    if (!query.isSuccess || !query.data) {
      return
    }

    const phaseKey = `${key}|success|${query.dataUpdatedAt}`
    if (lastPhaseKeyRef.current === phaseKey) {
      return
    }
    lastPhaseKeyRef.current = phaseKey
    emitListPoolsSuccess(input, branch, latencyMs, query.data)
  }, [
    branch,
    enabled,
    input,
    query.data,
    query.dataUpdatedAt,
    query.error,
    query.errorUpdatedAt,
    query.isError,
    query.isFetching,
    query.isSuccess,
  ])
}
