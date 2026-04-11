/**
 * DataApiService SubmitReport — 手写路由（非 generate-connectrpc-endpoints 扫描范围）。
 * 前端 `packages/uniswap/src/data/apiClients/dataApi/DataApiClient.ts` 使用 Axios POST
 * `{ chainId, address, event, details }` 到 `…/v2/data.v1.DataApiService/SubmitReport`，
 * 与 Connect `query.message` 无关；必须在 `registerConnectRpcEndpoints` 的 /v2 代理之前注册。
 */
import type { Application, Request, Response } from 'express'
import { getLogger } from '../../utils/logger.js'

const PATH = '/v2/data.v1.DataApiService/SubmitReport'

const ETH_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/

function setNoCacheHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
  res.setHeader('Pragma', 'no-cache')
  res.setHeader('Expires', '0')
}

function parseJsonBody(req: Request): Record<string, unknown> | null {
  const b = req.body
  if (b && typeof b === 'object' && !Array.isArray(b)) {
    return b as Record<string, unknown>
  }
  if (typeof b === 'string') {
    try {
      const p = JSON.parse(b) as unknown
      if (p && typeof p === 'object' && !Array.isArray(p)) {
        return p as Record<string, unknown>
      }
    } catch {
      return null
    }
  }
  return null
}

/**
 * 本地接受代币举报请求并返回 success（不落库；避免未命中路由时走网关代理）。
 */
export function registerDataApiSubmitReportRoute(app: Application): void {
  app.all(PATH, async (req: Request, res: Response) => {
    try {
      if (req.method === 'OPTIONS') {
        res.status(204).end()
        return
      }

      const body = parseJsonBody(req)
      if (!body) {
        res.status(400).json({ code: 'INVALID_ARGUMENT', message: 'JSON body required' })
        return
      }

      const chainId = body.chainId
      const address = body.address
      if (typeof chainId !== 'number' || !Number.isFinite(chainId) || chainId < 0) {
        res.status(400).json({ code: 'INVALID_ARGUMENT', message: 'chainId must be a non-negative finite number' })
        return
      }
      if (typeof address !== 'string' || !ETH_ADDRESS_RE.test(address.trim())) {
        res.status(400).json({ code: 'INVALID_ARGUMENT', message: 'address must be a 0x-prefixed 20-byte hex string' })
        return
      }

      const event = body.event
      const details = body.details
      getLogger().info('DataApi SubmitReport (local accept)', {
        chainId,
        address: address.trim(),
        event: typeof event === 'string' ? event : undefined,
        details: typeof details === 'string' ? details.slice(0, 200) : undefined,
      })

      res.setHeader('Content-Type', 'application/json')
      setNoCacheHeaders(res)
      res.json({ success: true })
    } catch (error: unknown) {
      getLogger().error('DataApi SubmitReport error', {
        error: error instanceof Error ? error.message : String(error),
      })
      if (!res.headersSent) {
        res.status(500).json({
          code: 'INTERNAL',
          message: error instanceof Error ? error.message : 'Internal server error',
        })
      }
    }
  })

  getLogger().info('DataApiService SubmitReport registered at ' + PATH)
}
