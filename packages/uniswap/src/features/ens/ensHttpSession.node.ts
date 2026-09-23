import type { RequestOptions } from 'http'
import http from 'http'
import https from 'https'
import type { EnsHttpFetch, EnsHttpSession } from 'uniswap/src/features/ens/ensHttpSession'
import { disableNodeHttpGlobalAgentKeepAlive } from 'uniswap/src/features/providers/nodeHttpGlobalAgent.node'

function toUrl(input: RequestInfo | URL): URL {
  if (input instanceof URL) {
    return input
  }
  if (typeof input === 'string') {
    return new URL(input)
  }
  return new URL(input.url)
}

/**
 * Node-only ENS HTTP session (`http`/`https` agents, `keepAlive: false`, {@link http.Agent.destroy}).
 * Not imported by web/RN platform entrypoints — only Node scripts / explicit Jest paths.
 */
export function createEnsHttpSession(timeoutMs: number): EnsHttpSession {
  disableNodeHttpGlobalAgentKeepAlive()
  const httpAgent = new http.Agent({
    keepAlive: false,
    maxSockets: 8,
    timeout: timeoutMs,
  })
  const httpsAgent = new https.Agent({
    keepAlive: false,
    maxSockets: 8,
    timeout: timeoutMs,
  })

  const active = new Set<http.ClientRequest>()

  const fetchImpl: EnsHttpFetch = async (input, init = {}) => {
    const url = toUrl(input)
    const isHttps = url.protocol === 'https:'
    const lib = isHttps ? https : http
    const agent = isHttps ? httpsAgent : httpAgent
    const method = (init.method ?? 'GET').toUpperCase()
    const headers: Record<string, string> = {}
    for (const [key, value] of new Headers(init.headers).entries()) {
      headers[key] = value
    }

    const body =
      init.body === undefined || init.body === null
        ? undefined
        : typeof init.body === 'string' || Buffer.isBuffer(init.body)
        ? init.body
        : Buffer.from(await new Response(init.body).arrayBuffer())

    return await new Promise<Response>((resolve, reject) => {
      if (init.signal?.aborted) {
        reject(new DOMException('Aborted', 'AbortError'))
        return
      }

      const options: RequestOptions = {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method,
        headers,
        agent,
        timeout: timeoutMs,
      }

      const req = lib.request(options, (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => {
          chunks.push(chunk)
        })
        res.on('end', () => {
          active.delete(req)
          const buf = Buffer.concat(chunks)
          const responseHeaders = new Headers()
          for (const [key, value] of Object.entries(res.headers)) {
            if (value === undefined) {
              continue
            }
            if (Array.isArray(value)) {
              for (const item of value) {
                responseHeaders.append(key, item)
              }
            } else {
              responseHeaders.set(key, value)
            }
          }
          resolve(
            new Response(buf, {
              status: res.statusCode ?? 0,
              statusText: res.statusMessage,
              headers: responseHeaders,
            }),
          )
        })
        res.on('error', (error) => {
          active.delete(req)
          reject(error)
        })
      })

      active.add(req)

      const onAbort = (): void => {
        req.destroy(new DOMException('Aborted', 'AbortError'))
      }
      init.signal?.addEventListener('abort', onAbort, { once: true })

      req.on('timeout', () => {
        req.destroy(new Error(`ENS HTTP timed out after ${timeoutMs}ms (${url.origin})`))
      })
      req.on('error', (error) => {
        active.delete(req)
        init.signal?.removeEventListener('abort', onAbort)
        if (init.signal?.aborted) {
          reject(new DOMException('Aborted', 'AbortError'))
          return
        }
        reject(error)
      })
      req.on('close', () => {
        active.delete(req)
        init.signal?.removeEventListener('abort', onAbort)
      })

      if (body !== undefined) {
        req.write(body)
      }
      req.end()
    })
  }

  return {
    fetch: fetchImpl,
    dispose: (): void => {
      for (const req of active) {
        req.destroy()
      }
      active.clear()
      httpAgent.destroy()
      httpsAgent.destroy()
    },
  }
}

export type { EnsHttpFetch, EnsHttpSession }
