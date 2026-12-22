#!/usr/bin/env node
/* eslint-env node */
/**
 * Serve the production build (`apps/web/build`) behind the same same-origin proxies as the CRA dev
 * server (`src/setupProxy.js`: /v1/graphql + WS, /api, /v2, /wc-relay, …), for Tailscale Funnel.
 *
 * Why: the dev bundle is ~39 MB (≈5 MB gzip) and Funnel throughput to phones is low, so the dev
 * server takes minutes to load on cellular and shows the webpack runtime-error overlay. The
 * production build is minified, code-split and cacheable, with no dev overlay.
 *
 * Usage (from apps/web):
 *   yarn build:production
 *   yarn serve:funnel            # listens on PORT (default 3000)
 *   yarn funnel:web:on           # Funnel HTTPS :10000 → http://127.0.0.1:$PORT
 *
 * Env: PORT (default 3000), HOST (default 0.0.0.0), WEB_BUILD_DIR (default apps/web/build).
 * Proxy targets come from root `.env.defaults` / `.env` / `.env.local` (same as `craco start`).
 */

const fs = require('fs')
const http = require('http')
const path = require('path')
const compression = require('compression')
const express = require('express')
const { loadEnvDefaultsObject } = require('../cracoNodeEnv.cjs')

const appDir = path.resolve(__dirname, '..')

for (const [key, value] of Object.entries(loadEnvDefaultsObject())) {
  if (!(key in process.env)) {
    process.env[key] = value
  }
}
// SSR meta proxy forwards HTML routes to the backend, which expects the dev server origin.
if (!('SETUP_PROXY_SKIP_SSR_META' in process.env)) {
  process.env.SETUP_PROXY_SKIP_SSR_META = '1'
}

const port = Number.parseInt(process.env.PORT || '3000', 10)
const host = process.env.HOST || '0.0.0.0'
const buildDir = path.resolve(process.env.WEB_BUILD_DIR || path.join(appDir, 'build'))
const indexHtml = path.join(buildDir, 'index.html')

if (!fs.existsSync(indexHtml)) {
  console.error(`[serve:funnel] ${indexHtml} not found — run \`yarn build:production\` in apps/web first`)
  process.exit(1)
}

const setupProxy = require(path.join(appDir, 'src', 'setupProxy.js'))
const { resolveDevGraphqlHttpMountPath } = require(path.join(appDir, 'src', 'setupProxy.utils.js'))

const app = express()
app.disable('x-powered-by')
// WebSocket upgrades bypass Express, so compression never touches /v1/graphql or /wc-relay sockets.
app.use(compression())

setupProxy(app)

app.use(
  express.static(buildDir, {
    index: false,
    setHeaders(res, filePath) {
      const rel = path.relative(buildDir, filePath).replace(/\\/g, '/')
      if (rel.startsWith('static/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      } else {
        res.setHeader('Cache-Control', 'no-cache')
      }
    },
  }),
)

const NON_SPA_PREFIXES = ['/api/', '/v1/', '/v2/', '/wc-relay', '/static/']
app.get('*', (req, res, next) => {
  if (NON_SPA_PREFIXES.some((p) => req.path.startsWith(p))) {
    next()
    return
  }
  res.setHeader('Cache-Control', 'no-cache')
  res.sendFile(indexHtml)
})

const server = http.createServer(app)
const graphqlHttpPath = resolveDevGraphqlHttpMountPath()
server.on('upgrade', (req, socket, head) => {
  const pathname = (req.url || '').split('?')[0] || ''
  if (pathname === graphqlHttpPath && typeof setupProxy.graphqlWsUpgrade === 'function') {
    setupProxy.graphqlWsUpgrade(req, socket, head)
    return
  }
  if (
    (pathname === '/wc-relay' || pathname.startsWith('/wc-relay/')) &&
    typeof setupProxy.walletConnectRelayWsUpgrade === 'function'
  ) {
    setupProxy.walletConnectRelayWsUpgrade(req, socket, head)
    return
  }
  socket.destroy()
})

server.listen(port, host, () => {
  console.log(`[serve:funnel] production build ${buildDir}`)
  console.log(`[serve:funnel] listening on http://${host}:${port} (GraphQL WS ${graphqlHttpPath})`)
})
