import type { PartialMessage } from '@bufbuild/protobuf'
import type { ConnectError } from '@connectrpc/connect'
import type { UseQueryResult } from '@tanstack/react-query'
import type {
  GetPositionRequest,
  GetPositionResponse,
} from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { useEffect, useRef } from 'react'
import {
  recordRestE2eDiagnostic,
  recordRestE2eTraceIssue,
  recordRestE2eTraceSpan,
} from 'uniswap/src/data/rest/restE2eTrace'
import {
  RestE2eIssueCode,
  buildRestGetPositionRequestE2eContext,
  buildRestGetPositionResultE2eContext,
} from 'utilities/src/e2e/restForensics'
import type { E2eJsonObject } from 'utilities/src/e2e/types'
import { isPlaywrightEnv } from 'utilities/src/environment'

type GetPositionBranch = 'live' | 'fixture' | 'missing_fixture'

function requestKey(input?: PartialMessage<GetPositionRequest>): string {
  return [
    input?.owner ?? '',
    input?.chainId ?? '',
    input?.protocolVersion ?? '',
    input?.tokenId ?? '',
    input?.pairAddress ?? '',
  ].join('|')
}

function requestContext(
  input: PartialMessage<GetPositionRequest> | undefined,
  branch: GetPositionBranch,
): E2eJsonObject {
  return buildRestGetPositionRequestE2eContext({
    owner: typeof input?.owner === 'string' ? input.owner : undefined,
    chainId: typeof input?.chainId === 'number' ? input.chainId : undefined,
    protocolVersion: input?.protocolVersion as string | number | undefined,
    tokenId: typeof input?.tokenId === 'string' ? input.tokenId : undefined,
    pairAddress: typeof input?.pairAddress === 'string' ? input.pairAddress : undefined,
    branch,
  })
}

function positionResultFields(data: GetPositionResponse | undefined): {
  hasPosition: boolean
  positionTokenId?: string
  feeTier?: string
  tickSpacing?: string
  liquidity?: string
} {
  const nested = data?.position?.position
  if (!nested || nested.case === undefined) {
    return { hasPosition: false }
  }
  if (nested.case === 'v4Position') {
    const pool = nested.value.poolPosition
    return {
      hasPosition: true,
      ...(pool?.tokenId ? { positionTokenId: pool.tokenId } : {}),
      ...(pool?.feeTier ? { feeTier: pool.feeTier } : {}),
      ...(pool?.tickSpacing ? { tickSpacing: pool.tickSpacing } : {}),
      ...(pool?.liquidity ? { liquidity: pool.liquidity } : {}),
    }
  }
  if (nested.case === 'v3Position') {
    const pool = nested.value
    return {
      hasPosition: true,
      ...(pool.tokenId ? { positionTokenId: pool.tokenId } : {}),
      ...(pool.feeTier ? { feeTier: pool.feeTier } : {}),
      ...(pool.tickSpacing ? { tickSpacing: pool.tickSpacing } : {}),
      ...(pool.liquidity ? { liquidity: pool.liquidity } : {}),
    }
  }
  return { hasPosition: true }
}

function emitGetPositionStarted(baseContext: E2eJsonObject): void {
  recordRestE2eDiagnostic('rest.getPosition.started', baseContext)
  recordRestE2eTraceIssue({
    severity: 'warn',
    code: RestE2eIssueCode.GetPositionStarted,
    message: 'GetPosition request started',
    context: baseContext,
  })
}

function emitGetPositionFailed(
  input: PartialMessage<GetPositionRequest> | undefined,
  branch: GetPositionBranch,
  latencyMs: number | undefined,
  error: unknown,
): void {
  const context = buildRestGetPositionResultE2eContext({
    owner: typeof input?.owner === 'string' ? input.owner : undefined,
    chainId: typeof input?.chainId === 'number' ? input.chainId : undefined,
    protocolVersion: input?.protocolVersion as string | number | undefined,
    tokenId: typeof input?.tokenId === 'string' ? input.tokenId : undefined,
    pairAddress: typeof input?.pairAddress === 'string' ? input.pairAddress : undefined,
    branch,
    hasPosition: false,
    latencyMs,
    errorMessage: error instanceof Error ? error.message : String(error),
  })
  recordRestE2eDiagnostic('rest.getPosition.failed', context)
  recordRestE2eTraceIssue({
    severity: 'error',
    code: RestE2eIssueCode.GetPositionFailed,
    message: 'GetPosition request failed',
    context,
  })
  recordRestE2eTraceSpan({
    name: 'GetPosition failed',
    op: 'rest.get_position',
    durationMs: latencyMs ?? 0,
    data: context,
  })
}

function emitGetPositionSuccess(
  input: PartialMessage<GetPositionRequest> | undefined,
  branch: GetPositionBranch,
  latencyMs: number | undefined,
  data: GetPositionResponse,
): void {
  const fields = positionResultFields(data)
  const context = buildRestGetPositionResultE2eContext({
    owner: typeof input?.owner === 'string' ? input.owner : undefined,
    chainId: typeof input?.chainId === 'number' ? input.chainId : undefined,
    protocolVersion: input?.protocolVersion as string | number | undefined,
    tokenId: typeof input?.tokenId === 'string' ? input.tokenId : undefined,
    pairAddress: typeof input?.pairAddress === 'string' ? input.pairAddress : undefined,
    branch,
    hasPosition: fields.hasPosition,
    positionTokenId: fields.positionTokenId,
    feeTier: fields.feeTier,
    tickSpacing: fields.tickSpacing,
    liquidity: fields.liquidity,
    latencyMs,
  })

  if (!fields.hasPosition) {
    recordRestE2eDiagnostic('rest.getPosition.empty', context)
    recordRestE2eTraceIssue({
      severity: 'warn',
      code: RestE2eIssueCode.GetPositionEmpty,
      message: 'GetPosition returned no position payload',
      context,
    })
  } else {
    recordRestE2eDiagnostic('rest.getPosition.completed', context)
    recordRestE2eTraceIssue({
      severity: 'warn',
      code: RestE2eIssueCode.GetPositionCompleted,
      message: fields.positionTokenId
        ? `GetPosition returned tokenId=${fields.positionTokenId}`
        : 'GetPosition returned position',
      context,
    })
  }
  recordRestE2eTraceSpan({
    name: 'GetPosition',
    op: 'rest.get_position',
    durationMs: latencyMs ?? 0,
    data: context,
  })
}

/**
 * Playwright-only: emit GetPosition start/complete/empty/fail into the shared E2E ring + issue bus.
 */
export function useGetPositionE2eTrace(params: {
  input?: PartialMessage<GetPositionRequest>
  branch: GetPositionBranch
  enabled: boolean
  query: UseQueryResult<GetPositionResponse, ConnectError>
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
        emitGetPositionStarted(baseContext)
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
      emitGetPositionFailed(input, branch, latencyMs, query.error)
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
    emitGetPositionSuccess(input, branch, latencyMs, query.data)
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
