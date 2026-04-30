#!/usr/bin/env node
/**
 * 本机 Anvil + rpc-stub (+ 可选 CRA) 编排启动。
 * 不使用 shell `&&` / concurrently，避免部分环境下 `spawn cmd.exe ENOENT`。
 *
 * 用法（仓库根目录）：
 *   node apps/web/scripts/devAnvilStack.mjs
 *   node apps/web/scripts/devAnvilStack.mjs --no-web              # 主网 fork：Anvil 8545 + rpc-stub 4001（yarn anvil:stack:rpc[:mainnet]）
 *   node apps/web/scripts/devAnvilStack.mjs --no-web --base       # Base fork：Anvil 8546（与主网不同端口；调 chain 1 请用上一行，否则 /api/rpc?chainId=1 会打公网）
 *
 * 环境：与 `run-anvil-fork.mjs` / `yarn workspace backend dev:rpc-stub:anvil` 相同。
 */

import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import net from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const noWeb = process.argv.includes('--no-web')
const isBase = process.argv.includes('--base')
const anvilMode = isBase ? 'base' : 'mainnet'
const anvilListenPort = isBase ? 8546 : 8545

function isRepoRootDir(dir) {
  return (
    existsSync(join(dir, 'packages')) &&
    (existsSync(join(dir, 'apps')) || existsSync(join(dir, 'backend')))
  )
}

function resolveRepoRoot() {
  let dir = resolve(scriptDir, '..', '..', '..')
  if (isRepoRootDir(dir)) return dir
  let d = process.cwd()
  for (let i = 0; i < 12; i++) {
    if (isRepoRootDir(d)) return d
    d = resolve(d, '..')
  }
  return resolve(scriptDir, '..', '..', '..')
}

function findYarnCli(repoRoot) {
  const abs = join(repoRoot, '.yarn', 'releases')
  if (!existsSync(abs)) return null
  const cjs = readdirSync(abs).find((f) => f.endsWith('.cjs'))
  return cjs ? join(abs, cjs) : null
}

/** 启动前检测：端口已被占用则拒绝，避免误连旧 Anvil。 */
function assertPortFree(port, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.unref()
    srv.on('error', (err) => {
      if (err && err.code === 'EADDRINUSE') {
        reject(
          new Error(
            `端口 ${port} 已被占用（${host}）。请先结束已有 Anvil/其它进程，或单独使用「仅 rpc / 仅前端」脚本。`,
          ),
        )
      } else {
        reject(err)
      }
    })
    srv.listen(port, host, () => {
      srv.close((closeErr) => {
        if (closeErr) {
          reject(closeErr)
        } else {
          resolve(undefined)
        }
      })
    })
  })
}

function waitForTcp(host, port, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  return new Promise((resolvePromise, reject) => {
    function attempt() {
      if (Date.now() > deadline) {
        reject(new Error(`超时 ${timeoutMs}ms：仍未监听 ${host}:${port}`))
        return
      }
      const socket = net.createConnection({ host, port }, () => {
        socket.destroy()
        resolvePromise()
      })
      socket.on('error', () => {
        socket.destroy()
        setTimeout(attempt, 300)
      })
    }
    attempt()
  })
}

const repoRoot = resolveRepoRoot()
const yarnCli = findYarnCli(repoRoot)
if (!yarnCli) {
  console.error('[dev-anvil-stack] 未找到 .yarn/releases/*.cjs，请在 monorepo 根目录执行。')
  process.exit(1)
}

const forkScript = join(scriptDir, 'run-anvil-fork.mjs')
const anvilArgs = [forkScript, anvilMode, '--pinned']

console.log('[dev-anvil-stack] repoRoot=', repoRoot)

async function main() {
  try {
    await assertPortFree(anvilListenPort, '127.0.0.1')
  } catch (e) {
    console.error('[dev-anvil-stack]', e instanceof Error ? e.message : e)
    process.exit(1)
  }

  console.log('[dev-anvil-stack] 启动 Anvil (' + anvilMode + '):', anvilArgs.join(' '))

  const anvil = spawn(process.execPath, anvilArgs, {
    cwd: repoRoot,
    stdio: 'inherit',
    windowsHide: true,
  })

  const children = [anvil]

  function killAll(code = 0) {
    for (const c of children) {
      try {
        if (c && !c.killed && c.pid) {
          c.kill('SIGTERM')
        }
      } catch {
        /* ignore */
      }
    }
    process.exit(code)
  }

  process.on('SIGINT', () => {
    console.error('\n[dev-anvil-stack] SIGINT，结束子进程…')
    killAll(0)
  })
  process.on('SIGTERM', () => killAll(0))

  anvil.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      console.error('[dev-anvil-stack] Anvil 退出码:', code)
      killAll(code ?? 1)
    }
  })

  await waitForTcp('127.0.0.1', anvilListenPort, 120_000)
  console.log(`[dev-anvil-stack] ${anvilListenPort} 已就绪`)

  /** rpc-stub 专用端口；4000 留给完整后端（GraphQL / Trading 等），避免整页 /api 打到仅含 POST /api/rpc 的 stub。 */
  const rpcStubPort = 4001

  try {
    await assertPortFree(rpcStubPort, '127.0.0.1')
  } catch (e) {
    console.error('[dev-anvil-stack]', e instanceof Error ? e.message : e)
    killAll(1)
    return
  }

  console.log('[dev-anvil-stack] 启动 rpc-stub（BACKEND_PORT=' + rpcStubPort + '）…')

  const rpc = spawn(process.execPath, [yarnCli, 'workspace', 'backend', 'dev:rpc-stub:anvil'], {
    cwd: repoRoot,
    stdio: 'inherit',
    windowsHide: true,
    env: { ...process.env, BACKEND_PORT: String(rpcStubPort) },
  })
  children.push(rpc)

  rpc.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      console.error('[dev-anvil-stack] rpc-stub 退出码:', code)
      killAll(code ?? 1)
    }
  })

  await waitForTcp('127.0.0.1', rpcStubPort, 120_000)
  console.log(`[dev-anvil-stack] ${rpcStubPort}（rpc-stub）已就绪；GraphQL 等需另起完整 backend:4000`)

  if (noWeb) {
    console.log('[dev-anvil-stack] --no-web：不启动 CRA。Ctrl+C 结束 Anvil + rpc-stub。')
    await new Promise(() => {})
    return
  }

  console.log('[dev-anvil-stack] 启动 CRA（yarn workspace @uniswap/interface start）…')
  const web = spawn(
    process.execPath,
    [yarnCli, 'workspace', '@uniswap/interface', 'start'],
    {
      cwd: repoRoot,
      stdio: 'inherit',
      windowsHide: true,
      env: {
        ...process.env,
        NODE_OPTIONS: '--no-deprecation --max-old-space-size=12288',
        REACT_APP_DEV_RPC_STUB_URL: `http://127.0.0.1:${rpcStubPort}`,
      },
    },
  )
  children.push(web)

  web.on('exit', (code) => {
    console.error('[dev-anvil-stack] CRA 退出码:', code)
    killAll(code ?? 0)
  })

  await new Promise((r) => web.on('exit', r))
}

main().catch((e) => {
  console.error('[dev-anvil-stack]', e instanceof Error ? e.message : e)
  process.exit(1)
})
