import { isCloudFunctionApiPathname } from 'shared-cloud/cloudFunctionApiPrefixes'
import {
  getGraphqlHttpMountPathFromEnv,
  normalizeGraphqlHttpMountPath,
} from 'utilities/src/format/graphqlHttpMountPath'
import { trimmedNonEmptyOrUndefined } from 'utilities/src/primitives/string'
import {
  applyPagesProxyE2eResponseHeaders,
  ensurePagesProxyRequestId,
  recordPagesProxyE2eTrace,
} from 'utilities/src/e2e/recordPagesFunctionsE2eTrace'
import { isPagesFunctionsE2eRuntime } from 'utilities/src/e2e/pagesFunctionsForensics'

const DEFAULT_BACKEND_ORIGIN = 'http://127.0.0.1:4000'

function workerEnvRecord(env?: Record<string, unknown>): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {}
  if (typeof process !== 'undefined' && process.env) {
    for (const [key, value] of Object.entries(process.env)) {
      if (typeof value === 'string') {
        out[key] = value
      }
    }
  }
  if (env) {
    for (const [key, value] of Object.entries(env)) {
      if (typeof value === 'string') {
        out[key] = value
      }
    }
  }
  return out
}

export function resolveGraphqlMountPath(env?: Record<string, unknown>): string {
  return getGraphqlHttpMountPathFromEnv(workerEnvRecord(env))
}

export function isWebSocketUpgradeRequest(request: Request): boolean {
  return request.headers.get('Upgrade')?.toLowerCase() === 'websocket'
}

/** Same path as CRA `setupProxy` GraphQL WS upgrade (`graphqlHttpPath`). */
export function isGraphqlWebSocketUpgrade(request: Request, env?: Record<string, unknown>): boolean {
  if (!isWebSocketUpgradeRequest(request)) {
    return false
  }
  const pathname = normalizeGraphqlHttpMountPath(new URL(request.url).pathname)
  return pathname === resolveGraphqlMountPath(env)
}

/**
 * Same-origin backend routes used when the SPA is served from Pages (static + functions),
 * mirroring CRA `setupProxy` in development.
 */
export function shouldProxyPathnameToBackend(pathname: string): boolean {
  if (isCloudFunctionApiPathname(pathname)) {
    return false
  }
  if (pathname.startsWith('/v1/') || pathname.startsWith('/v2/')) {
    return true
  }
  if (pathname.startsWith('/web/')) {
    return true
  }
  return pathname.startsWith('/api/')
}

export function resolveBackendOrigin(env?: Record<string, unknown>): string {
  const fromEnv =
    trimmedNonEmptyOrUndefined(
      typeof env?.BACKEND_ORIGIN === 'string' ? env.BACKEND_ORIGIN : undefined,
    ) ??
    trimmedNonEmptyOrUndefined(
      typeof env?.REACT_APP_BACKEND_BASE_URL === 'string' ? env.REACT_APP_BACKEND_BASE_URL : undefined,
    ) ??
    trimmedNonEmptyOrUndefined(process.env.BACKEND_ORIGIN) ??
    trimmedNonEmptyOrUndefined(process.env.REACT_APP_BACKEND_BASE_URL)

  return (fromEnv ?? DEFAULT_BACKEND_ORIGIN).replace(/\/+$/, '')
}

function withPagesProxyE2eResponse(
  upstream: Response,
  input: {
    requestId: string
    pathname: string
    latencyMs: number
    backendOrigin: string
  },
): Response {
  if (!isPagesFunctionsE2eRuntime(workerEnvRecord())) {
    return upstream
  }
  // Cloudflare Workers: fetch Response headers are immutable — rewrap then mutate.
  // https://developers.cloudflare.com/workers/examples/alter-headers/
  // Statuses that must not carry a body: 101 / 204 / 205 / 304.
  const nullBodyStatus =
    upstream.status === 101 ||
    upstream.status === 204 ||
    upstream.status === 205 ||
    upstream.status === 304
  const outbound = new Response(nullBodyStatus ? null : upstream.body, upstream)
  applyPagesProxyE2eResponseHeaders(outbound.headers, input)
  return outbound
}

