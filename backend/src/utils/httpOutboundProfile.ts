/**
 * Axios 出站请求耗时 profiling（与 GraphQL 字段 profiling 互补：覆盖 REST/子图 HTTP 等 axios 调用）。
 *
 * 开启：`HTTP_OUTBOUND_PROFILE=1` 或 `true`
 * 仅记录耗时 ≥ `HTTP_OUTBOUND_PROFILE_SLOW_MS`（默认 100ms）。
 */

import axios from 'axios'
import { getLogger } from './logger.js'

const logger = getLogger()

let installed = false

function enabled(): boolean {
  return process.env.HTTP_OUTBOUND_PROFILE === '1' || process.env.HTTP_OUTBOUND_PROFILE === 'true'
}

function slowMs(): number {
  const n = Number.parseInt(String(process.env.HTTP_OUTBOUND_PROFILE_SLOW_MS ?? '100'), 10)
  return Number.isFinite(n) && n >= 0 ? n : 100
}

type AxiosConfigMeta = { metadataOutboundStart?: number }

/**
 * 在进程内对默认 `axios` 实例安装拦截器（幂等）。
 */
export function installHttpOutboundProfiling(): void {
  if (!enabled() || installed) {
    return
  }
  installed = true

  axios.interceptors.request.use((config) => {
    (config as AxiosConfigMeta).metadataOutboundStart = Date.now()
    return config
  })

  axios.interceptors.response.use(
    (response) => {
      const start = (response.config as AxiosConfigMeta).metadataOutboundStart
      if (start != null) {
        const ms = Date.now() - start
        if (ms >= slowMs()) {
          const url = response.config.url
          const base = response.config.baseURL ?? ''
          logger.info('HTTP outbound (axios)', {
            method: (response.config.method ?? 'get').toUpperCase(),
            url: typeof url === 'string' && url.startsWith('http') ? url : `${base}${url ?? ''}`,
            status: response.status,
            durationMs: ms,
          })
        }
      }
      return response
    },
    (error) => {
      const cfg = error.config as AxiosConfigMeta | undefined
      const start = cfg?.metadataOutboundStart
      if (start != null) {
        const ms = Date.now() - start
        logger.warn('HTTP outbound (axios) error', {
          method: (error.config?.method ?? 'get').toString().toUpperCase(),
          url: error.config?.url,
          durationMs: ms,
          message: error instanceof Error ? error.message : String(error),
        })
      }
      return Promise.reject(error)
    },
  )

  logger.info('[http-outbound-profile] axios interceptors installed')
}
