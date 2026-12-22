/**
 * ConnectRPC v2 Proxy Middleware
 *
 * This middleware proxies unhandled ConnectRPC v2 requests to the production
 * Cloudflare Gateway. This allows us to gradually migrate endpoints to local
 * implementation while maintaining backward compatibility.
 *
 * Usage:
 * - If an endpoint is implemented locally (in connectrpc/index.ts), it is
 *   handled by the registered app.all('/v2/...') route and never reaches this catch-all.
 * - Unregistered /v2/* requests fail closed with 404 by default (`CONNECT_RPC_PROXY_UNREGISTERED_TO_OFFICIAL=0`).
 * - Set `CONNECT_RPC_PROXY_UNREGISTERED_TO_OFFICIAL=1` to forward unregistered paths to
 *   {@link resolveConnectRpcProductionGatewayUrl} (comparison only; localhost Origin may get 409).
 *
 * Locally handled (NOT proxied) — 10 ConnectRPC 实现 + EmbeddedWallet 显式转发 + 1 Data API POST:
 *   1. /v2/uniswap.explore.v1.ExploreStatsService/ExploreStats
 *   2. /v2/uniswap.explore.v1.ExploreStatsService/TokenRankings
 *   3. /v2/uniswap.explore.v1.ExploreStatsService/ProtocolStats
 *   4. /v2/pools.v1.PoolsService/GetPair
 *   5. /v2/pools.v1.PoolsService/ListPools
 *   6. /v2/pools.v1.PoolsService/GetRewards
 *   7. /v2/pools.v1.PoolsService/GetPosition
 *   8. /v2/pools.v1.PoolsService/ListPositions
 *   9. /v2/search.v1.SearchService/SearchTokens
 *  10. /v2/conversionproxy.v1.ConversionProxyService/Proxy
 *  11. /v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/:method — Unary 透明转发上游（默认 `{CONNECT_RPC_PRODUCTION_GATEWAY_URL}/v2`，可设 EMBEDDED_WALLET_CONNECT_UPSTREAM_BASE）
 *  12. /v2/data.v1.DataApiService/SubmitReport (JSON body; registered in index.ts before this proxy)
 *  13. /v2/uniswap.liquidity.v2.LiquidityService/HookList
 *
 * Proxied (forwarded to production) — any other /v2/* path, for example:
 *   - Any other Service/Method the production gateway exposes under /v2
 *
 * Path format: /v2/{package}.{version}.{Service}/{Method}
 */

import type { Request, Response } from 'express'
import http from 'http'
import { createProxyMiddleware } from 'http-proxy-middleware'
import { ConnectProxyE2eIssueCode } from 'utilities/src/e2e/backendHttpForensics.js'
import { isPlaywrightE2eRuntime } from 'utilities/src/e2e/runDiaryPath.js'
import {
  emitBackendHttpE2eTrace,
  resolveBackendE2eCorrelationId,
  resolveBackendE2eRequestId,
} from '../../e2e/backendProcessE2eTrace.js'
import { getLogger } from '../../utils/logger.js'

const connectProxyE2eStartedAt = new WeakMap<object, number>()

/**
 * 未命中本地 `app.all('/v2/...')` 时转发的上游 base（scheme://host，无路径）。
 * - 默认：`CONNECT_RPC_PRODUCTION_GATEWAY_URL` 或 `https://interface.gateway.uniswap.org`
 * - **Jest（`NODE_ENV=test`）**：默认改为 `CONNECT_RPC_TEST_PROXY_UPSTREAM`（缺省 `http://127.0.0.1:9`），避免误连生产；
 *   若确需测真实网关转发，设 `CONNECT_RPC_PROXY_ALLOW_PRODUCTION_IN_TEST=1`。
 *
 * 使用 `router` 在**每次**代理请求时解析，便于测试中 `beforeAll` 改 env；与 `config.connectRpcProxy` 单次快照解耦。
 */
