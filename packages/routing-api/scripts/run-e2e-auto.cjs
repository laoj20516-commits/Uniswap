/**
 * 一键跑 E2E：
 * 0) loadTestEnv.cjs
 * 1) e2eBackendProcess.startBackendForE2eAsync — 自动起 backend；端口占用或长时间无 /health 时递增端口重试（见 E2E_BACKEND_PORT_TRIES）。
 * 2) wait-for-local-backend.cjs（使用解析后的 UNISWAP_ROUTING_API / BACKEND_PORT）
 * 3) mocha + tsx quote.test.ts
 * 4) kill backend
 */
const path = require('path')
const { spawnSync } = require('child_process')

const pkgRoot = path.join(__dirname, '..')
require(path.join(pkgRoot, 'test', 'mocha', 'loadTestEnv.cjs'))

const { startBackendForE2eAsync, killBackendProcess } = require('./e2eBackendProcess.cjs')
const waitBackend = path.join(__dirname, 'wait-for-local-backend.cjs')
const waitAnvil = path.join(__dirname, 'wait-for-local-anvil.cjs')
const runMochaWithTsx = path.join(__dirname, 'run-mocha-with-tsx.cjs')
const quoteTest = path.join(pkgRoot, 'test', 'mocha', 'e2e', 'quote.test.ts')
const loadTestEnv = path.join(pkgRoot, 'test', 'mocha', 'loadTestEnv.cjs')
const mochaStdoutFlush = path.join(pkgRoot, 'test', 'mocha', 'mochaStdoutFlush.cjs')

function mergeNodeOptions(base) {
  const extra = '--max-old-space-size=8192'
  const cur = (base.NODE_OPTIONS || '').trim()
  if (/\bmax-old-space-size\b/.test(cur)) {
    return { ...base }
  }
  return { ...base, NODE_OPTIONS: [cur, extra].filter(Boolean).join(' ').trim() }
}

;(async function main() {
  const env = mergeNodeOptions({ ...process.env, UNICORN_SYNC_AWS: 'true' })

  let runEnv = { ...env }
  let started = false
  try {
    const r = await startBackendForE2eAsync(env)
    runEnv = { ...r.resolvedEnv }
    started = r.started
  } catch (e) {
    process.stderr.write(String(e && e.message ? e.message : e) + '\n')
    killBackendProcess()
    process.exit(1)
  }

  if (started) {
    process.stderr.write('[e2e-backend] waiting for /health (wait-for-local-backend)…\n')
    runEnv.E2E_BACKEND_AUTO_STARTED = '1'
    runEnv.INTEG_BACKEND_AUTO_STARTED = '1'
  }

  const skipWait =
    (process.env.SKIP_E2E_BACKEND_WAIT === '1' || process.env.SKIP_E2E_BACKEND_WAIT === 'true') && !started
  if (skipWait) {
    process.stderr.write('[wait-for-local-backend] skip (SKIP_E2E_BACKEND_WAIT; backend not started by this script)\n')
  } else {
    const waitEnv = { ...runEnv }
    if (started) {
      waitEnv.E2E_BACKEND_AUTO_STARTED = '1'
    }
    const wait = spawnSync(process.execPath, [waitBackend], { stdio: 'inherit', cwd: pkgRoot, env: waitEnv })
    if (wait.status !== 0) {
      killBackendProcess()
      process.exit(wait.status === null ? 1 : wait.status)
    }
  }

  // Playwright-aligned: Hardhat fork needs Anvil /ready + eth_blockNumber (not TCP alone).
  if (process.env.SKIP_E2E_ANVIL_WAIT !== '1' && process.env.SKIP_E2E_ANVIL_WAIT !== 'true') {
    const anvilWait = spawnSync(process.execPath, [waitAnvil], {
      stdio: 'inherit',
      cwd: pkgRoot,
      env: runEnv,
    })
    if (anvilWait.status !== 0) {
      killBackendProcess()
      process.exit(anvilWait.status === null ? 1 : anvilWait.status)
    }
  }

  const r = spawnSync(
    process.execPath,
    [
      runMochaWithTsx,
      '-r',
      mochaStdoutFlush,
      '-r',
      loadTestEnv,
      quoteTest,
      '--timeout',
      '600000',
    ],
    { stdio: 'inherit', cwd: pkgRoot, env: runEnv }
  )

  killBackendProcess()
  process.exit(r.status === null ? 1 : r.status)
})().catch((e) => {
  process.stderr.write(String(e && e.stack ? e.stack : e) + '\n')
  killBackendProcess()
  process.exit(1)
})
