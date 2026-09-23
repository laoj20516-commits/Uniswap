/**
 * Sync Deploy*.s.sol from Uniswap/universal-router (main) into this package.
 * Preserves `spokePool` and full RouterParameters (Across-compatible).
 *
 * Usage:
 *   node scripts/sync-official-deploy-parameters.mjs
 *   node scripts/sync-official-deploy-parameters.mjs --dry-run
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const OUT_DIR = path.join(ROOT, 'script', 'deployParameters')
const UPSTREAM_API =
  'https://api.github.com/repos/Uniswap/universal-router/contents/script/deployParameters'
const SYNC_DEPLOY = path.join(ROOT, 'scripts', 'sync-deploy-scripts.mjs')

function normalizeFormatting(source) {
  return source.replace(/\r\n/g, '\n').trimEnd() + '\n'
}

async function fetchDeployFileList() {
  const res = await fetch(UPSTREAM_API, {
    headers: { Accept: 'application/vnd.github+json' },
  })
  if (!res.ok) throw new Error(`GitHub API ${res.status}: ${UPSTREAM_API}`)
  const entries = await res.json()
  return entries
    .filter((e) => e.name?.startsWith('Deploy') && e.name.endsWith('.s.sol'))
    .map((e) => ({ name: e.name, url: e.download_url }))
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const files = await fetchDeployFileList()
  let updated = 0
  let skipped = 0

  for (const { name, url } of files) {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`Failed to download ${name}`)
    const body = normalizeFormatting(await res.text())
    const outPath = path.join(OUT_DIR, name)

    if (fs.existsSync(outPath)) {
      const existing = normalizeFormatting(fs.readFileSync(outPath, 'utf8'))
      if (existing === body) {
        skipped++
        continue
      }
    }

    if (dryRun) {
      console.log(`[dry-run] would write ${name}`)
    } else {
      fs.writeFileSync(outPath, body)
      console.log(`[sync-official] wrote ${name}`)
    }
    updated++
  }

  console.log(`[sync-official] ${updated} updated, ${skipped} unchanged (${files.length} upstream files)`)

  if (!dryRun && updated > 0) {
    spawnSync(process.execPath, [SYNC_DEPLOY], { cwd: ROOT, stdio: 'inherit' })
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
