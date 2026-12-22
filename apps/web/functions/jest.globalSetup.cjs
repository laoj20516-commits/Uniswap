/* eslint-env node */
'use strict'

/**
 * Cloud Functions Jest globalSetup — production stack closed loop:
 *   1) Node backend GraphQL on :4000 (`backend` Express — same as local prod)
 *   2) Wrangler Pages (`pages dev build`) + `apps/web/functions` + static `build/`
 *
 * Never auto-starts CRA (`yarn start:cloud`): that is not the Pages Functions runtime.
 * Never stubs GraphQL — Meta/OG Workers call the real backend via BACKEND_ORIGIN.
 */
const { spawn, spawnSync } = require('node:child_process')
const { closeSync, openSync, readFileSync, writeFileSync, existsSync, unlinkSync } = require('node:fs')
const path = require('node:path')
const net = require('node:net')

const DEV_SERVER_HOST = '127.0.0.1'
const DEV_SERVER_PORT = 3000
const BACKEND_HOST = '127.0.0.1'
const BACKEND_PORT = Number.parseInt(process.env.BACKEND_PORT || '4000', 10) || 4000
const BACKEND_ORIGIN = `http://${BACKEND_HOST}:${BACKEND_PORT}`
const isCi = process.env.CI === 'true' || process.env.CI === '1'
const START_TIMEOUT_MS = isCi ? 300_000 : 180_000
const BACKEND_START_TIMEOUT_MS = isCi ? 600_000 : 420_000
const EXISTING_LISTENER_GRACE_MS = isCi ? 120_000 : 90_000
const POLL_INTERVAL_MS = 2_000
const HTTP_PROBE_TIMEOUT_MS = 12_000
const PORT_RELEASE_MS = 2_000

const WEB_ROOT = path.join(__dirname, '..')
const REPO_ROOT = path.join(WEB_ROOT, '..', '..')
const BACKEND_ROOT = path.join(REPO_ROOT, 'backend')
const BUILD_INDEX = path.join(WEB_ROOT, 'build', 'index.html')
const WRANGLER_JS = path.join(REPO_ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js')
const TSX_CLI = path.join(BACKEND_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs')
const BACKEND_SYNC_CSP = path.join(BACKEND_ROOT, 'scripts', 'sync-csp.mjs')

const PID_FILE = path.join(__dirname, '.jest-cloud-dev-server.pid')
const MANAGED_FLAG_FILE = path.join(__dirname, '.jest-cloud-dev-server.managed')
const LOG_FILE = path.join(__dirname, '.jest-cloud-dev-server.log')
const BACKEND_PID_FILE = path.join(__dirname, '.jest-cloud-backend.pid')
const BACKEND_MANAGED_FLAG_FILE = path.join(__dirname, '.jest-cloud-backend.managed')
const BACKEND_LOG_FILE = path.join(__dirname, '.jest-cloud-backend.log')
const ENV_MARKER_FILE = path.join(__dirname, '.jest-cloud-env.json')

function forceManagedStack() {
  if (allowExternalStack()) {
    return false
  }
  if (process.env.CLOUD_TEST_FORCE_MANAGED_STACK === '0') {
    return false
  }
  return (
    process.env.CLOUD_TEST_FORCE_MANAGED_STACK === '1' ||
    process.env.CLOUD_TEST_FORCE_MANAGED_STACK === 'true' ||
    process.env.CLOUD_TEST_FORCE_MANAGED_STACK == null ||
    process.env.CLOUD_TEST_FORCE_MANAGED_STACK === ''
  )
}

function allowExternalStack() {
  return (
    process.env.CLOUD_TEST_ALLOW_EXTERNAL_STACK === '1' ||
    process.env.CLOUD_TEST_ALLOW_EXTERNAL_STACK === 'true'
  )
}

function applyProductionE2eDefaults() {
  if (allowExternalStack()) {
    process.env.CLOUD_TEST_FORCE_MANAGED_STACK = '0'
    // eslint-disable-next-line no-console
    console.info(
      '[functions test] CLOUD_TEST_ALLOW_EXTERNAL_STACK=1 — may reuse :3000/:4000 (non-production closed loop)',
    )
    return
  }
  process.env.CLOUD_TEST_FORCE_MANAGED_STACK = '1'
  // eslint-disable-next-line no-console
  console.info(
    '[functions test] Production E2E closed loop: Jest manages :4000 backend + :3000 Wrangler (set CLOUD_TEST_ALLOW_EXTERNAL_STACK=1 to reuse external stacks)',
  )
}

function canConnect(host, port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port })
    const done = (ok) => {
      try {
        socket.destroy()
      } catch {
        // ignore
      }
      resolve(ok)
    }
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
    socket.setTimeout(1_000, () => done(false))
  })
}