export function resolveConnectRpcProductionGatewayUrl(): string {
  if (process.env.NODE_ENV === 'test') {
    const allowProd =
      process.env.CONNECT_RPC_PROXY_ALLOW_PRODUCTION_IN_TEST === '1' ||
      process.env.CONNECT_RPC_PROXY_ALLOW_PRODUCTION_IN_TEST === 'true'
    if (!allowProd) {
      const testUpstream = (process.env.CONNECT_RPC_TEST_PROXY_UPSTREAM || 'http://127.0.0.1:9').trim()
      return testUpstream.replace(/\/$/, '')
    }
  }
  const raw = (process.env.CONNECT_RPC_PRODUCTION_GATEWAY_URL || '').trim()
  const base = raw || 'https://interface.gateway.uniswap.org'
  return base.replace(/\/$/, '')
}

function emitConnectProxyE2e(
  req: Request,
  input: { status: number; code: string; message: string },
): void {
  if (!isPlaywrightE2eRuntime()) {
    return
  }
  try {
    const startedAt = connectProxyE2eStartedAt.get(req) ?? Date.now()
    const headers = req.headers as Record<string, string | string[] | undefined>
    const requestId = resolveBackendE2eRequestId(headers, `connect_proxy_${Date.now()}`)
    const correlationId = resolveBackendE2eCorrelationId(headers)
    emitBackendHttpE2eTrace({
      method: req.method,
      url: req.originalUrl || req.url || '/v2',
      status: input.status,
      durationMs: Date.now() - startedAt,
      code: input.code,
      message: input.message,
      requestId,
      ...(correlationId ? { correlationId } : {}),
      severity: input.status >= 500 ? 'error' : 'warn',
      spanName: 'ConnectRPC proxy hop',
      spanOp: 'connect.proxy',
    })
  } catch {
    // Best-effort diary only.
  }
}

/**
 * When false (default), unregistered /v2/* routes fail closed with 404 instead of hitting
 * `interface.gateway.uniswap.org` (localhost Origin → 409 ACCESS_DENIED).
 * Set CONNECT_RPC_PROXY_UNREGISTERED_TO_OFFICIAL=1 only for byte-level comparison against production.
 */
export function shouldProxyUnregisteredConnectRpcToOfficial(): boolean {
  return (
    process.env.CONNECT_RPC_PROXY_UNREGISTERED_TO_OFFICIAL === '1' ||
    process.env.CONNECT_RPC_PROXY_UNREGISTERED_TO_OFFICIAL === 'true'
  )
}

/**
 * Fail-closed handler for ConnectRPC paths with no local implementation.
 */
export function createUnregisteredConnectRpcFailClosedMiddleware() {
  return (req: Request, res: Response): void => {
    const path = req.originalUrl || req.url || '/v2'
    if (process.env.NODE_ENV === 'development') {
      getLogger().debug('ConnectRPC unregistered endpoint (local fail-closed)', {
        service: 'connectrpc-v2',
        method: req.method,
        path,
      })
    }
    res.status(404).json({
      code: 'UNIMPLEMENTED',
      message: `ConnectRPC endpoint not implemented locally: ${path}`,
      service: 'connectrpc-v2',
      hint: 'Set CONNECT_RPC_PROXY_UNREGISTERED_TO_OFFICIAL=1 to forward unregistered /v2/* to the production gateway (comparison only).',
    })
  }
}

/**
 * Catch-all for unhandled /v2/*: fail-closed locally by default, or proxy when opt-in env is set.
 */
export function createConnectRpcCatchAllMiddleware():
  | ReturnType<typeof createConnectRpcProxyMiddleware>
  | ReturnType<typeof createUnregisteredConnectRpcFailClosedMiddleware> {
  if (shouldProxyUnregisteredConnectRpcToOfficial()) {
    return createConnectRpcProxyMiddleware()
  }
  return createUnregisteredConnectRpcFailClosedMiddleware()
}

/**
 * Create a proxy middleware for unhandled ConnectRPC v2 endpoints
 * This should be registered AFTER all specific endpoint handlers
 *
 * This proxy handles all /v2/* requests that are not implemented locally,
 * automatically forwarding them to the production Cloudflare Gateway.
 */
