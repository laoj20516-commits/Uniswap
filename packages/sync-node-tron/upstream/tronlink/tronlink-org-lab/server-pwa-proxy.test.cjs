/**
 * 4174 forwards /pwa controller scripts to the HTTPS PWA origin.
 * /pwa/lab stays on the lab server.
 */
const assert = require('node:assert/strict')
const { spawn, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const http = require('node:http')
const https = require('node:https')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')

const labDir = __dirname
const controller = fs.readFileSync(
  path.resolve(labDir, '../../../../syncnode-v2.4/web/pwa/r548-executor-page.js'),
)

function freePort() {
  return new Promise((resolve, reject) => {
    const server = http.createServer()
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close((err) => (err ? reject(err) : resolve(port)))
    })
  })
}

function makeCert(dir) {
  const key = path.join(dir, 'key.pem')
  const cert = path.join(dir, 'cert.pem')
  const result = spawnSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-keyout',
      key,
      '-out',
      cert,
      '-days',
      '1',
      '-nodes',
      '-subj',
      '/CN=127.0.0.1',
    ],
    { encoding: 'utf8' },
  )
  assert.equal(result.status, 0, result.stderr)
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) }
}

function listen(server, port) {
  return new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
}

function get(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            type: res.headers['content-type'] || '',
            body: Buffer.concat(chunks),
          })
        })
      })
      .on('error', reject)
  })
}

test('4174 proxies the controller script and keeps /pwa/lab local', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-pwa-proxy-'))
  const tls = makeCert(dir)
  const upstreamPort = await freePort()
  const labPort = await freePort()
  const upstream = https.createServer(tls, (req, res) => {
    if ((req.url || '').startsWith('/pwa/r548-executor-page.js')) {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' })
      return res.end(controller)
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('missing')
  })
  await listen(upstream, upstreamPort)

  const child = spawn(process.execPath, ['server.cjs'], {
    cwd: labDir,
    env: {
      ...process.env,
      PORT: String(labPort),
      HOST: '127.0.0.1',
      PWA_UPSTREAM: 'https://127.0.0.1:' + upstreamPort,
      PWA_UPSTREAM_FALLBACK: 'https://127.0.0.1:' + upstreamPort,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('lab server start timeout')), 8000)
      child.stdout.on('data', (buf) => {
        if (String(buf).includes('listening')) {
          clearTimeout(timer)
          resolve()
        }
      })
      child.on('exit', (code) => {
        clearTimeout(timer)
        reject(new Error('lab server exited ' + code))
      })
    })

    const script = await get(
      'http://127.0.0.1:' + labPort + '/pwa/r548-executor-page.js?rev=r548-v1.5.2',
    )
    assert.equal(script.status, 200)
    assert.match(script.type, /javascript/)
    assert.equal(script.body.equals(controller), true)

    const lab = await get('http://127.0.0.1:' + labPort + '/pwa/lab/')
    assert.equal(lab.status, 200)
    assert.match(lab.body.toString('utf8'), /统一钱包实验入口/)
  } finally {
    child.kill('SIGTERM')
    await new Promise((resolve) => upstream.close(resolve))
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