async function canRespondHttp(host, port) {
  if (typeof fetch !== 'function') {
    return canConnect(host, port)
  }
  try {
    const signal = AbortSignal.timeout(HTTP_PROBE_TIMEOUT_MS)
    const res = await fetch(`http://${host}:${port}/`, {
      signal,
      headers: { Accept: 'text/html' },
      redirect: 'manual',
    })
    if (typeof res.status !== 'number') {
      return false
    }
    const text = await res.text()
    return text.includes('Uniswap Interface') || text.includes('id="root"')
  } catch {
    return false
  }
}

async function canRespondBackendHealth() {
  if (typeof fetch !== 'function') {
    return canConnect(BACKEND_HOST, BACKEND_PORT)
  }
  try {
    const signal = AbortSignal.timeout(HTTP_PROBE_TIMEOUT_MS)
    const res = await fetch(`${BACKEND_ORIGIN}/health`, { signal, redirect: 'manual' })
    return res.ok
  } catch {
    return false
  }
}

/** GraphQL HTTP mount must accept POSTs — Tokens/Pools Meta + OG image handlers use this. */
async function canRespondGraphql() {
  if (typeof fetch !== 'function') {
    return canRespondBackendHealth()
  }
  try {
    const signal = AbortSignal.timeout(HTTP_PROBE_TIMEOUT_MS)
    const res = await fetch(`${BACKEND_ORIGIN}/v1/graphql`, {
      method: 'POST',
      signal,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: '{ __typename }' }),
      redirect: 'manual',
    })
    if (!res.ok) {
      return false
    }
    const json = await res.json().catch(() => null)
    return Boolean(json && (json.data !== undefined || Array.isArray(json.errors)))
  } catch {
    return false
  }
}

/** Token meta via Pages + backend GraphQL — readiness gate for parity smoke. */
async function canRespondTokenMetaViaPages() {
  if (typeof fetch !== 'function') {
    return false
  }
  try {
    const signal = AbortSignal.timeout(HTTP_PROBE_TIMEOUT_MS)
    const url = `http://${DEV_SERVER_HOST}:${DEV_SERVER_PORT}/explore/tokens/ethereum/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48`
    const res = await fetch(url, { signal, headers: { Accept: 'text/html' }, redirect: 'manual' })
    if (!res.ok) {
      return false
    }
    const body = await res.text()
    return body.includes('Get USDC on Uniswap') && body.includes('property="og:title"')
  } catch {
    return false
  }
}

async function pagesStackReady() {
  return (
    (await canRespondHttp(DEV_SERVER_HOST, DEV_SERVER_PORT)) && (await canRespondTokenMetaViaPages())
  )
}

function getPidsListeningOnPort(port) {
  if (process.platform === 'win32') {
    const result = spawnSync('netstat', ['-ano'], { encoding: 'utf8' })
    if (result.status !== 0 || !result.stdout) {
      return []
    }
    const pids = new Set()
    for (const line of result.stdout.split(/\r?\n/)) {
      if (!line.includes(`:${port}`) || !line.includes('LISTENING')) {
        continue
      }
      const m = line.trim().match(/\s+(\d+)\s*$/)
      if (m?.[1]) {
        pids.add(Number(m[1]))
      }
    }
    return [...pids].filter((pid) => Number.isFinite(pid) && pid > 0)
  }

  const result = spawnSync('lsof', ['-ti', `TCP:${port}`, `-sTCP:LISTEN`], { encoding: 'utf8' })
  if (result.status !== 0 || !result.stdout) {
    return []
  }
  return result.stdout
    .split(/\r?\n/)
    .map((line) => Number(line.trim()))
    .filter((pid) => Number.isFinite(pid) && pid > 0)
}

function killPidTree(pid) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }
  try {
    process.kill(pid, 'SIGTERM')
  } catch {
    // ignore
  }
}

function killListenersOnPort(port) {
  for (const pid of getPidsListeningOnPort(port)) {
    killPidTree(pid)
  }
}

function killListenersOnDevPort() {
  killListenersOnPort(DEV_SERVER_PORT)
}

async function waitUntil(predicate, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    // eslint-disable-next-line no-await-in-loop
    if (await predicate()) {
      return true
    }
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
  }
  return false
}

