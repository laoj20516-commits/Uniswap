/**
 * SyncNode Lab static server — mirror + Mock Login + /api/lab/* on :4174
 * Bind 0.0.0.0 so phone + PC (127.0.0.1) both work.
 */
const http = require('node:http')
const https = require('node:https')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { createLabApiHandler } = require('./lab-api-embed.cjs')

const root = __dirname
const port = Number(process.env.PORT || 4174)
const host = process.env.HOST || '0.0.0.0'
const handleLabApi = createLabApiHandler()
// Phone opens the lab on :4174. The R5.48 controller lives on the V2.4 HTTPS
// origin. Default matches the lab LAN entry; V2.4 itself binds 127.0.0.1:8443.
const pwaUpstream = process.env.PWA_UPSTREAM || 'https://192.168.8.133:8443'
const pwaUpstreamFallback = process.env.PWA_UPSTREAM_FALLBACK || 'https://127.0.0.1:8443'
const hopByHop = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'host',
])

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.map': 'application/json',
}
const assetExt = new Set(Object.keys(mime).filter((e) => e !== '.html'))

function sendFile(req, res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      const ext = path.extname(filePath).toLowerCase()
      if (assetExt.has(ext)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        return res.end('404')
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      return res.end('404')
    }
    if (req.method === 'HEAD') {
      res.writeHead(200, {
        'Content-Type': mime[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      })
      return res.end()
    }
    res.writeHead(200, {
      'Content-Type': mime[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    })
    res.end(data)
  })
}

function isLabPwaPath(pathname) {
  return pathname === '/pwa/lab' || pathname === '/pwa/lab/' || pathname.startsWith('/pwa/lab/')
}

function isProxiedPwaPath(pathname) {
  return (pathname === '/pwa' || pathname.startsWith('/pwa/')) && !isLabPwaPath(pathname)
}

function proxyPwa(req, res, upstream, allowFallback) {
  let target
  try {
    target = new URL(req.url || '/pwa', upstream)
  } catch {
    res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' })
    return res.end('PWA upstream URL invalid')
  }
  const headers = {}
  for (const [key, value] of Object.entries(req.headers)) {
    if (!hopByHop.has(key.toLowerCase()) && value !== undefined) headers[key] = value
  }
  headers.host = target.host
  const transport = target.protocol === 'http:' ? http : https
  const upstreamReq = transport.request(
    target,
    {
      method: req.method,
      headers,
      rejectUnauthorized: false,
    },
    (upstreamRes) => {
      const outHeaders = {}
      for (const [key, value] of Object.entries(upstreamRes.headers)) {
        if (!hopByHop.has(key.toLowerCase()) && value !== undefined) outHeaders[key] = value
      }
      res.writeHead(upstreamRes.statusCode || 502, outHeaders)
      upstreamRes.pipe(res)
    },
  )
  upstreamReq.on('error', (err) => {
    if (allowFallback && pwaUpstreamFallback && pwaUpstreamFallback !== upstream) {
      return proxyPwa(req, res, pwaUpstreamFallback, false)
    }
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' })
    }
    res.end('PWA upstream unavailable: ' + err.message)
  })
  upstreamReq.end()
}

const server = http.createServer(async (req, res) => {
  if (await handleLabApi(req, res)) return

  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405)
    return res.end()
  }

  let u = decodeURIComponent((req.url || '/').split('?')[0])
  // Real PWA pages and controller modules are served by the 8443 HTTPS origin.
  // /pwa/lab stays on this lab server.
  if (isProxiedPwaPath(u)) {
    return proxyPwa(req, res, pwaUpstream, true)
  }
  // Alias unified PWA lab pages
  if (u === '/pwa/lab' || u === '/pwa/lab/') u = '/unified-lab/index.html'
  if (u.startsWith('/pwa/lab/')) u = '/unified-lab/' + u.slice('/pwa/lab/'.length)

  if (u.endsWith('/')) u += 'index.html'
  const filePath = path.normalize(path.join(root, u))
  if (!filePath.startsWith(root)) {
    res.writeHead(403)
    return res.end('403')
  }
  sendFile(req, res, filePath)
})

server.on('error', (err) => {
  console.error(
    err.code === 'EADDRINUSE'
      ? 'Port 4174 already in use. Stop the old server first.'
      : err.message,
  )
  process.exitCode = 1
})

server.listen(port, host, () => {
  console.log('SyncNode Lab listening on ' + host + ':' + port)
  console.log('PC home:     http://127.0.0.1:' + port + '/')
  console.log('Mock Login:  http://127.0.0.1:' + port + '/login.html')
  console.log('Unified Lab: http://127.0.0.1:' + port + '/unified-lab/')
  console.log('API health:  http://127.0.0.1:' + port + '/api/lab/health')
  console.log('PWA proxy:   /pwa -> ' + pwaUpstream + ' (fallback ' + pwaUpstreamFallback + ')')
  try {
    for (const list of Object.values(os.networkInterfaces())) {
      for (const net of list || []) {
        if (net.family === 'IPv4' && !net.internal) {
          console.log('Phone login: http://' + net.address + ':' + port + '/login.html')
          console.log('Phone lab:   http://' + net.address + ':' + port + '/unified-lab/')
        }
      }
    }
  } catch {
    console.log('Use ipconfig for Wi-Fi IPv4. Port ' + port)
  }
  console.log('Ctrl+C to stop · MOCK only · FINAL_RELEASE=BLOCKED')
})
