/**
 * routing-api E2E 前：若 UNISWAP_ROUTING_API 指向本机，则轮询 backend GET /health，避免未起服务就跑完全套用例。
 *
 * 跳过等待：SKIP_E2E_BACKEND_WAIT=1
 * 非本机 base（如云上）：自动跳过。
 * run-e2e-auto 已拉起本机 backend 时传 E2E_BACKEND_AUTO_STARTED=1，即使未配置 UNISWAP_ROUTING_API 也会轮询 /health。
 */
const path = require('path')
const http = require('http')
const { URL } = require('url')

const pkgRoot = path.join(__dirname, '..')
require(path.join(pkgRoot, 'test', 'mocha', 'loadTestEnv.cjs'))

function shouldWaitForLocalBackend() {
  if (process.env.SKIP_E2E_BACKEND_WAIT === '1' || process.env.SKIP_E2E_BACKEND_WAIT === 'true') {
    return false
  }
  if (process.env.E2E_BACKEND_AUTO_STARTED === '1' || process.env.E2E_BACKEND_AUTO_STARTED === 'true') {
    return true
  }
  // 未配置 base 时由 quote.test 快速 skip，不要在此空等 60s
  const base = (process.env.UNISWAP_ROUTING_API || process.env.ROUTING_API_BASE_URL || '').trim()
  if (!base) {
    return false
  }
  try {
    const u = new URL(base.includes('://') ? base : `http://${base}`)
    const h = (u.hostname || '').toLowerCase()
    return h === 'localhost' || h === '127.0.0.1' || h === '::1'
  } catch {
    return false
  }
}

function getHealthUrl() {
  const base = (process.env.UNISWAP_ROUTING_API || process.env.ROUTING_API_BASE_URL || '').trim()
  if (!base) {
    return `http://127.0.0.1:${process.env.BACKEND_PORT || '4000'}/health`
  }
  try {
    const u = new URL(base.includes('://') ? base : `http://${base}`)
    return `${u.protocol}//${u.host}/health`
  } catch {
    return `http://127.0.0.1:${process.env.BACKEND_PORT || '4000'}/health`
  }
}

function checkOnce(healthUrl) {
  return new Promise((resolve) => {
    const req = http.get(healthUrl, { timeout: 3000 }, (res) => {
      res.resume()
      resolve(res.statusCode >= 200 && res.statusCode < 300)
    })
    req.on('error', () => resolve(false))
    req.on('timeout', () => {
      req.destroy()
      resolve(false)
    })
  })
}

async function main() {
  if (!shouldWaitForLocalBackend()) {
    const hasBase = !!(process.env.UNISWAP_ROUTING_API || process.env.ROUTING_API_BASE_URL || '').trim()
    if (!hasBase) {
      console.log('[wait-for-local-backend] skip (set UNISWAP_ROUTING_API to local base to enable wait, e.g. http://127.0.0.1:4000/api/)')
    } else {
      console.log('[wait-for-local-backend] skip (remote API base or SKIP_E2E_BACKEND_WAIT)')
    }
    process.exit(0)
  }

  const healthUrl = getHealthUrl()
  const maxAttempts = Number(process.env.E2E_BACKEND_WAIT_ATTEMPTS || 120)
  const intervalMs = Number(process.env.E2E_BACKEND_WAIT_MS || 500)

  process.stderr.write(`[wait-for-local-backend] waiting for ${healthUrl} (max ${(maxAttempts * intervalMs) / 1000}s)…\n`)

  for (let i = 0; i < maxAttempts; i++) {
    if (await checkOnce(healthUrl)) {
      process.stderr.write(`[wait-for-local-backend] OK (${healthUrl})\n`)
      process.exit(0)
    }
    await new Promise((r) => setTimeout(r, intervalMs))
  }

  process.stderr.write(`
[wait-for-local-backend] FAILED — backend not reachable at ${healthUrl}

Fix:
  1) Start backend (from repo root):  yarn workspace backend dev
     Or:  cd backend && yarn dev
  2) Ensure port matches UNISWAP_ROUTING_API (default http://127.0.0.1:4000/api/ → BACKEND_PORT=4000).
  3) If another process holds the port, stop it or set BACKEND_PORT.

To run E2E without this wait (not recommended):  SKIP_E2E_BACKEND_WAIT=1
`)
  process.exit(1)
}

main().catch((e) => {
  console.error('[wait-for-local-backend]', e)
  process.exit(1)
})
