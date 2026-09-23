import type { Pool as V4Pool } from '@uniswap/v4-sdk'
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import {
  recordRestE2eDiagnostic,
  recordRestE2eTraceIssue,
  recordRestE2eTraceSpan,
} from 'uniswap/src/data/rest/restE2eTrace'
import {
  RestE2eIssueCode,
  buildRestPoolFromRestE2eContext,
} from 'utilities/src/e2e/restForensics'

type RestPoolLike = {
  poolId?: string
  sqrtPriceX96?: string
  liquidity?: string
  tick?: number | string
} | undefined

let lastPoolFromRestKey = ''

/**
 * Playwright: record whether REST ListPools row rebuilt into an SDK V4 pool.
 * Explains Create custom-range hop buttons (`showIncrementButtons = !!pool && !fullRange`).
 */
export function recordCreateV4PoolFromRestE2e(input: {
  restPool: RestPoolLike
  sdkPool?: V4Pool
}): void {
  const hasRestPool = Boolean(input.restPool)
  const poolId = input.restPool?.poolId
  const hasPoolId = Boolean(poolId)
  const hasSdkPool = Boolean(input.sdkPool)
  const key = `${poolId ?? ''}|${hasSdkPool}|${hasRestPool}`
  if (key === lastPoolFromRestKey) {
    return
  }
  lastPoolFromRestKey = key

  let reason: string | undefined
  if (!hasRestPool) {
    reason = 'rest_pool_missing'
  } else if (!hasSdkPool) {
    const missing: string[] = []
    if (!input.restPool?.sqrtPriceX96) {
      missing.push('sqrtPriceX96')
    }
    if (!input.restPool?.liquidity) {
      missing.push('liquidity')
    }
    if (input.restPool?.tick === undefined || input.restPool?.tick === null) {
      missing.push('tick')
    }
    reason = missing.length > 0 ? `missing_fields:${missing.join(',')}` : 'getPoolFromRest_undefined'
  }

  const context = buildRestPoolFromRestE2eContext({
    protocolVersion: ProtocolVersion.V4,
    hasRestPool,
    hasPoolId,
    poolId,
    hasSdkPool,
    reason,
  })

  if (hasSdkPool) {
    recordRestE2eDiagnostic('rest.poolFromRest.built', context)
    recordRestE2eTraceIssue({
      severity: 'warn',
      code: RestE2eIssueCode.PoolFromRestBuilt,
      message: 'V4 SDK pool rebuilt from ListPools row',
      context,
    })
  } else {
    recordRestE2eDiagnostic('rest.poolFromRest.failed', context)
    recordRestE2eTraceIssue({
      severity: hasRestPool || hasPoolId ? 'error' : 'warn',
      code: RestE2eIssueCode.PoolFromRestFailed,
      message: reason
        ? `V4 SDK pool rebuild failed (${reason})`
        : 'V4 SDK pool rebuild failed',
      context,
    })
  }
  recordRestE2eTraceSpan({
    name: 'getPoolFromRest V4',
    op: 'rest.pool_from_rest',
    durationMs: 0,
    data: context,
  })
}
