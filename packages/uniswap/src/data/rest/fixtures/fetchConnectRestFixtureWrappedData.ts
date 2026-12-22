import type { JsonValue } from '@bufbuild/protobuf'

import { CONNECT_REST_FIXTURE_ALL_NETWORKS_WORKER_SOURCE } from 'uniswap/src/data/rest/fixtures/connectRestFixtureAllNetworksWorkerSource'
import { getConnectRestFixtureBaseUrl } from 'uniswap/src/data/rest/fixtures/connectRestFixtureEnv'

type WrappedFixture = {
  _meta?: unknown
  data: JsonValue
}

type FixtureWorkerPayload =
  | { ok: 1; data: JsonValue }
  | { ok: 0; status?: number; error?: string }

const ALL_NETWORKS_FIXTURE_FILE_RE = /\.ALL_NETWORKS\.json$/i

const env = process.env as Record<string, string | undefined>

/**
 * CRA/webpack-dev-server 下用 `blob:` + `Worker` 拉同源 JSON 时，部分环境会对 blob URL 报
 * `net::ERR_CONNECTION_CLOSED`（控制台里像一长串随机字符），导致 ExploreStats 等大 ALL_NETWORKS
 * fixture 永远不 resolve，而 ProtocolStats 等同目录较小文件仍走主线程 `fetch` 正常 → 顶部有数、表格骨架。
 *
 * - **development**：默认不走 Blob Worker，直接主线程 `fetch` + `res.json()`（可能短暂卡顿）。
 * - 若要保留 Worker：设 `REACT_APP_CONNECT_REST_FIXTURE_ALL_NETWORKS_WORKER=1`（或 `true`）。
 */
function shouldParseAllNetworksFixtureInWorker(outFile: string): boolean {
  if (!ALL_NETWORKS_FIXTURE_FILE_RE.test(outFile) || typeof Worker === 'undefined') {
    return false
  }
  const forceWorker = env.REACT_APP_CONNECT_REST_FIXTURE_ALL_NETWORKS_WORKER
  if (forceWorker === '1' || forceWorker === 'true') {
    return true
  }
  if (env.NODE_ENV === 'development') {
    return false
  }
  return true
}

const ALL_NETWORKS_FIXTURE_WORKER_TIMEOUT_MS = 600_000

function parseConnectRestFixtureJsonInBlobWorker(url: string): Promise<JsonValue> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([CONNECT_REST_FIXTURE_ALL_NETWORKS_WORKER_SOURCE], {
      type: 'application/javascript',
    })
    const objectUrl = URL.createObjectURL(blob)
    let worker: Worker
    try {
      worker = new Worker(objectUrl)
    } catch (err) {
      URL.revokeObjectURL(objectUrl)
      reject(err)
      return
    }

    const done = (fn: () => void): void => {
      clearTimeout(timer)
      try {
        worker.terminate()
      } catch {
        /* ignore */
      }
      URL.revokeObjectURL(objectUrl)
      fn()
    }

    const timer = setTimeout(() => {
      done(() => {
        reject(
          new Error(
            `Connect REST fixture worker timed out after ${ALL_NETWORKS_FIXTURE_WORKER_TIMEOUT_MS}ms for ${url}`,
          ),
        )
      })
    }, ALL_NETWORKS_FIXTURE_WORKER_TIMEOUT_MS)

    worker.onmessage = (event: MessageEvent<FixtureWorkerPayload>): void => {
      const msg = event.data
      if (msg == null || typeof msg !== 'object') {
        done(() => reject(new Error(`Connect REST fixture worker: invalid payload for ${url}`)))
        return
      }
      if (msg.ok === 1 && 'data' in msg) {
        done(() => resolve(msg.data))
        return
      }
      if (msg.ok === 0) {
        const status = msg.status
        const errText = msg.error
        done(() => {
          if (typeof status === 'number') {
            reject(new Error(`Connect REST fixture HTTP ${status} for ${url}`))
          } else {
            reject(new Error(`Connect REST fixture worker: ${errText ?? 'unknown error'} (${url})`))
          }
        })
        return
      }
      done(() => reject(new Error(`Connect REST fixture worker: invalid ok flag for ${url}`)))
    }

    worker.onerror = (event: ErrorEvent): void => {
      done(() => {
        reject(
          event.error instanceof Error
            ? event.error
            : new Error(`Connect REST fixture worker onerror for ${url}`),
        )
      })
    }

    worker.postMessage(url)
  })
}

/**
 * Fetch `{ _meta?, data }` JSON from `baseUrl/outFile` (same layout as `generate-connect-rest-fixtures` output).
 */
export async function fetchConnectRestFixtureWrappedData(outFile: string): Promise<JsonValue> {
  const base = getConnectRestFixtureBaseUrl()
  const safeName = outFile.replace(/^\/+/, '')
  const url = `${base}/${safeName}`

  if (shouldParseAllNetworksFixtureInWorker(safeName)) {
    try {
      return await parseConnectRestFixtureJsonInBlobWorker(url)
    } catch {
      /* fall through to main-thread fetch */
    }
  }

  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`Connect REST fixture HTTP ${res.status} for ${url}`)
  }
  const json = (await res.json()) as WrappedFixture
  if (json == null || typeof json !== 'object' || !('data' in json)) {
    throw new Error(`Connect REST fixture missing .data: ${url}`)
  }
  return json.data
}
