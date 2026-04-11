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
import { createProxyMiddleware } from 'http-proxy-middleware'
import { getLogger } from '../utils/logger.js'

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

/**
 * Create proxy middleware for a specific service
 */
function createServiceProxy(serviceName: string) {
  const config = SERVICE_CONFIGS[serviceName]
  const baseUrl = config?.baseUrl || `https://${serviceName}.interface.gateway.uniswap.org`
  const pathPrefix = config?.pathPrefix ?? ''

  return createProxyMiddleware({
    target: baseUrl,
    changeOrigin: true,
    pathRewrite: (path: string) => {
      // 自定义 pathRewrite 优先（如 image 服务）
      if (config?.pathRewrite) {
        return config.pathRewrite(path)
      }

      // Remove /api/{serviceName} prefix
      // Example: /api/scantastic/scan -> /v2/scantastic/scan
      const newPath = path.replace(`/api/${serviceName}`, '')

      // If service has a pathPrefix, prepend it
      if (pathPrefix) {
        return `${pathPrefix}${newPath}`
      }

      return newPath || '/'
    },
    on: {
      proxyReq: (proxyReq: http.ClientRequest, req: Request, res: Response) => {
        // Forward all original headers
        // For services with custom headers, ensure they are forwarded
        if (config?.customHeaders) {
          Object.entries(config.customHeaders).forEach(([key, value]) => {
            // If value is empty, forward from original request
            if (!value && req.headers[key.toLowerCase()]) {
              proxyReq.setHeader(key, req.headers[key.toLowerCase()] as string)
            } else if (value) {
              proxyReq.setHeader(key, value)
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
      },
      error: (err: Error, req: Request, res: Response) => {
        getLogger().error('Error proxying Cloudflare Gateway request', {
          service: serviceName,
          error: err.message,
          originalUrl: req.originalUrl,
        })
        if (!res.headersSent) {
          res.status(500).json({
            code: 'PROXY_ERROR',
            message: `Failed to proxy request to ${serviceName} service`,
            service: serviceName,
          })
        }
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

    // Skip already registered services (these have dedicated handlers)
    const registeredServices = [
      'trading', // Has complex business logic, keep separate
      'image-proxy', // Has complex business logic (local files, cache, IPFS), keep separate
      'token-logo', // Resolves logo from logo_uris/coingecko_uris, redirects to image-proxy
      'quote', // Has business logic, keep separate
      'proxy', // Generic proxy, keep separate
      'unitags', // Has dedicated handler above
      'scantastic', // Has dedicated handler above
      'for', // Has dedicated handler above
      'metrics', // Has dedicated handler above
      'gating', // Has dedicated handler above
      'walletconnect-pulse', // Has dedicated handler above
    ]
    if (registeredServices.includes(serviceName)) {
      return next() // Service already has dedicated handler
    }

    // Create and use proxy for this service dynamically
    // This allows any new service to be automatically proxied
    try {
      const proxy = createServiceProxy(serviceName)
      // Execute the proxy middleware
      proxy(req, res, (err?: any) => {
        if (err) {
          getLogger().error('Cloudflare Gateway proxy middleware error', {
            service: serviceName,
            error: err instanceof Error ? err.message : String(err),
            path: req.path,
          })
          if (!res.headersSent) {
            res.status(500).json({
              code: 'PROXY_ERROR',
              message: `Failed to proxy request to ${serviceName} service`,
              service: serviceName,
            })
          }
        } else {
          next()
        }
      })
    } catch (error) {
      getLogger().error('Failed to create Cloudflare Gateway proxy', {
        service: serviceName,
        error: error instanceof Error ? error.message : String(error),
        path: req.path,
      })
      if (!res.headersSent) {
        res.status(500).json({
          code: 'PROXY_ERROR',
          message: `Failed to create proxy for ${serviceName} service`,
          service: serviceName,
        })
      }
    }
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