export async function proxyRequestToBackend(
  request: Request,
  env?: Record<string, unknown>,
): Promise<Response> {
  const backendOrigin = resolveBackendOrigin(env)
  const incoming = new URL(request.url)
  const pathname = incoming.pathname
  const target = new URL(`${incoming.pathname}${incoming.search}`, backendOrigin)

  const headers = new Headers(request.headers)
  headers.delete('host')
  const requestId = ensurePagesProxyRequestId(headers)
  const startedAt = Date.now()

  const init: RequestInit = {
    method: request.method,
    headers,
    redirect: 'manual',
  }

  if (request.method !== 'GET' && request.method !== 'HEAD' && request.body != null) {
    init.body = request.body
  }

  try {
    // Workers Fetch returns Cloudflare `Response` (incl. `webSocket`). Jest/ts-jest may
    // also see undici's fetch typings — cast to the Workers contract used in production.
    // https://developers.cloudflare.com/workers/languages/typescript/
    const upstream = (await fetch(target.toString(), init)) as unknown as Response
    const latencyMs = Date.now() - startedAt
    await recordPagesProxyE2eTrace({
      pathname,
      method: request.method,
      statusCode: upstream.status,
      latencyMs,
      backendOrigin,
      requestId,
      ok: upstream.status < 500,
      url: pathname,
    })
    return withPagesProxyE2eResponse(upstream, {
      requestId,
      pathname,
      latencyMs,
      backendOrigin,
    })
  } catch (error) {
    const latencyMs = Date.now() - startedAt
    const errorMessage = error instanceof Error ? error.message : String(error)
    await recordPagesProxyE2eTrace({
      pathname,
      method: request.method,
      statusCode: 502,
      latencyMs,
      backendOrigin,
      requestId,
      ok: false,
      errorMessage,
      url: pathname,
    })
    return new Response(errorMessage, { status: 502, statusText: 'Bad Gateway' })
  }
}

function relayWebSockets(client: WebSocket, upstream: WebSocket): void {
  const forward = (from: WebSocket, to: WebSocket) => {
    from.addEventListener('message', (event) => {
      try {
        to.send(event.data)
      } catch {
        // Peer may already be closed.
      }
    })
    from.addEventListener('close', (event) => {
      try {
        to.close(event.code, event.reason)
      } catch {
        // Peer may already be closed.
      }
    })
    from.addEventListener('error', () => {
      try {
        to.close()
      } catch {
        // Peer may already be closed.
      }
    })
  }

  forward(client, upstream)
  forward(upstream, client)
}

/**
 * Proxy browser `Upgrade: websocket` on the GraphQL mount path to the Node backend
 * (graphql-ws), matching CRA `setupProxy.graphqlWsUpgrade` + craco `upgrade` listener.
 */
export async function proxyWebSocketToBackend(
  request: Request,
  env?: Record<string, unknown>,
): Promise<Response> {
  if (!isGraphqlWebSocketUpgrade(request, env)) {
    return new Response('Expected GraphQL WebSocket upgrade', { status: 426 })
  }

  const backendOrigin = resolveBackendOrigin(env)
  const incoming = new URL(request.url)
  const backendHttpUrl = new URL(`${incoming.pathname}${incoming.search}`, backendOrigin)

  const headers = new Headers(request.headers)
  headers.set('Host', new URL(backendOrigin).host)
  headers.delete('cf-connecting-ip')
  const requestId = ensurePagesProxyRequestId(headers)
  const startedAt = Date.now()

  let backendResponse: Response
  try {
    backendResponse = (await fetch(backendHttpUrl.toString(), {
      headers,
    })) as unknown as Response
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await recordPagesProxyE2eTrace({
      pathname: incoming.pathname,
      method: 'GET',
      statusCode: 502,
      latencyMs: Date.now() - startedAt,
      backendOrigin,
      requestId,
      ok: false,
      errorMessage: message,
      url: incoming.pathname,
    })
    return new Response(`Upstream WebSocket fetch failed: ${message}`, { status: 502 })
  }

  const upstreamWebSocket = backendResponse.webSocket
  if (!upstreamWebSocket) {
    await recordPagesProxyE2eTrace({
      pathname: incoming.pathname,
      method: 'GET',
      statusCode: 502,
      latencyMs: Date.now() - startedAt,
      backendOrigin,
      requestId,
      ok: false,
      errorMessage: 'Upstream did not accept WebSocket upgrade',
      url: incoming.pathname,
    })
    return new Response('Upstream did not accept WebSocket upgrade', { status: 502 })
  }

  const pair = new WebSocketPair()
  const client = pair[0]
  const server = pair[1]

  server.accept()
  upstreamWebSocket.accept()
  relayWebSockets(server, upstreamWebSocket)

  await recordPagesProxyE2eTrace({
    pathname: incoming.pathname,
    method: 'GET',
    statusCode: 101,
    latencyMs: Date.now() - startedAt,
    backendOrigin,
    requestId,
    ok: true,
    url: incoming.pathname,
  })

  return new Response(null, {
    status: 101,
    webSocket: client,
  })
}
