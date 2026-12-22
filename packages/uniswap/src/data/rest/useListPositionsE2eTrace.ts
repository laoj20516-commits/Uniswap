import type { PartialMessage } from '@bufbuild/protobuf'
import type { ConnectError } from '@connectrpc/connect'
import type { UseQueryResult } from '@tanstack/react-query'
import type {
  ListPositionsRequest,
  ListPositionsResponse,
} from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { useEffect, useRef } from 'react'
import {
  recordRestE2eDiagnostic,
  recordRestE2eTraceIssue,
  recordRestE2eTraceSpan,
} from 'uniswap/src/data/rest/restE2eTrace'
import {
  RestE2eIssueCode,
  buildRestListPositionsRequestE2eContext,
  buildRestListPositionsResultE2eContext,
} from 'utilities/src/e2e/restForensics'
import type { E2eJsonObject } from 'utilities/src/e2e/types'
import { isPlaywrightEnv } from 'utilities/src/environment'

type ListPositionsBranch = 'live' | 'fixture' | 'missing_fixture'

function requestKey(input?: PartialMessage<ListPositionsRequest>): string {
  return [
    input?.address ?? '',
    Array.isArray(input?.chainIds) ? input.chainIds.join(',') : '',
    Array.isArray(input?.protocolVersions) ? input.protocolVersions.join(',') : '',
    input?.pageSize ?? '',
  ].join('|')
}

function requestContext(
  input: PartialMessage<ListPositionsRequest> | undefined,
  branch: ListPositionsBranch,
): E2eJsonObject {
  return buildRestListPositionsRequestE2eContext({
    address: typeof input?.address === 'string' ? input.address : undefined,
    chainIds: Array.isArray(input?.chainIds) ? (input.chainIds as number[]) : undefined,
    protocolVersions: Array.isArray(input?.protocolVersions)
      ? (input.protocolVersions as Array<string | number>)
      : undefined,
    pageSize: typeof input?.pageSize === 'number' ? input.pageSize : undefined,
    branch,
  })
}

function firstPositionFields(data: ListPositionsResponse | undefined): {
  positionCount: number
  firstTokenId?: string
  firstProtocolVersion?: string | number
} {
  const positions = data?.positions ?? []
  const first = positions[0]
  const nested = first?.position
  let firstTokenId: string | undefined
  if (nested?.case === 'v4Position') {
    firstTokenId = nested.value.poolPosition?.tokenId || undefined
  } else if (nested?.case === 'v3Position') {
    firstTokenId = nested.value.tokenId || undefined
  }
  return {
    positionCount: positions.length,
    ...(firstTokenId ? { firstTokenId } : {}),
    ...(first?.protocolVersion !== undefined
      ? { firstProtocolVersion: first.protocolVersion }
      : {}),
  }
}

function emitListPositionsStarted(baseContext: E2eJsonObject): void {
  recordRestE2eDiagnostic('rest.listPositions.started', baseContext)
  recordRestE2eTraceIssue({
    severity: 'warn',
    code: RestE2eIssueCode.ListPositionsStarted,
    message: 'ListPositions request started',
    context: baseContext,
  })
}

function emitListPositionsFailed(
  input: PartialMessage<ListPositionsRequest> | undefined,
  branch: ListPositionsBranch,
  latencyMs: number | undefined,
  error: unknown,
): void {
  const context = buildRestListPositionsResultE2eContext({
    address: typeof input?.address === 'string' ? input.address : undefined,
    chainIds: Array.isArray(input?.chainIds) ? (input.chainIds as number[]) : undefined,
    protocolVersions: Array.isArray(input?.protocolVersions)
      ? (input.protocolVersions as Array<string | number>)
      : undefined,
    pageSize: typeof input?.pageSize === 'number' ? input.pageSize : undefined,
    branch,
    positionCount: 0,
    latencyMs,
    errorMessage: error instanceof Error ? error.message : String(error),
  })
  recordRestE2eDiagnostic('rest.listPositions.failed', context)
  recordRestE2eTraceIssue({
    severity: 'error',
    code: RestE2eIssueCode.ListPositionsFailed,
    message: 'ListPositions request failed',
    context,
  })
  recordRestE2eTraceSpan({
    name: 'ListPositions failed',
    op: 'rest.list_positions',
    durationMs: latencyMs ?? 0,
    data: context,
  })
}

function emitListPositionsSuccess(
  input: PartialMessage<ListPositionsRequest> | undefined,
  branch: ListPositionsBranch,
  latencyMs: number | undefined,
  data: ListPositionsResponse,
): void {
  const fields = firstPositionFields(data)
  const context = buildRestListPositionsResultE2eContext({
    address: typeof input?.address === 'string' ? input.address : undefined,
    chainIds: Array.isArray(input?.chainIds) ? (input.chainIds as number[]) : undefined,
    protocolVersions: Array.isArray(input?.protocolVersions)
      ? (input.protocolVersions as Array<string | number>)
      : undefined,
    pageSize: typeof input?.pageSize === 'number' ? input.pageSize : undefined,
    branch,
    positionCount: fields.positionCount,
    firstTokenId: fields.firstTokenId,
    firstProtocolVersion: fields.firstProtocolVersion,
    latencyMs,
  })

  if (fields.positionCount === 0) {
    recordRestE2eDiagnostic('rest.listPositions.empty', context)
    recordRestE2eTraceIssue({
      severity: 'warn',
      code: RestE2eIssueCode.ListPositionsEmpty,
      message: 'ListPositions returned zero positions',
      context,
    })
  } else {
    recordRestE2eDiagnostic('rest.listPositions.completed', context)
    recordRestE2eTraceIssue({
      severity: 'warn',
      code: RestE2eIssueCode.ListPositionsCompleted,
      message: `ListPositions returned ${fields.positionCount} position(s)`,
      context,
    })
  }
  recordRestE2eTraceSpan({
    name: 'ListPositions',
    op: 'rest.list_positions',
    durationMs: latencyMs ?? 0,
    data: context,
  })
}

/**
 * Playwright-only: emit ListPositions start/complete/empty/fail into the shared E2E ring + issue bus.
 */
export function useListPositionsE2eTrace(params: {
  input?: PartialMessage<ListPositionsRequest>
  branch: ListPositionsBranch
  enabled: boolean
  query: UseQueryResult<ListPositionsResponse, ConnectError>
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
        emitListPositionsStarted(baseContext)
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
      emitListPositionsFailed(input, branch, latencyMs, query.error)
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
    emitListPositionsSuccess(input, branch, latencyMs, query.data)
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
