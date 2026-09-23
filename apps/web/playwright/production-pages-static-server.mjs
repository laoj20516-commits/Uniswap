/**
 * Production CRA `build/` + Pages `_middleware` parity for Playwright E2E.
 *
 * - Browser keeps same-origin relative API paths (identical to deployed Cloudflare Pages bundle).
 * - `/api/*`, `/v1/*`, `/v2/*`, `/web/*` forward to Node backend (see production-pages-proxy-routes.mjs).
 * - SPA shell + client routing for all other paths.
 * - Playwright E2E: inject x-request-id + write Pages proxy diary (same contract as functions/utils/proxyToBackend).
 */
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveNodePackageScript } from './e2e-process-utils.mjs'
import { resolveBackendOrigin, shouldProxyPathnameToBackend } from './production-pages-proxy-routes.mjs'
import { resolvePlaywrightFrontendPort } from './resolve-e2e-urls.mjs'

const require = createRequire(import.meta.url)
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webAppRoot = path.resolve(__dirname, '..')
const buildDir = path.join(webAppRoot, 'build')

const expressEntry = resolveNodePackageScript(webAppRoot, 'express', 'index.js')
const express = require(expressEntry.args[0])
const { createProxyMiddleware } = require(
  resolveNodePackageScript(webAppRoot, 'http-proxy-middleware', 'dist/index.js').args[0],
)

const frontendPort = resolvePlaywrightFrontendPort()
const listenHost = '127.0.0.1'
const backendOrigin = resolveBackendOrigin(process.env)

/** Keep in sync with `utilities/src/e2e/pagesFunctionsForensics` + correlation headers. */
const E2E_REQUEST_ID_HEADER = 'x-request-id'
const E2E_PROXY_DURATION_MS_HEADER = 'x-e2e-proxy-duration-ms'
const E2E_PROXY_ROUTE_HEADER = 'x-e2e-proxy-route'
const E2E_PROXY_BACKEND_ORIGIN_HEADER = 'x-e2e-proxy-backend-origin'

let pagesDiaryWriterRegistered = false

function isPagesFunctionsE2eRuntime() {
  try {
    const { isPagesFunctionsE2eRuntime: fromUtil } = require('utilities/src/e2e/pagesFunctionsForensics.js')
    return fromUtil(process.env)
  } catch {
    return (
      process.env.PLAYWRIGHT_E2E === '1' ||
      process.env.PLAYWRIGHT_E2E === 'true' ||
      process.env.IS_E2E_TEST === 'true' ||
      process.env.REACT_APP_PLAYWRIGHT_E2E === '1' ||
      Boolean(process.env.PLAYWRIGHT_RUN_DIR?.trim())
    )
  }
}

function ensurePagesDiaryWriterRegistered() {
  if (pagesDiaryWriterRegistered || !isPagesFunctionsE2eRuntime()) {
    return
  }
  try {
    const { registerE2eBackendDiaryWriter } = require('utilities/src/e2e/recordPagesFunctionsE2eTrace.js')
    const { recordE2eBackendTrace } = require('utilities/src/e2e/recordBackendIssue.js')
    registerE2eBackendDiaryWriter(recordE2eBackendTrace)
    pagesDiaryWriterRegistered = true
  } catch {
    // Best-effort — package resolution may differ before compile.
  }
}