function readLogTail(filePath, maxChars = 6_000) {
  try {
    if (!existsSync(filePath)) {
      return '(log missing)'
    }
    const text = readFileSync(filePath, 'utf8')
    if (text.length <= maxChars) {
      return text || '(empty log)'
    }
    return text.slice(-maxChars)
  } catch (error) {
    return `(could not read log: ${error instanceof Error ? error.message : String(error)})`
  }
}

function markManaged(pid) {
  writeFileSync(PID_FILE, String(pid ?? ''))
  writeFileSync(MANAGED_FLAG_FILE, '1')
  process.env.CLOUD_TEST_DEV_SERVER_MANAGED_BY_JEST = '1'
}

function markExternal() {
  try {
    unlinkSync(PID_FILE)
  } catch {
    // ignore
  }
  try {
    unlinkSync(MANAGED_FLAG_FILE)
  } catch {
    // ignore
  }
  process.env.CLOUD_TEST_DEV_SERVER_MANAGED_BY_JEST = '0'
}

function markBackendManaged(pid) {
  writeFileSync(BACKEND_PID_FILE, String(pid ?? ''))
  writeFileSync(BACKEND_MANAGED_FLAG_FILE, '1')
  process.env.CLOUD_TEST_BACKEND_MANAGED_BY_JEST = '1'
}

function markBackendExternal() {
  try {
    unlinkSync(BACKEND_PID_FILE)
  } catch {
    // ignore
  }
  try {
    unlinkSync(BACKEND_MANAGED_FLAG_FILE)
  } catch {
    // ignore
  }
  process.env.CLOUD_TEST_BACKEND_MANAGED_BY_JEST = '0'
}

function persistEnvMarkersForWorkers() {
  writeFileSync(
    ENV_MARKER_FILE,
    JSON.stringify({
      CLOUD_TEST_DEV_SERVER_MANAGED_BY_JEST: process.env.CLOUD_TEST_DEV_SERVER_MANAGED_BY_JEST ?? '',
      CLOUD_TEST_BACKEND_MANAGED_BY_JEST: process.env.CLOUD_TEST_BACKEND_MANAGED_BY_JEST ?? '',
      CLOUD_TEST_WEB_ORIGIN: process.env.CLOUD_TEST_WEB_ORIGIN ?? '',
      CLOUD_TEST_FORCE_MANAGED_STACK: process.env.CLOUD_TEST_FORCE_MANAGED_STACK ?? '',
    }),
  )
}

function assertBuildPresent() {
  if (existsSync(BUILD_INDEX)) {
    return
  }
  throw new Error(
    [
      `Cloud functions tests need production SPA output at ${BUILD_INDEX}.`,
      'Run: `yarn build:production`, or unset CLOUD_TEST_SKIP_BUILD to allow globalSetup to build automatically.',
      'Utils-only without Pages: `yarn test:cloud:utils`.',
    ].join('\n'),
  )
}

/** Same static root as production Pages deploy + CI `build:production`. */
function ensureProductionBuild() {
  if (existsSync(BUILD_INDEX)) {
    return
  }
  if (process.env.CLOUD_TEST_SKIP_BUILD === '1' || process.env.CLOUD_TEST_SKIP_BUILD === 'true') {
    assertBuildPresent()
    return
  }
  // eslint-disable-next-line no-console
  console.info(`[functions test] Missing ${BUILD_INDEX} — running yarn build:production (production static root)`)
  const isWin = process.platform === 'win32'
  const result = spawnSync(isWin ? 'yarn.cmd' : 'yarn', ['build:production'], {
    cwd: WEB_ROOT,
    stdio: 'inherit',
    env: { ...process.env, CI: process.env.CI ?? 'true' },
    shell: isWin,
  })
  if (result.status !== 0) {
    throw new Error(`yarn build:production failed (exit ${result.status ?? 'unknown'})`)
  }
  if (!existsSync(BUILD_INDEX)) {
    throw new Error(`build:production completed but ${BUILD_INDEX} is still missing`)
  }
}

