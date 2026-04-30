/**
 * Execute mirrored Uniswap Data API operations against the official interface GraphQL gateway
 * (same host as TOKEN_MARKET_UPSTREAM_*). Used by POST /v1/interface-data-api/forward.
 */
import axios from 'axios'
import type { AxiosError } from 'axios'
import { getLogger } from '../../utils/logger.js'
import { readUniswapDataApiMirrorGraphql } from '../queries/interface/readUniswapDataApiMirrorGraphql.js'
import { normalizeSwapOrderQuantitiesInInterfaceResponse } from './swapOrderQuantityPrecision.js'

const OFFICIAL_DEFAULT = 'https://graphql.interface.gateway.uniswap.org/v1/graphql'

/** Same guard as tokenMarket upstream: tests never hit the network from this path. */
export function readInterfaceDataApiForwardEnv(): {
  enabled: boolean
  graphqlUrl: string
  origin: string
  timeoutMs: number
} {
  if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID != null || process.env.VITEST === 'true') {
    return { enabled: false, graphqlUrl: '', origin: 'https://app.uniswap.org', timeoutMs: 18_000 }
  }
  const enabled =
    process.env.INTERFACE_DATA_API_FORWARD_ENABLED === 'true' ||
    process.env.INTERFACE_DATA_API_FORWARD_ENABLED === '1'
  const raw = (process.env.TOKEN_MARKET_UPSTREAM_GRAPHQL_URL || '').trim()
  const graphqlUrl = raw.replace(/\/$/, '') || (enabled ? OFFICIAL_DEFAULT : '')
  const origin =
    (process.env.TOKEN_MARKET_UPSTREAM_ORIGIN || '').trim() || 'https://app.uniswap.org'
  const t = parseInt(String(process.env.INTERFACE_DATA_API_FORWARD_TIMEOUT_MS || '18000'), 10)
  const timeoutMs = Number.isFinite(t) && t > 0 ? t : 18_000
  return { enabled, graphqlUrl, origin, timeoutMs }
}

/** True if the document declares this operation name (query|mutation|subscription). */
export function documentDeclaresOperation(graphqlSource: string, operationName: string): boolean {
  if (!/^\w+$/.test(operationName)) {
    return false
  }
  // Operation name is followed by variables `(...)`, directives `@...`, or selection set `{...}` (possibly after whitespace).
  const re = new RegExp(`\\b(query|mutation|subscription)\\s+${operationName}\\b`)
  return re.test(graphqlSource)
}

function isVariablesObject(variables: unknown): variables is Record<string, unknown> {
  return variables !== null && typeof variables === 'object' && !Array.isArray(variables)
}

export interface ForwardMirroredInterfaceOperationParams {
  documentRelativePath: string
  operationName: string
  variables?: unknown
}

export interface ForwardMirroredInterfaceOperationResult {
  ok: true
  status: number
  body: unknown
}

export interface ForwardMirroredInterfaceOperationError {
  ok: false
  status: number
  message: string
  details?: unknown
}

/**
 * POST { query, operationName, variables } to the interface gateway using a mirrored document.
 */
export async function forwardMirroredInterfaceOperation(
  params: ForwardMirroredInterfaceOperationParams,
): Promise<ForwardMirroredInterfaceOperationResult | ForwardMirroredInterfaceOperationError> {
  const env = readInterfaceDataApiForwardEnv()
  if (!env.enabled) {
    return { ok: false, status: 403, message: 'INTERFACE_DATA_API_FORWARD_DISABLED' }
  }
  if (!env.graphqlUrl) {
    return { ok: false, status: 503, message: 'INTERFACE_GATEWAY_URL_NOT_CONFIGURED' }
  }

  const { documentRelativePath, operationName } = params
  if (typeof documentRelativePath !== 'string' || !documentRelativePath.endsWith('.graphql')) {
    return { ok: false, status: 400, message: 'INVALID_DOCUMENT_PATH' }
  }
  if (typeof operationName !== 'string') {
    return { ok: false, status: 400, message: 'INVALID_OPERATION_NAME' }
  }

  let query: string
  try {
    query = readUniswapDataApiMirrorGraphql(documentRelativePath)
  } catch (e) {
    getLogger().debug(`interfaceDataApiForwarder: read mirror failed ${documentRelativePath}: ${String(e)}`)
    return { ok: false, status: 400, message: 'MIRROR_DOCUMENT_READ_FAILED', details: String(e) }
  }

  if (!documentDeclaresOperation(query, operationName)) {
    return {
      ok: false,
      status: 400,
      message: `OPERATION_NOT_IN_DOCUMENT:${operationName}`,
    }
  }

  const variables = isVariablesObject(params.variables) ? params.variables : {}

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (env.origin.trim()) {
    headers.Origin = env.origin.trim()
  }

  try {
    const res = await axios.post(
      env.graphqlUrl,
      {
        query,
        operationName,
        variables,
      },
      {
        timeout: env.timeoutMs,
        headers,
        validateStatus: () => true,
      },
    )
    return {
      ok: true,
      status: res.status,
      body: normalizeSwapOrderQuantitiesInInterfaceResponse(res.data),
    }
  } catch (e) {
    const msg = axios.isAxiosError(e)
      ? `${(e as AxiosError).message} status=${(e as AxiosError).response?.status ?? ''}`
      : e instanceof Error
        ? e.message
        : String(e)
    getLogger().debug(`interfaceDataApiForwarder: request failed ${operationName}: ${msg}`)
    return { ok: false, status: 502, message: 'UPSTREAM_REQUEST_FAILED', details: msg }
  }
}
