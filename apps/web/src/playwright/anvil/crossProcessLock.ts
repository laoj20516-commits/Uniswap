import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const LOCK_DIR = path.join(os.tmpdir(), 'uniswap-interface-playwright-anvil.lock')
const POLL_MS = 50
/** If a worker dies without release, the lock dir can block all Anvil tests forever; reclaim after this age. */
const STALE_LOCK_MS = 3 * 60 * 1000
/** Must stay above worst-case Playwright per-test timeout so lock acquisition fails loudly, not via generic test timeout. */
const MAX_LOCK_WAIT_MS = 240_000

/**
 * Serializes access to the single local Anvil (127.0.0.1:8545) across Playwright worker processes.
 * Stale locks (crashed workers) are removed after {@link STALE_LOCK_MS}.
 */
export async function acquireAnvilCrossProcessLock(): Promise<void> {
  const started = Date.now()
  for (;;) {
    try {
      await fs.mkdir(LOCK_DIR, { recursive: false })
      try {
        await fs.writeFile(path.join(LOCK_DIR, 'pid'), String(process.pid), 'utf8')
      } catch {
        // best-effort; lock dir ownership is what matters
      }
      return
    } catch {
      try {
        const stat = await fs.stat(LOCK_DIR)
        if (Date.now() - stat.mtimeMs > STALE_LOCK_MS) {
          await fs.rm(LOCK_DIR, { recursive: true, force: true })
          continue
        }
      } catch {
        // lock dir disappeared; retry mkdir
      }
      if (Date.now() - started > MAX_LOCK_WAIT_MS) {
        throw new Error(
          `acquireAnvilCrossProcessLock: waited >${MAX_LOCK_WAIT_MS}ms (${LOCK_DIR}). Remove stale lock or reduce parallel Anvil tests.`,
        )
      }
      await new Promise((r) => setTimeout(r, POLL_MS))
    }
  }
}

export async function releaseAnvilCrossProcessLock(): Promise<void> {
  try {
    await fs.rm(LOCK_DIR, { recursive: true, force: true })
  } catch {
    // ignore
  }
}
