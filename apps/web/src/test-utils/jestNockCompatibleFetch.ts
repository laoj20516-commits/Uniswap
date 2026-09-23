/**
 * Apollo `HttpLink` 使用 `globalThis.fetch`。Node 18+ 自带的 undici `fetch` 不经过 nock 所 patch 的 `http(s)`，
 * 导致 `jestLocalhostApiNocks` 对 GraphQL / RPC 的桩不生效。本模块用 Node 原生 `http`/`https` 实现最小 `fetch`，
 * 仅覆盖 Jest 里 HttpLink 常见路径（POST + UTF-8 文本 body）。
 */
import http from 'node:http'
import https from 'node:https'
import { URL } from 'node:url'

function normalizeHeaders(h?: HeadersInit): Record<string, string> | undefined {
  if (!h) {
    return undefined
  }
  if (typeof Headers !== 'undefined' && h instanceof Headers) {
    return Object.fromEntries(h.entries())
  }
  return h as Record<string, string>
}

let jestNockCompatibleFetchImpl: typeof fetch | undefined

export function installJestNockCompatibleFetch(): void {
  jestNockCompatibleFetchImpl = createJestNockCompatibleFetchImpl()
  assignFetchImplementationEverywhere(jestNockCompatibleFetchImpl)
}

/** Re-bind after `nock.restore()` in `afterEach` so wasm / `.riv` fetches stay on the nock graph. */
export function reapplyJestNockCompatibleFetchBindings(): void {
  if (!jestNockCompatibleFetchImpl) {
    installJestNockCompatibleFetch()
    return
  }
  assignFetchImplementationEverywhere(jestNockCompatibleFetchImpl)
}

export function assignFetchImplementationEverywhere(fetchImpl: typeof fetch): void {
  globalThis.fetch = fetchImpl
  if (typeof window !== 'undefined') {
    window.fetch = fetchImpl
  }
}

function createJestNockCompatibleFetchImpl(): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlString =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : typeof Request !== 'undefined' && input instanceof Request
            ? input.url
            : String(input)

    const u = new URL(urlString, 'http://localhost')
    const method = init?.method ?? 'GET'
    const headers = normalizeHeaders(init?.headers)
    let body: Buffer | string | undefined
    if (init?.body != null) {
      if (typeof init.body === 'string') {
        body = init.body
      } else if (init.body instanceof URLSearchParams) {
        body = init.body.toString()
      } else if (init.body instanceof ArrayBuffer) {
        body = Buffer.from(init.body)
      } else if (ArrayBuffer.isView(init.body)) {
        const v = init.body as NodeJS.ArrayBufferView
        body = Buffer.from(v.buffer, v.byteOffset, v.byteLength)
      } else {
        body = String(init.body)
      }
    }

    const { statusCode, resHeaders, bodyBuffer } = await new Promise<{
      statusCode: number
      resHeaders: http.IncomingHttpHeaders
      bodyBuffer: Buffer
    }>((resolve, reject) => {
      const lib = u.protocol === 'https:' ? https : http
      const req = lib.request(
        u,
        {
          method,
          headers,
        },
        (res) => {
          const chunks: Buffer[] = []
          res.on('data', (c: Buffer) => chunks.push(c))
          res.on('end', () => {
            resolve({
              statusCode: res.statusCode ?? 500,
              resHeaders: res.headers,
              bodyBuffer: Buffer.concat(chunks),
            })
          })
        },
      )
      req.on('error', reject)
      if (body !== undefined) {
        req.write(body)
      }
      req.end()
    })

    return new Response(new Uint8Array(bodyBuffer), {
      status: statusCode,
      headers: resHeaders as HeadersInit,
    })
  }) as typeof fetch
}
