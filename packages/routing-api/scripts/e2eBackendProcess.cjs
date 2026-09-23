/**
 * routing-api integ/e2e：在 monorepo 根目录启动 backend（yarn workspace backend …）。
 * 跳过：SKIP_E2E_BACKEND_START=1
 * 尝试次数：E2E_BACKEND_PORT_TRIES（默认 5），从 BACKEND_PORT 或 4000 递增。
 * 单次等待 /health：E2E_BACKEND_START_TIMEOUT_MS（默认 180000）。
 *
 * 生产实践对齐 Playwright start-backend-e2e：
 * - 默认 AUTO_START_LOCAL_RPC_CHAIN=false（Anvil 冷启动可 >180s，会挡住 listen /health）
 * - 默认 SKIP_CACHE_WARMUP=true（GraphQL 预热在 listen 之前）
 * - 需要本机 Anvil 闭环时设 E2E_BACKEND_WITH_ANVIL=1（并酌情加大超时）
 */
const path = require('path')
const fs = require('fs')
const http = require('http')
const { spawn, spawnSync } = require('child_process')

const pkgRoot = path.join(__dirname, '..')

function getRepoRoot() {
  const fromPkg = path.join(pkgRoot, '..', '..')
  if (fs.existsSync(path.join(fromPkg, 'package.json'))) {
    return fromPkg
  }
  let cur = pkgRoot
  for (let i = 0; i < 8; i++) {
    const p = path.join(cur, 'package.json')
    if (fs.existsSync(p)) {
      try {
        const name = JSON.parse(fs.readFileSync(p, 'utf8')).name
        if (name === 'uniswap-interface') {
          return cur
        }
      } catch {
        /* continue */
      }
    }
    const parent = path.join(cur, '..')
    if (parent === cur) break
    cur = parent
  }
  return fromPkg
}

function shouldAutoStartBackend() {
  if (process.env.SKIP_E2E_BACKEND_START === '1' || process.env.SKIP_E2E_BACKEND_START === 'true') {
    return false
  }
  const raw = (process.env.UNISWAP_ROUTING_API || process.env.ROUTING_API_BASE_URL || '').trim()
  if (!raw) {
    return true
  }
  try {
    const { URL } = require('url')
    const u = new URL(raw.includes('://') ? raw : `http://${raw}`)
    const h = (u.hostname || '').toLowerCase()
    return h === 'localhost' || h === '127.0.0.1' || h === '::1'
  } catch {
    return false
  }
}

/** 若用户已写死本机 UNISWAP URL，只使用该端口，不做递增（避免误连其它占用进程） */
function getFixedLocalRoutingPort(env) {
  const raw = (env.UNISWAP_ROUTING_API || env.ROUTING_API_BASE_URL || '').trim()
  if (!raw) return null
  try {
    const { URL } = require('url')
    const u = new URL(raw.includes('://') ? raw : `http://${raw}`)
    const h = (u.hostname || '').toLowerCase()
    if (h !== 'localhost' && h !== '127.0.0.1' && h !== '::1') return null
    const p = u.port ? Number(u.port) : Number(env.BACKEND_PORT || process.env.BACKEND_PORT || 4000)
    if (!Number.isFinite(p) || p <= 0) return null
    return p
  } catch {
    return null
  }
}

let backendChild = null
let exitHandlersRegistered = false

function killBackendProcess() {
  const child = backendChild
  backendChild = null
  if (!child || child.killed) {
    return
  }
  const pid = child.pid
  if (!pid) return

  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', shell: true })
  } else {
    try {
      child.kill('SIGTERM')
    } catch {
      /* ignore */
    }
  }
}

