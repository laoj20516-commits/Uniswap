/**
 * Runs the user-local Clash Merge connectivity script so `yarn proxy:smoke:*` works from the repo
 * without hard-coding absolute paths. Resolves: %USERPROFILE%/Scripts/clash-merge/clash-merge-connectivity.mjs
 *
 * When the current interpreter is an IDE-bundled `helpers/node`, spawns the same script with a
 * standalone Node (see Scripts/clash-merge/resolve-official-node.mjs) so `node:undici` is preferred.
 */
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const target = join(homedir(), 'Scripts', 'clash-merge', 'clash-merge-connectivity.mjs')
const resolverPath = join(homedir(), 'Scripts', 'clash-merge', 'resolve-official-node.mjs')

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
  const r = spawnSync(nodeExe, args, { stdio: 'inherit', env: process.env })
  process.exit(r.status === null ? 1 : r.status ?? 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