function makeRequestId() {
  return `pages_proxy_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

function ensureRequestId(req) {
  const existing = req.headers[E2E_REQUEST_ID_HEADER] ?? req.headers['x-request-id']
  if (typeof existing === 'string' && existing.trim() !== '') {
    return existing.trim()
  }
  return makeRequestId()
}

async function recordPagesProxyDiary(input) {
  if (!isPagesFunctionsE2eRuntime()) {
    return
  }
  ensurePagesDiaryWriterRegistered()
  try {
    const { recordPagesProxyE2eTrace } = await import('utilities/src/e2e/recordPagesFunctionsE2eTrace.js')
    await recordPagesProxyE2eTrace(input)
  } catch {
    // Best-effort — package resolution may differ before compile; middleware Workers path still emits.
  }
}

ensurePagesDiaryWriterRegistered()

const app = express()
app.disable('x-powered-by')

const backendProxy = createProxyMiddleware({
  target: backendOrigin,
  changeOrigin: true,
  ws: true,
  on: {
    proxyReq: (proxyReq, req) => {
      if (!isPagesFunctionsE2eRuntime()) {
        return
      }
      try {
        const requestId = ensureRequestId(req)
        proxyReq.setHeader(E2E_REQUEST_ID_HEADER, requestId)
        let pathname = req.path
        if (!pathname) {
          pathname = new URL(req.url, `http://${listenHost}`).pathname
        }
        req.__pagesProxyE2e = {
          requestId,
          startedAt: Date.now(),
          pathname,
        }
      } catch {
        // Best-effort E2E only.
      }
    },
    proxyRes: (proxyRes, req, res) => {
      if (!isPagesFunctionsE2eRuntime() || !req.__pagesProxyE2e) {
        return
      }
      try {
        const { requestId, startedAt, pathname } = req.__pagesProxyE2e
        const latencyMs = Date.now() - startedAt
        res.setHeader(E2E_REQUEST_ID_HEADER, requestId)
        res.setHeader(E2E_PROXY_DURATION_MS_HEADER, String(latencyMs))
        res.setHeader(E2E_PROXY_ROUTE_HEADER, pathname)
        res.setHeader(E2E_PROXY_BACKEND_ORIGIN_HEADER, backendOrigin)
        void recordPagesProxyDiary({
          pathname,
          method: req.method || 'GET',
          statusCode: proxyRes.statusCode || 502,
          latencyMs,
          backendOrigin,
          requestId,
          ok: (proxyRes.statusCode || 500) < 500,
          url: pathname,
        })
      } catch {
        // Best-effort E2E only.
      }
    },
    error: (err, req, resOrSocket) => {
      const message = err instanceof Error ? err.message : String(err)
      if (isPagesFunctionsE2eRuntime() && req.__pagesProxyE2e) {
        const { requestId, startedAt, pathname } = req.__pagesProxyE2e
        void recordPagesProxyDiary({
          pathname,
          method: req.method || 'GET',
          statusCode: 502,
          latencyMs: Date.now() - startedAt,
          backendOrigin,
          requestId,
          ok: false,
          errorMessage: message,
          url: pathname,
        })
      }
      if (resOrSocket && 'writeHead' in resOrSocket && typeof resOrSocket.writeHead === 'function') {
        resOrSocket.writeHead(502, { 'content-type': 'text/plain' })
        resOrSocket.end(`Bad Gateway: ${message}`)
      }
    },
  },
})

app.use((req, res, next) => {
  let pathname = req.path
  if (!pathname) {
    try {
      pathname = new URL(req.url, `http://${listenHost}`).pathname
    } catch {
      return next()
    }
  }
  if (!shouldProxyPathnameToBackend(pathname)) {
    return next()
  }
  return backendProxy(req, res, next)
})

app.use(
  express.static(buildDir, {
    index: false,
    fallthrough: true,
  }),
)

app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next()
  }
  return res.sendFile(path.join(buildDir, 'index.html'), (err) => {
    if (err) {
      next(err)
    }
  })
})

const server = app.listen(frontendPort, listenHost, () => {
  console.log(`Accepting connections at http://${listenHost}:${frontendPort}`)
  console.log(`[FrontendProduction] Pages middleware proxy → ${backendOrigin}`)
})

server.on('error', (err) => {
  console.error('[FrontendProduction] production-pages-static-server failed:', err.message)
  process.exit(1)
})

const shutdown = () => {
  server.close(() => process.exit(0))
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