function resolveWranglerEntry() {
  if (existsSync(WRANGLER_JS)) {
    return WRANGLER_JS
  }
  const webLocal = path.join(WEB_ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js')
  if (existsSync(webLocal)) {
    return webLocal
  }
  throw new Error(`Wrangler CLI not found at ${WRANGLER_JS}. Install workspace deps (yarn).`)
}

function resolveTsxEntry() {
  if (existsSync(TSX_CLI)) {
    return TSX_CLI
  }
  const repoTsx = path.join(REPO_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs')
  if (existsSync(repoTsx)) {
    return repoTsx
  }
  throw new Error(`tsx CLI not found under ${BACKEND_ROOT}. Install workspace deps (yarn).`)
}

function spawnWranglerPagesDev() {
  const wranglerEntry = resolveWranglerEntry()
  const outFd = openSync(LOG_FILE, 'w')
  const args = [
    wranglerEntry,
    'pages',
    'dev',
    'build',
    '--ip',
    DEV_SERVER_HOST,
    '--port',
    String(DEV_SERVER_PORT),
    '--compatibility-flags=nodejs_compat',
    '--compatibility-date=2025-12-01',
  ]
  const child = spawn(process.execPath, args, {
    cwd: WEB_ROOT,
    detached: true,
    stdio: ['ignore', outFd, outFd],
    windowsHide: true,
    env: {
      ...process.env,
      BROWSER: 'none',
      CI: process.env.CI ?? 'true',
      BACKEND_ORIGIN: process.env.BACKEND_ORIGIN ?? BACKEND_ORIGIN,
      REACT_APP_BACKEND_BASE_URL: process.env.REACT_APP_BACKEND_BASE_URL ?? BACKEND_ORIGIN,
    },
  })
  closeSync(outFd)
  child.unref()
  return child
}

/**
 * Official backend entry (same as `backend` `dev:simple` / production local GraphQL host):
 * sync-csp → `tsx src/index.ts`. No Playwright stubs, no quote/anvil bypasses.
 */
function spawnOfficialBackend() {
  if (!existsSync(BACKEND_ROOT)) {
    throw new Error(`Backend directory missing: ${BACKEND_ROOT}`)
  }
  if (existsSync(BACKEND_SYNC_CSP)) {
    const sync = spawnSync(process.execPath, [BACKEND_SYNC_CSP], {
      cwd: BACKEND_ROOT,
      encoding: 'utf8',
      env: { ...process.env, NODE_ENV: process.env.NODE_ENV ?? 'development' },
    })
    if (sync.status !== 0) {
      throw new Error(
        `backend scripts/sync-csp.mjs failed (exit ${sync.status}): ${sync.stderr || sync.stdout || '(no output)'}`,
      )
    }
  }

  const tsxEntry = resolveTsxEntry()
  const outFd = openSync(BACKEND_LOG_FILE, 'w')
  const child = spawn(process.execPath, [tsxEntry, 'src/index.ts'], {
    cwd: BACKEND_ROOT,
    detached: true,
    stdio: ['ignore', outFd, outFd],
    windowsHide: true,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      BACKEND_PORT: String(BACKEND_PORT),
      BACKEND_ORIGIN,
      REACT_APP_BACKEND_BASE_URL: BACKEND_ORIGIN,
      BACKEND_CLI_QUIET_STARTUP: process.env.BACKEND_CLI_QUIET_STARTUP ?? '1',
      // Faster cold start; still the real Express + GraphQL stack (not a stub).
      SKIP_CACHE_WARMUP: process.env.SKIP_CACHE_WARMUP ?? 'true',
      // Cloud Functions Meta/OG do not need local Anvil; keep GraphQL path clean.
      AUTO_START_LOCAL_RPC_CHAIN: process.env.AUTO_START_LOCAL_RPC_CHAIN ?? 'false',
    },
  })
  closeSync(outFd)
  child.unref()
  return child
}

async function ensureBackendReady() {
  if (process.env.CLOUD_TEST_SKIP_BACKEND === '1' || process.env.CLOUD_TEST_SKIP_BACKEND === 'true') {
    markBackendExternal()
    // eslint-disable-next-line no-console
    console.warn(
      '[functions test] CLOUD_TEST_SKIP_BACKEND=1 — Meta/OG GraphQL cases will fail without :4000.',
    )
    return
  }

  if (forceManagedStack()) {
    killListenersOnPort(BACKEND_PORT)
    await new Promise((resolve) => setTimeout(resolve, PORT_RELEASE_MS))
    const child = spawnOfficialBackend()
    markBackendManaged(child.pid)
    const ready = await waitUntil(canRespondGraphql, BACKEND_START_TIMEOUT_MS)
    if (!ready) {
      if (child.pid) {
        killPidTree(child.pid)
      }
      killListenersOnPort(BACKEND_PORT)
      throw new Error(
        [
          `[force-managed] Backend GraphQL not ready at ${BACKEND_ORIGIN}/v1/graphql within ${BACKEND_START_TIMEOUT_MS}ms.`,
          `Check log: ${BACKEND_LOG_FILE}`,
          '--- log tail ---',
          readLogTail(BACKEND_LOG_FILE),
        ].join('\n'),
      )
    }
    return
  }

  if (await canRespondGraphql()) {
    markBackendExternal()
    return
  }

  if (await canConnect(BACKEND_HOST, BACKEND_PORT)) {
    if (await waitUntil(canRespondGraphql, EXISTING_LISTENER_GRACE_MS)) {
      markBackendExternal()
      return
    }
    killListenersOnPort(BACKEND_PORT)
    await new Promise((resolve) => setTimeout(resolve, PORT_RELEASE_MS))
    if (await canRespondGraphql()) {
      markBackendExternal()
      return
    }
  }

  const child = spawnOfficialBackend()
  markBackendManaged(child.pid)

  const ready = await waitUntil(canRespondGraphql, BACKEND_START_TIMEOUT_MS)
  if (!ready) {
    if (child.pid) {
      killPidTree(child.pid)
    }
    killListenersOnPort(BACKEND_PORT)
    throw new Error(
      [
        `Cloud functions tests could not reach GraphQL at ${BACKEND_ORIGIN}/v1/graphql within ${BACKEND_START_TIMEOUT_MS}ms.`,
        'Started official backend: `node …/tsx/dist/cli.mjs src/index.ts` (same as backend `dev:simple`).',
        `Check log: ${BACKEND_LOG_FILE}`,
        '--- log tail ---',
        readLogTail(BACKEND_LOG_FILE),
      ].join('\n'),
    )
  }
}

async function ensureWranglerReady() {
  if (forceManagedStack()) {
    ensureProductionBuild()
    killListenersOnDevPort()
    await new Promise((resolve) => setTimeout(resolve, PORT_RELEASE_MS))
    const child = spawnWranglerPagesDev()
    markManaged(child.pid)
    const ready = await waitUntil(pagesStackReady, START_TIMEOUT_MS)
    if (!ready) {
      if (child.pid) {
        killPidTree(child.pid)
      }
      killListenersOnDevPort()
      throw new Error(
        [
          `[force-managed] Pages stack not ready at http://${DEV_SERVER_HOST}:${DEV_SERVER_PORT} within ${START_TIMEOUT_MS}ms.`,
          'Requires SPA shell + token meta (GraphQL via Workers).',
          `Check log: ${LOG_FILE}`,
          `Backend GraphQL origin: ${BACKEND_ORIGIN}`,
          '--- log tail ---',
          readLogTail(LOG_FILE),
        ].join('\n'),
      )
    }
    return
  }

  if (await canRespondHttp(DEV_SERVER_HOST, DEV_SERVER_PORT)) {
    markExternal()
    return
  }

  if (await canConnect(DEV_SERVER_HOST, DEV_SERVER_PORT)) {
    if (await waitUntil(() => canRespondHttp(DEV_SERVER_HOST, DEV_SERVER_PORT), EXISTING_LISTENER_GRACE_MS)) {
      markExternal()
      return
    }
    killListenersOnDevPort()
    await new Promise((resolve) => setTimeout(resolve, PORT_RELEASE_MS))
    if (await canRespondHttp(DEV_SERVER_HOST, DEV_SERVER_PORT)) {
      markExternal()
      return
    }
  }

  assertBuildPresent()

  const child = spawnWranglerPagesDev()
  markManaged(child.pid)

  const ready = await waitUntil(
    () => (forceManagedStack() ? pagesStackReady() : canRespondHttp(DEV_SERVER_HOST, DEV_SERVER_PORT)),
    START_TIMEOUT_MS,
  )
  if (!ready) {
    if (child.pid) {
      killPidTree(child.pid)
    }
    killListenersOnDevPort()
    throw new Error(
      [
        `Cloud functions tests could not reach http://${DEV_SERVER_HOST}:${DEV_SERVER_PORT} within ${START_TIMEOUT_MS}ms.`,
        'Started official stack: `node node_modules/wrangler/bin/wrangler.js pages dev build` (see apps/web/wrangler.toml).',
        `Check log: ${LOG_FILE}`,
        `Backend GraphQL origin: ${BACKEND_ORIGIN}`,
        '--- log tail ---',
        readLogTail(LOG_FILE),
      ].join('\n'),
    )
  }
}

module.exports = async function globalSetup() {
  applyProductionE2eDefaults()
  await ensureBackendReady()
  await ensureWranglerReady()
  process.env.CLOUD_TEST_WEB_ORIGIN = `http://${DEV_SERVER_HOST}:${DEV_SERVER_PORT}`
  persistEnvMarkersForWorkers()
}
