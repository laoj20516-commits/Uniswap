#!/usr/bin/env node
/**
 * Ensures every `patch:...@./.yarn/patches/foo.patch` in root package.json `resolutions`
 * points to an existing file under `.yarn/patches/`. Exits 1 on mismatch.
 * Optional: list `.yarn/patches/*.patch` not referenced by any resolution (informational).
 *
 * Invoked from root `package.json` `postinstall` (`yarn verify:yarn-patches`). CI workflows
 * should not duplicate this unless `yarn install` is run with `--ignore-scripts`.
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const pkgPath = path.join(repoRoot, 'package.json')
const patchesDir = path.join(repoRoot, '.yarn', 'patches')

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'))
const resolutions = pkg.resolutions || {}

const referenced = new Set()
const missing = []

for (const value of Object.values(resolutions)) {
  if (typeof value !== 'string' || !value.includes('#./.yarn/patches/')) continue
  const m = value.match(/#(\.\/\.yarn\/patches\/[^#]+\.patch)/)
  if (!m) continue
  const rel = m[1]
  const abs = path.join(repoRoot, rel)
  referenced.add(rel.replace(/^\.\//, ''))
  if (!fs.existsSync(abs)) {
    missing.push({ resolution: value, expected: rel })
  }
}

if (missing.length) {
  console.error('Missing patch files referenced in package.json resolutions:')
  for (const { expected, resolution } of missing) {
    console.error(`  - ${expected}\n    from: ${resolution}`)
  }
  process.exit(1)
}

let unreferenced = []
if (fs.existsSync(patchesDir)) {
  const onDisk = fs
    .readdirSync(patchesDir)
    .filter((f) => f.endsWith('.patch'))
    .map((f) => path.join('.yarn', 'patches', f).replace(/\\/g, '/'))
  unreferenced = onDisk.filter((p) => !referenced.has(p))
  if (unreferenced.length) {
    console.warn(
      '[verify-yarn-patch-files] Patch files on disk not referenced by root resolutions (remove or wire in package.json):',
    )
    for (const p of unreferenced.sort()) {
      console.warn(`  - ${p}`)
    }
  }
}

console.log(
  unreferenced.length
    ? '[verify-yarn-patch-files] Resolution paths OK (see unreferenced warnings above).'
    : '[verify-yarn-patch-files] OK — all .yarn/patches files are referenced by resolutions.',
)
