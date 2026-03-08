/**
 * ConnectRPC v2 Proxy Middleware
 *
 * This middleware proxies unhandled ConnectRPC v2 requests to the production
 * Cloudflare Gateway. This allows us to gradually migrate endpoints to local
 * implementation while maintaining backward compatibility.
 *
 * Usage:
 * - If an endpoint is implemented locally (in connectrpc/index.ts), it is
 *   handled by the registered app.all('/v2/...') route and never reaches this proxy.
 * - Any other /v2/* request is forwarded to https://interface.gateway.uniswap.org/v2
 *
 * Locally handled (NOT proxied) — 10 endpoints:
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
 *
 * Proxied (forwarded to production) — any other /v2/* path, for example:
 *   - /v2/data.v1.DataApiService/SubmitReport
 *   - Any other Service/Method the production gateway exposes under /v2
 *
 * Path format: /v2/{package}.{version}.{Service}/{Method}
 */

import type { Request, Response } from 'express'
import http from 'http'
import { createProxyMiddleware } from 'http-proxy-middleware'
import { logger } from '../../utils/logger.js'

const PRODUCTION_GATEWAY_URL = 'https://interface.gateway.uniswap.org'

/**
 * Create a proxy middleware for unhandled ConnectRPC v2 endpoints
 * This should be registered AFTER all specific endpoint handlers
 *
 * This proxy handles all /v2/* requests that are not implemented locally,
 * automatically forwarding them to the production Cloudflare Gateway.
 */
export function createConnectRpcProxyMiddleware() {
  return createProxyMiddleware({
    target: PRODUCTION_GATEWAY_URL,
    changeOrigin: true,
    // Preserve the original path (e.g., /v2/...)
    pathRewrite: (path: string) => {
      // Keep the path as-is, just forward to production
      // Example: /v2/uniswap.explore.v1.ExploreStatsService/ExploreStats
      //          -> /v2/uniswap.explore.v1.ExploreStatsService/ExploreStats
      return path
    },
    // Use 'on' property for event handlers (http-proxy-middleware v3+)
    // Note: Type definitions are complex, using type assertions for callback parameters
    on: {
      proxyReq: (proxyReq: http.ClientRequest, req: Request, res: Response) => {
        // Forward all original headers
        // ConnectRPC uses specific headers like Connect-Protocol-Version, etc.
        if (process.env.NODE_ENV === 'development') {
          logger.debug('ConnectRPC proxy request', {
            service: 'connectrpc-v2',
            method: req.method,
            originalUrl: req.originalUrl,
            targetUrl: `${PRODUCTION_GATEWAY_URL}${req.originalUrl}`,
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
            'Content-Type, Authorization, X-API-Key, Connect-Protocol-Version, Connect-Timeout, Connect-Content-Encoding'
          proxyRes.headers['access-control-allow-credentials'] = 'true'
        }

        if (process.env.NODE_ENV === 'development') {
          logger.debug('ConnectRPC proxy response', {
            service: 'connectrpc-v2',
            status: proxyRes.statusCode,
            originalUrl: req.originalUrl,
            path: req.path,
          })
        }
      },
      error: (err: Error, req: Request, res: Response) => {
        logger.error('Error proxying ConnectRPC request to production', {
          service: 'connectrpc-v2',
          error: err.message,
          originalUrl: req.originalUrl,
          targetUrl: `${PRODUCTION_GATEWAY_URL}${req.originalUrl}`,
          path: req.path,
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

