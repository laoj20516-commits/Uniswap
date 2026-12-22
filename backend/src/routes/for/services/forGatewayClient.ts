import axios, { type AxiosError } from 'axios'
import type { Request } from 'express'
import { getCloudflareGatewayServiceBaseUrl } from '../../cloudflareGatewayProxy.js'
import { getForGatewayApiKeyFromServer } from '../config/forGatewayConfig.js'
import { readReactAppEnvTrimmed } from '../../../utils/reactAppEnv.js'

export interface ForGatewayPostResult {
  status: number
  data: unknown
}

const FOR_GATEWAY_PATH_PREFIX = '/v2/FOR.v1.FORService'

export function resolveForGatewayUrl(pathName: string): string {
  const base = getCloudflareGatewayServiceBaseUrl('for').replace(/\/$/, '')
  return `${base}${FOR_GATEWAY_PATH_PREFIX}/${pathName}`
}

/** Headers aligned with `FOR_API_HEADERS` in packages/uniswap fiatOnRamp/constants.ts */
export function buildForGatewayRequestHeaders(req: Request): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }

  const clientKey = String(req.headers['x-api-key'] ?? req.headers['X-API-KEY'] ?? '').trim()
  const serverKey = getForGatewayApiKeyFromServer()
  const apiKey = clientKey || serverKey
  if (apiKey) {
    headers['X-API-KEY'] = apiKey
  }

  const origin = String(req.headers.origin ?? '').trim()
  headers['Origin'] =
    origin ||
    readReactAppEnvTrimmed('REACT_APP_APP_ORIGIN_OVERRIDE') ||
    readReactAppEnvTrimmed('REACT_APP_FRONTEND_URL') ||
    'https://app.uniswap.org'

  const requestSource = String(req.headers['x-request-source'] ?? '').trim()
  if (requestSource) {
    headers['x-request-source'] = requestSource
  }

  const appVersion = String(req.headers['x-app-version'] ?? '').trim()
  if (appVersion) {
    headers['x-app-version'] = appVersion
  }

  return headers
}

/** Server-side FOR gateway headers (GraphQL / workers without an Express `req`). */
export function buildForGatewayServerHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  const serverKey = getForGatewayApiKeyFromServer()
  if (serverKey) {
    headers['X-API-KEY'] = serverKey
  }
  headers['Origin'] =
    readReactAppEnvTrimmed('REACT_APP_APP_ORIGIN_OVERRIDE') ||
    readReactAppEnvTrimmed('REACT_APP_FRONTEND_URL') ||
    'https://app.uniswap.org'
  return headers
}

export function isForGatewayUpstreamAuthOrUnavailable(status: number): boolean {
  return status === 401 || status === 403 || status === 409 || status >= 500
}

/** Transaction polling: upstream may return 404 when session is not registered yet. */
export function isForTransactionNotFoundStatus(status: number): boolean {
  return status === 404
}

export async function postToForGateway(
  pathName: string,
  body: unknown,
  req: Request,
  timeoutMs = 30_000
): Promise<ForGatewayPostResult> {
  const url = resolveForGatewayUrl(pathName)
  try {
    const res = await axios.post(url, body ?? {}, {
      headers: buildForGatewayRequestHeaders(req),
      timeout: timeoutMs,
      validateStatus: () => true,
    })
    return { status: res.status, data: res.data }
  } catch (err) {
    const axiosErr = err as AxiosError
    return {
      status: 502,
      data: {
        errorCode: 'GATEWAY_UNREACHABLE',
        message: axiosErr.message ?? 'FOR gateway request failed',
      },
    }
  }
}