export function createConnectRpcProxyMiddleware() {
  /** 在注册时解析一次；Jest 须在首次 `import`/`registerConnectRpcEndpoints` 之前设好 `NODE_ENV` / env。 */
  const target = resolveConnectRpcProductionGatewayUrl()
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    // Express mounts this middleware at app.use('/v2', ...), so pathRewrite receives req.url
    // *without* the /v2 prefix (e.g. /uniswap.explore.v1.ExploreStatsService/ExploreStats).
    // The production gateway expects the full ConnectRPC path /v2/{package}.{v}.{Service}/{Method},
    // matching the frontend transport baseUrl + RPC path (packages/uniswap/src/data/rest/base.ts).
    pathRewrite: (path: string) => {
      const p = path.startsWith('/') ? path : `/${path}`
      if (p.startsWith('/v2')) {
        return p
      }
      if (p === '/' || p === '') {
        return '/v2'
      }
      return `/v2${p}`
    },
    // Use 'on' property for event handlers (http-proxy-middleware v3+)
    // Note: Type definitions are complex, using type assertions for callback parameters
    on: {
      proxyReq: (_proxyReq: http.ClientRequest, req: Request, _res: Response) => {
        connectProxyE2eStartedAt.set(req, Date.now())
        // Forward all original headers
        // ConnectRPC uses specific headers like Connect-Protocol-Version, etc.
        if (process.env.NODE_ENV === 'development') {
          const base = resolveConnectRpcProductionGatewayUrl()
          getLogger().debug('ConnectRPC proxy request', {
            service: 'connectrpc-v2',
            method: req.method,
            originalUrl: req.originalUrl,
            targetUrl: `${base}${req.originalUrl}`,
            path: req.path,
          })
        }
      },
      proxyRes: (proxyRes: http.IncomingMessage, req: Request) => {
        // Set CORS headers for proxied responses
        // Consistent with Cloudflare Gateway proxy headers
        if (proxyRes.headers) {
          proxyRes.headers['access-control-allow-origin'] = '*'
          proxyRes.headers['access-control-allow-methods'] = 'GET, POST, PUT, DELETE, OPTIONS'
          proxyRes.headers['access-control-allow-headers'] =
            'Content-Type, Authorization, X-API-Key, Connect-Protocol-Version, Connect-Timeout, Connect-Timeout-Ms, Connect-Content-Encoding'
          proxyRes.headers['access-control-allow-credentials'] = 'true'
        }

        const status = proxyRes.statusCode ?? 0
        emitConnectProxyE2e(req, {
          status,
          code:
            status >= 500
              ? ConnectProxyE2eIssueCode.HopFailed
              : ConnectProxyE2eIssueCode.HopCompleted,
          message:
            status >= 500
              ? `ConnectRPC proxy hop failed status=${status}`
              : `ConnectRPC proxy hop status=${status}`,
        })

        if (process.env.NODE_ENV === 'development') {
          getLogger().debug('ConnectRPC proxy response', {
            service: 'connectrpc-v2',
            status: proxyRes.statusCode,
            originalUrl: req.originalUrl,
            path: req.path,
          })
        }
      },
      error: (err: Error, req: Request, res: Response) => {
        getLogger().error('Error proxying ConnectRPC request to production', {
          service: 'connectrpc-v2',
          error: err.message,
          originalUrl: req.originalUrl,
          targetUrl: `${resolveConnectRpcProductionGatewayUrl()}${req.originalUrl}`,
          path: req.path,
        })
        emitConnectProxyE2e(req, {
          status: 500,
          code: ConnectProxyE2eIssueCode.Error,
          message: err.message || 'Failed to proxy ConnectRPC request',
        })
        if (!res.headersSent) {
          res.status(500).json({
            code: 'PROXY_ERROR',
            message: 'Failed to proxy ConnectRPC request to production gateway',
            service: 'connectrpc-v2',
          })
        }
      },
    } as Parameters<typeof createProxyMiddleware>[0]['on'],
  })
}
