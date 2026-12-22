/**
 * Scantastic gateway (`/v2/scantastic` and `/api/scantastic`).
 *
 * Extension/mobile onboarding calls `SCANTASTIC_API_URL_OVERRIDE` → backend `/v2/scantastic/*`.
 * Without a dedicated mount, those hit the ConnectRPC catch-all → `interface.gateway.uniswap.org`
 * with a chrome-extension Origin and return `409 ACCESS_DENIED` (blank QR).
 *
 * Production host: `https://scantastic.interface.gateway.uniswap.org/v2/scantastic/...`
 * Local: full session stub (`SCANTASTIC_LOCAL_STUB`) or proxy with Origin rewrite for allowlisted IDs.
 */
import type { Express, Request, Response } from 'express'
import http from 'http'
import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware'
import { getLogger } from '../utils/logger.js'
import { getLanHttpBackendBases, TRUSTED_CHROME_EXTENSION_CORS_IDS } from '../utils/devNetworkAccess.js'
import {
  createScantasticLocalStubRouter,
  isScantasticEnforceIpMatchEnabled,
} from './scantasticLocalStub.js'

export const SCANTASTIC_GATEWAY_BASE_URL = 'https://scantastic.interface.gateway.uniswap.org'

function envFlagTrue(name: string): boolean {
  return ['1', 'true', 'yes'].includes((process.env[name] ?? '').trim().toLowerCase())
}

export function isScantasticLocalStubEnabled(): boolean {
  return envFlagTrue('SCANTASTIC_LOCAL_STUB')
}

/**
 * Upstream Origin for scantastic when the browser Origin would be denied
 * (unpacked chrome-extension drift, localhost).
 */
export function resolveScantasticUpstreamForwardOrigin(requestOrigin: string | undefined): string | undefined {
  const explicit =
    process.env.SCANTASTIC_UPSTREAM_FORWARD_ORIGIN?.trim() ||
    process.env.CLOUDFLARE_GATEWAY_UPSTREAM_FORWARD_ORIGIN?.trim() ||
    process.env.EMBEDDED_WALLET_UPSTREAM_FORWARD_ORIGIN?.trim()
  if (explicit) {
    return explicit.replace(/\/$/, '')
  }

  const origin = (requestOrigin ?? '').trim()
  if (!origin) {
    return undefined
  }

  const needsRewrite =
    origin.startsWith('chrome-extension://') ||
    origin.includes('localhost') ||
    origin.includes('127.0.0.1')
  if (!needsRewrite) {
    return undefined
  }

  // Absolute-path local Extension ID documented for scantastic (see apps/extension/README.md).
  return `chrome-extension://${TRUSTED_CHROME_EXTENSION_CORS_IDS.local}`
}

function applyScantasticUpstreamOrigin(proxyReq: http.ClientRequest, req: Request): void {
  const requestOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined
  const forwardOrigin = resolveScantasticUpstreamForwardOrigin(requestOrigin)
  if (!forwardOrigin) {
    return
  }
  proxyReq.setHeader('Origin', forwardOrigin)
  const refererOverride = process.env.SCANTASTIC_UPSTREAM_FORWARD_REFERER?.trim()
  proxyReq.setHeader(
    'Referer',
    refererOverride && refererOverride !== '' ? refererOverride : `${forwardOrigin}/`,
  )
}

/**
 * Proxy to scantastic.interface.gateway.uniswap.org.
 * @param mountPrefix Express mount path that was stripped (`/v2/scantastic` or `/api/scantastic`)
 */
export function createScantasticUpstreamProxy(mountPrefix: '/v2/scantastic' | '/api/scantastic') {
  return createProxyMiddleware({
    target: SCANTASTIC_GATEWAY_BASE_URL,
    changeOrigin: true,
    pathRewrite: (path: string) => {
      const p = path.startsWith('/') ? path : `/${path}`
      if (p === '/' || p === '') {
        return '/v2/scantastic'
      }
      return `/v2/scantastic${p}`
    },
    on: {
      proxyReq: (proxyReq: http.ClientRequest, req: Request, _res: Response) => {
        fixRequestBody(proxyReq, req)
        applyScantasticUpstreamOrigin(proxyReq, req)
        if (process.env.NODE_ENV === 'development') {
          getLogger().debug('Scantastic gateway proxy request', {
            method: req.method,
            originalUrl: req.originalUrl,
            targetPath: proxyReq.path,
            forwardedOrigin: proxyReq.getHeader('Origin'),
            mountPrefix,
          })
        }
      },
      proxyRes: (proxyRes: http.IncomingMessage, req: Request) => {
        if (proxyRes.headers) {
          proxyRes.headers['access-control-allow-origin'] = '*'
          proxyRes.headers['access-control-allow-methods'] = 'GET, POST, PUT, DELETE, OPTIONS'
          proxyRes.headers['access-control-allow-headers'] =
            'Content-Type, Authorization, X-API-Key, Accept, Origin'
          proxyRes.headers['access-control-allow-credentials'] = 'true'
        }
        if (process.env.NODE_ENV === 'development') {
          getLogger().debug('Scantastic gateway proxy response', {
            status: proxyRes.statusCode,
            originalUrl: req.originalUrl,
          })
        }
      },
      error: (err: Error, req: Request, res: Response) => {
        getLogger().error('Error proxying scantastic request', {
          error: err.message,
          originalUrl: req.originalUrl,
        })
        if (!res.headersSent) {
          res.status(500).json({
            code: 'PROXY_ERROR',
            message: 'Failed to proxy request to scantastic service',
          })
        }
      },
    } as Parameters<typeof createProxyMiddleware>[0]['on'],
  })
}

/**
 * Register `/v2/scantastic` **before** ConnectRPC catch-all, and `/api/scantastic`.
 * Local stub uses one shared session map for both mounts.
 */
export function registerScantasticRoutes(app: Express): void {
  if (isScantasticLocalStubEnabled()) {
    // Single router instance → shared in-memory (+ persisted) sessions across both mounts.
    const stub = createScantasticLocalStubRouter()
    app.use('/v2/scantastic', stub)
    app.use('/api/scantastic', stub)
    const port = Number(process.env.PORT || 4000)
    const lanBases = getLanHttpBackendBases(port)
    getLogger().info('Scantastic local stub registered at /v2/scantastic and /api/scantastic', {
      enforceIpMatch: isScantasticEnforceIpMatchEnabled(),
      emulatorHint: `http://10.0.2.2:${port}/v2/scantastic`,
      lanHints: lanBases.map((b) => `${b}/v2/scantastic`),
    })
    return
  }

  app.use('/v2/scantastic', createScantasticUpstreamProxy('/v2/scantastic'))
  app.use('/api/scantastic', createScantasticUpstreamProxy('/api/scantastic'))
  getLogger().info('Scantastic gateway proxy registered at /v2/scantastic and /api/scantastic')
}

export {
  createScantasticLocalStubRouter,
  isScantasticEnforceIpMatchEnabled,
  resetScantasticLocalSessionsForTests,
} from './scantasticLocalStub.js'