function registerExitHandlers() {
  if (exitHandlersRegistered) return
  exitHandlersRegistered = true
  process.on('exit', () => killBackendProcess())
  process.on('SIGINT', () => {
    killBackendProcess()
    process.exit(130)
  })
  process.on('SIGTERM', () => {
    killBackendProcess()
    process.exit(143)
  })
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

function httpHealthOk(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/health`, { timeout: 3000 }, (res) => {
      res.resume()
      resolve(res.statusCode != null && res.statusCode >= 200 && res.statusCode < 300)
    })
    req.on('error', () => resolve(false))
    req.on('timeout', () => {
      req.destroy()
      resolve(false)
    })
  })
}

/**
 * @param {NodeJS.ProcessEnv} baseEnv
 * @returns {Promise<{ child: import('child_process').ChildProcess | null, resolvedEnv: NodeJS.ProcessEnv, started: boolean }>}
 */
async function startBackendForE2eAsync(baseEnv) {
  if (!shouldAutoStartBackend()) {
    process.stderr.write('[e2e-backend] skip auto-start (remote UNISWAP_ROUTING_API or SKIP_E2E_BACKEND_START)\n')
    return { child: null, resolvedEnv: baseEnv, started: false }
  }

  const repoRoot = getRepoRoot()
  const script = (process.env.E2E_BACKEND_START_CMD || 'dev:simple').trim() || 'dev:simple'
  const withAnvil =
    process.env.E2E_BACKEND_WITH_ANVIL === '1' || process.env.E2E_BACKEND_WITH_ANVIL === 'true'
  // Anvil 就绪默认最长 180s；不开 Anvil 时 180s 仍覆盖 token preload + warmup
  const timeoutMs = Number(process.env.E2E_BACKEND_START_TIMEOUT_MS || (withAnvil ? 360000 : 180000))
  const maxTries = Number(process.env.E2E_BACKEND_PORT_TRIES || 5)
  const fixedPort = getFixedLocalRoutingPort(baseEnv)
  const basePort = fixedPort ?? Number(baseEnv.BACKEND_PORT || process.env.BACKEND_PORT || 4000)
  const tries = fixedPort != null ? 1 : Math.max(1, maxTries)

  registerExitHandlers()

  for (let i = 0; i < tries; i++) {
    const port = fixedPort != null ? fixedPort : basePort + i
    const tryEnv = {
      ...baseEnv,
      BACKEND_PORT: String(port),
      UNISWAP_ROUTING_API: `http://127.0.0.1:${port}/api/`,
      // 对齐 Playwright：不要在 listen 前阻塞拉 Anvil（.env.defaults 默认为 true，shell 优先于 defaults）
      AUTO_START_LOCAL_RPC_CHAIN: withAnvil ? 'true' : 'false',
      ...(String(baseEnv.SKIP_CACHE_WARMUP || process.env.SKIP_CACHE_WARMUP || '').trim()
        ? {}
        : { SKIP_CACHE_WARMUP: 'true' }),
      ...(String(baseEnv.BACKEND_CLI_QUIET_STARTUP || process.env.BACKEND_CLI_QUIET_STARTUP || '').trim()
        ? {}
        : { BACKEND_CLI_QUIET_STARTUP: '1' }),
      // GET /api/quote（classic）与 POST 对齐走 SOR；未显式设置时避免误用纯 local 分叉
      ...(String(baseEnv.UNIFIED_ROUTING_QUOTE_PROVIDER || '').trim()
        ? {}
        : { UNIFIED_ROUTING_QUOTE_PROVIDER: 'alpha-router' }),
      ...(String(baseEnv.BACKEND_ROUTE_CACHE_PROVIDER || '').trim()
        ? {}
        : { BACKEND_ROUTE_CACHE_PROVIDER: 'memory' }),
    }

    process.stderr.write(
      `[e2e-backend] starting: yarn workspace backend ${script} port=${port} anvil=${withAnvil ? 'on' : 'off'} timeoutMs=${timeoutMs} (cwd=${repoRoot})\n`
    )

    killBackendProcess()
    await sleep(300)

    let stderrBuf = ''
    const stdio =
      process.env.E2E_BACKEND_STDIO === 'ignore'
        ? ['ignore', 'ignore', 'ignore']
        : ['ignore', 'inherit', 'pipe']

    backendChild = spawn('yarn', ['workspace', 'backend', script], {
      cwd: repoRoot,
      env: { ...process.env, ...tryEnv },
      stdio,
      shell: true,
    })

    if (backendChild.stderr) {
      backendChild.stderr.on('data', (chunk) => {
        const s = chunk.toString()
        stderrBuf = (stderrBuf + s).slice(-16000)
        if (process.env.E2E_BACKEND_STDIO !== 'ignore') {
          process.stderr.write(s)
        }
      })
    }

    backendChild.on('error', (err) => {
      process.stderr.write(`[e2e-backend] spawn error: ${err.message}\n`)
    })

    const waitStart = Date.now()
    let lastExit = null
    const onExit = (code) => {
      lastExit = code
    }
    backendChild.once('exit', onExit)

    while (Date.now() - waitStart < timeoutMs) {
      if (lastExit !== null) {
        process.stderr.write(`[e2e-backend] process exited early code=${lastExit}\n`)
        if (/EADDRINUSE|address already in use/i.test(stderrBuf)) {
          process.stderr.write('[e2e-backend] auto-fix: port in use, trying next port\n')
        } else if (fixedPort != null) {
          killBackendProcess()
          throw new Error(
            `[e2e-backend] backend exited on fixed port ${port}. Free the port or unset UNISWAP_ROUTING_API to allow auto port scan.`
          )
        }
        break
      }
      if (await httpHealthOk(port)) {
        // listen() 失败时 process.exit 可能在下一 tick；/health 若被「旧进程」占用会先变 true，需延迟再判子进程是否仍存活
        await sleep(700)
        if (lastExit !== null || backendChild.exitCode != null) {
          process.stderr.write(
            `[e2e-backend] /health OK on ${port} but spawned child has exited (EADDRINUSE vs stale port?) — retry\n`
          )
          killBackendProcess()
          await sleep(400)
          continue
        }
        if (/EADDRINUSE|address already in use|Cannot bind — port already in use/i.test(stderrBuf)) {
          process.stderr.write(
            `[e2e-backend] stderr shows bind failure while port answered /health (another listener) — retry\n`
          )
          killBackendProcess()
          await sleep(400)
          continue
        }
        if (!(await httpHealthOk(port))) {
          process.stderr.write(`[e2e-backend] /health flapped after wait on port ${port} — retry\n`)
          killBackendProcess()
          await sleep(400)
          continue
        }
        process.stderr.write(`[e2e-backend] healthy http://127.0.0.1:${port}/health\n`)
        return { child: backendChild, resolvedEnv: tryEnv, started: true }
      }
      await sleep(400)
    }

    process.stderr.write(`[e2e-backend] no /health on port ${port} within ${timeoutMs}ms — ${fixedPort != null ? 'abort' : 'try next port'}\n`)
    killBackendProcess()
    await sleep(500)

    if (fixedPort != null) {
      throw new Error(`[e2e-backend] failed to start on required port ${fixedPort}`)
    }
  }

  throw new Error(`[e2e-backend] could not start backend after ${tries} port attempt(s) starting at ${basePort}`)
}

module.exports = {
  startBackendForE2eAsync,
  killBackendProcess,
  shouldAutoStartBackend,
  getRepoRoot,
}
