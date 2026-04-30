/**
 * Playwright globalSetup：仅 Anvil :8545（PLAYWRIGHT_SKIP_ANVIL 跳过）。
 * 后端由 playwright.config.ts 的 webServer 拉起，stdout/stderr 会打到当前终端，便于边跑边看。
 */
import { spawn } from 'node:child_process'
import fsPromises from 'node:fs/promises'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
/** 供 run-anvil-fork.mjs 定位 .env.defaults（不依赖子进程 cwd / Playwright 工作目录） */
const monorepoRoot = path.resolve(__dirname, '..', '..')

const ANVIL_HOST = '127.0.0.1'
const ANVIL_PORT = 8545
const ANVIL_START_TIMEOUT_MS = 120000

const anvilPidPath = path.join(__dirname, 'test-results', '.playwright-anvil-pid')

function portOpen(host, port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port }, () => {
      socket.end()
      resolve(true)
    })
    socket.on('error', () => resolve(false))
  })
}

/**
 * @param {{ exitCode: number | null; signalCode: NodeJS.Signals | null; pid?: number }} child
 */
async function waitForAnvil(child) {
  const deadline = Date.now() + ANVIL_START_TIMEOUT_MS
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(
        `[playwright-global-setup] run-anvil-fork.mjs exited before Anvil listened (pid=${child.pid}, code=${child.exitCode}, signal=${child.signalCode}). ` +
          `Check: Foundry anvil installed (anvil --version), ANVIL_PATH, ANVIL_FORK_URL / QuickNode / ETH_RPC_URL in .env.defaults. ` +
          `Run manually: node scripts/run-anvil-fork.mjs mainnet --pinned`,
      )
    }
    if (await portOpen(ANVIL_HOST, ANVIL_PORT)) {
      return
    }
    await new Promise((r) => setTimeout(r, 400))
  }
  throw new Error(
    `[playwright-global-setup] Anvil did not accept connections on ${ANVIL_HOST}:${ANVIL_PORT} within ${ANVIL_START_TIMEOUT_MS}ms. ` +
      `If run-anvil-fork is still running, fork RPC may be slow or blocked; otherwise see logs above. ` +
      `Skip Anvil tests: PLAYWRIGHT_SKIP_ANVIL=1`,
  )
}

export default async function globalSetup() {
  const skip =
    process.env.PLAYWRIGHT_SKIP_ANVIL === '1' || process.env.PLAYWRIGHT_SKIP_ANVIL === 'true'
  if (skip) {
    console.log('[playwright-global-setup] PLAYWRIGHT_SKIP_ANVIL: not starting Anvil')
    return
  }

  if (await portOpen(ANVIL_HOST, ANVIL_PORT)) {
    console.log('[playwright-global-setup] Anvil already listening on', `${ANVIL_HOST}:${ANVIL_PORT}`)
    return
  }

  const script = path.join(__dirname, 'scripts', 'run-anvil-fork.mjs')
  // 必须 inherit：run-anvil-fork.mjs 里 anvil 使用 stdio:'inherit'。若此处为 ignore，Windows 上子进程无有效 tty/管道，anvil 常起不来或立刻退出。
  const child = spawn(process.execPath, [script, 'mainnet', '--pinned'], {
    cwd: __dirname,
    stdio: 'inherit',
    detached: true,
    windowsHide: true,
    env: { ...process.env, UNISWAP_MONOREPO_ROOT: monorepoRoot },
  })

  child.on('error', (err) => {
    console.error('[playwright-global-setup] Failed to spawn Anvil:', err.message)
  })

  child.unref()

  await fsPromises.mkdir(path.dirname(anvilPidPath), { recursive: true })
  await fsPromises.writeFile(anvilPidPath, String(child.pid), 'utf8')

  await waitForAnvil(child)
  console.log('[playwright-global-setup] Started Anvil via run-anvil-fork.mjs (pid', child.pid, ')')
}
