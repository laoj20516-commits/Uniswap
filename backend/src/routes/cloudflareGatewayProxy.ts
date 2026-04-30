/**
 * Cloudflare Gateway Proxy Middleware
 *
 * Generic proxy for all Cloudflare Gateway services (*.gateway.uniswap.org)
 * and Cloudflare Pages Functions (/api/image).
 *
 * Supported services:
 * - /api/image -> Cloudflare Pages Functions (Token/Pool OG 图，与前端一致)
 * - /api/scantastic -> https://scantastic.interface.gateway.uniswap.org/v2/scantastic
 * - /api/for -> https://for.interface.gateway.uniswap.org/v2/FOR.v1.FORService
 * - /api/metrics -> https://metrics.interface.gateway.uniswap.org/v1/amplitude-proxy
 * - /api/gating -> https://gating.interface.gateway.uniswap.org/v1/statsig-proxy
 * - Any other /api/{service} -> https://{service}.interface.gateway.uniswap.org
 */

import type { Request, Response } from 'express'
import http from 'http'
import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware'
import { getLogger } from '../utils/logger.js'
import { formatUpstreamProxyError } from '../utils/proxyUpstreamError.js'

// Cloudflare Pages / app URL（/api/image Functions 部署于此）
const IMAGE_OG_TARGET =
  process.env.IMAGE_OG_TARGET_URL ||
  process.env.REACT_APP_DOMAIN ||
  process.env.DOMAIN ||
  'https://app.uniswap.org'

// Service-specific configurations
const SERVICE_CONFIGS: Record<string, { baseUrl: string; pathPrefix?: string; pathRewrite?: (path: string) => string; customHeaders?: Record<string, string> }> = {
  // Token/Pool OG 图：代理到 Cloudflare Pages Functions（与前端部署一致）
  image: {
    baseUrl: IMAGE_OG_TARGET,
    pathPrefix: '',
    pathRewrite: (path: string) => path, // 原样转发 /api/image/tokens/...、/api/image/pools/...
  },
  unitags: {
    baseUrl: 'https://unitags.interface.gateway.uniswap.org',
    pathPrefix: '/v2/unitags',
    // Unitags requires specific headers
    customHeaders: {
      'x-uni-sig': '', // Will be forwarded from original request
    },
  },
  scantastic: {
    baseUrl: 'https://scantastic.interface.gateway.uniswap.org',
    pathPrefix: '/v2/scantastic',
  },
  for: {
    baseUrl: 'https://for.interface.gateway.uniswap.org',
    pathPrefix: '/v2/FOR.v1.FORService',
  },
  metrics: {
    baseUrl: 'https://metrics.interface.gateway.uniswap.org',
    pathPrefix: '/v1/amplitude-proxy',
  },
  gating: {
    baseUrl: 'https://gating.interface.gateway.uniswap.org',
    pathPrefix: '/v1/statsig-proxy',
  },
  // WalletConnect Pulse Analytics proxy
  'walletconnect-pulse': {
    baseUrl: 'https://pulse.walletconnect.org',
    pathPrefix: '', // No prefix, forward path as-is
  },
}

/** 已由独立 Express 路由注册的 /api/{name}，勿走 createCloudflareGatewayProxy 自动代理 */
const DEDICATED_CLOUDFLARE_GATEWAY_SERVICES: readonly string[] = [
  'trading',
  'image-proxy',
  'token-logo',
  'quote',
  'proxy',
  'unitags',
  'scantastic',
  'for',
  'metrics',
  'gating',
  'walletconnect-pulse',
]

/**
 * 上游 HTTP 根 URL（与 SERVICE_CONFIGS 一致；未知服务回退 `{name}.interface.gateway.uniswap.org`）。
 * 导出供单测锁定路由契约。
 */
export function getCloudflareGatewayServiceBaseUrl(serviceName: string): string {
  const config = SERVICE_CONFIGS[serviceName]
  return config?.baseUrl || `https://${serviceName}.interface.gateway.uniswap.org`
}

/**
 * 将浏览器侧 `/api/{service}/...` 转为发往 Gateway / Pages 的 path（含各服务 pathPrefix）。
 */
export function rewriteCloudflareGatewayTargetPath(serviceName: string, path: string): string {
  const config = SERVICE_CONFIGS[serviceName]
  const pathPrefix = config?.pathPrefix ?? ''
  if (config?.pathRewrite) {
    return config.pathRewrite(path)
  }
  const newPath = path.replace(`/api/${serviceName}`, '')
  if (pathPrefix) {
    return `${pathPrefix}${newPath}`
  }
  return newPath || '/'
}

export function isDedicatedCloudflareGatewayApiService(serviceName: string): boolean {
  return DEDICATED_CLOUDFLARE_GATEWAY_SERVICES.includes(serviceName)
}

/**
 * Create proxy middleware for a specific service
 */
