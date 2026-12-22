/**
 * Playwright globalTeardown：结束由 globalSetup 拉起的 Anvil（后端由 webServer 自动关停）。
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const pidPath = path.join(__dirname, 'test-results', '.playwright-anvil-pid')

export default async function globalTeardown() {
  let pidStr
  try {
    pidStr = await fs.readFile(pidPath, 'utf8')
  } catch {
    return
  }

  const pid = Number.parseInt(pidStr.trim(), 10)
  if (!Number.isFinite(pid) || pid <= 0) {
    await fs.unlink(pidPath).catch(() => {})
    return
  }

  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { shell: true, stdio: 'ignore' })
    } else {
      try {
        process.kill(pid, 'SIGTERM')
      } catch {
        /* ignore ESRCH */
      }
    }
  } finally {
    await fs.unlink(pidPath).catch(() => {})
  }
}
