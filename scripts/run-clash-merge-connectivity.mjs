/**
 * Runs the user-local Clash Merge connectivity script so `yarn proxy:smoke:*` works from the repo
 * without hard-coding absolute paths. Resolves: %USERPROFILE%/Scripts/clash-merge/clash-merge-connectivity.mjs
 *
 * When the current interpreter is an IDE-bundled `helpers/node`, spawns the same script with a
 * standalone Node (see Scripts/clash-merge/resolve-official-node.mjs) so `node:undici` is preferred.
 *
 * Default HTTP proxy for smoke:http: reads Clash Verge `mixed-port` (e.g. http://127.0.0.1:7897)
 * via config/clash-verge-rev/mihomo-runtime-from-verge.cjs when CLASH_MERGE_TEST_HTTP_PROXY is unset.
 */
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const require = createRequire(import.meta.url)
const target = join(homedir(), 'Scripts', 'clash-merge', 'clash-merge-connectivity.mjs')
const resolverPath = join(homedir(), 'Scripts', 'clash-merge', 'resolve-official-node.mjs')

function buildChildEnv() {
  const env = { ...process.env }
  try {
    const { applyVergeRuntimeToEnv } = require('../config/clash-verge-rev/mihomo-runtime-from-verge.cjs')
    applyVergeRuntimeToEnv()
    if (
      !env.CLASH_MERGE_TEST_HTTP_PROXY &&
      !env.HTTP_PROXY &&
      !env.HTTPS_PROXY &&
      process.env.MIHOMO_MIXED_PROXY
    ) {
      env.CLASH_MERGE_TEST_HTTP_PROXY = process.env.MIHOMO_MIXED_PROXY
    }
  } catch {
    // Verge config optional when only running structure checks
  }
  return env
}

async function main() {
  if (!existsSync(target)) {
    console.error('[fail] Missing connectivity script:', target)
    console.error('Expected: %USERPROFILE%\\Scripts\\clash-merge\\clash-merge-connectivity.mjs (npm install there for undici).')
    process.exit(1)
  }

  let nodeExe = process.execPath
  if (existsSync(resolverPath)) {
    const mod = await import(pathToFileURL(resolverPath).href)
    if (typeof mod.resolvePreferredNodeExecPath === 'function') {
      nodeExe = mod.resolvePreferredNodeExecPath(process.execPath)
    }
  }

  const args = [target, ...process.argv.slice(2)]
  const r = spawnSync(nodeExe, args, { stdio: 'inherit', env: buildChildEnv() })
  process.exit(r.status === null ? 1 : r.status ?? 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