function createServiceProxy(serviceName: string) {
  const baseUrl = getCloudflareGatewayServiceBaseUrl(serviceName)
  const serviceConfig = SERVICE_CONFIGS[serviceName]

  return createProxyMiddleware({
    target: baseUrl,
    changeOrigin: true,
    pathRewrite: (path: string) => rewriteCloudflareGatewayTargetPath(serviceName, path),
    on: {
      proxyReq: (proxyReq: http.ClientRequest, req: Request, _res: Response) => {
        // express.json() (global in index.ts) consumes the stream; without this, upstream gets an empty body
        // (e.g. FOR POST /Quote → 500). See http-proxy-middleware `fixRequestBody`.
        fixRequestBody(proxyReq, req)

        // Forward all original headers
        // For services with custom headers, ensure they are forwarded
        if (serviceConfig?.customHeaders) {
          Object.entries(serviceConfig.customHeaders).forEach(([key, value]) => {
            // If value is empty, forward from original request
            if (!value && req.headers[key.toLowerCase()]) {
              proxyReq.setHeader(key, req.headers[key.toLowerCase()] as string)
            } else if (value) {
              proxyReq.setHeader(key, value as string)
            }
          })
        }

        if (process.env.NODE_ENV === 'development') {
          getLogger().debug('Cloudflare Gateway proxy request', {
            service: serviceName,
            method: req.method,
            originalUrl: req.originalUrl,
            targetUrl: `${baseUrl}${proxyReq.path}`,
          })
        }
        return undefined
      },
      proxyRes: (proxyRes: http.IncomingMessage, req: Request) => {
        // Set CORS headers for proxied responses
        if (proxyRes.headers) {
          proxyRes.headers['access-control-allow-origin'] = '*'
          proxyRes.headers['access-control-allow-methods'] = 'GET, POST, PUT, DELETE, OPTIONS'
          // Unitags requires specific CORS headers
          const corsHeaders = serviceName === 'unitags'
            ? 'Content-Type, Authorization, x-uni-sig, X-API-Key'
            : 'Content-Type, Authorization, X-API-Key, Connect-Protocol-Version, Connect-Timeout, Connect-Timeout-Ms, Connect-Content-Encoding'
          proxyRes.headers['access-control-allow-headers'] = corsHeaders
          proxyRes.headers['access-control-allow-credentials'] = 'true'
        }

        if (process.env.NODE_ENV === 'development') {
          getLogger().debug('Cloudflare Gateway proxy response', {
            service: serviceName,
            status: proxyRes.statusCode,
            originalUrl: req.originalUrl,
          })
        }
        return undefined
      },
      error: (err: Error, req: Request, res: Response) => {
        getLogger().error('Error proxying Cloudflare Gateway request', {
          service: serviceName,
          error: err.message,
          originalUrl: req.originalUrl,
        })
        if (!res.headersSent) {
          return res.status(500).json({
            code: 'PROXY_ERROR',
            message: `Failed to proxy request to ${serviceName} service`,
            service: serviceName,
          })
        }
        return undefined
      },
    } as Parameters<typeof createProxyMiddleware>[0]['on'],
  })
}

/**
 * Generic Cloudflare Gateway proxy middleware
 * Automatically routes requests to the appropriate service based on the path
 *
 * This middleware handles all /api/{service} requests that don't have
 * dedicated handlers, automatically proxying them to the corresponding
 * Cloudflare Gateway service.
 */
export function createCloudflareGatewayProxy() {
  return (req: Request, res: Response, next: () => void) => {
    // Extract service name from path: /api/{serviceName}/...
    const pathMatch = req.path.match(/^\/api\/([^/]+)/)
    if (!pathMatch) {
      return next() // Not a service path, continue to next middleware
    }

    const serviceName = pathMatch[1]

    if (isDedicatedCloudflareGatewayApiService(serviceName)) {
      return next() // Service already has dedicated handler
    }

    // Create and use proxy for this service dynamically
    // This allows any new service to be automatically proxied
    try {
      const proxy = createServiceProxy(serviceName)
      // Execute the proxy middleware
      proxy(req, res, (err?: any) => {
        if (err) {
          const upstream = formatUpstreamProxyError(err)
          getLogger().error('Cloudflare Gateway proxy middleware error', {
            service: serviceName,
            targetBaseUrl: getCloudflareGatewayServiceBaseUrl(serviceName),
            path: req.path,
            upstream,
          })
          if (!res.headersSent) {
            const body: Record<string, unknown> = {
              code: 'PROXY_ERROR',
              message: `Failed to proxy request to ${serviceName} service`,
              service: serviceName,
            }
            if (process.env.NODE_ENV === 'development') {
              body.upstream = upstream
            }
            return res.status(500).json(body)
          }
          return undefined
        }
        return next()
      })
    } catch (error) {
      getLogger().error('Failed to create Cloudflare Gateway proxy', {
        service: serviceName,
        error: error instanceof Error ? error.message : String(error),
        path: req.path,
      })
      if (!res.headersSent) {
        return res.status(500).json({
          code: 'PROXY_ERROR',
          message: `Failed to create proxy for ${serviceName} service`,
          service: serviceName,
        })
      }
    }
    return undefined
  }
}

/**
 * Create individual service proxy routers
 * These can be used for specific service routes
 */
export const imageProxy = createServiceProxy('image')
export const unitagsProxy = createServiceProxy('unitags')
export const scantasticProxy = createServiceProxy('scantastic')
export const forProxy = createServiceProxy('for')
export const metricsProxy = createServiceProxy('metrics')
export const gatingProxy = createServiceProxy('gating')
export const walletConnectPulseProxy = createServiceProxy('walletconnect-pulse')

