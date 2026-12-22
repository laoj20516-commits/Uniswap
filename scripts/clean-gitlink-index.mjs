#!/usr/bin/env node
/**
 * Find index entries with mode 160000 (git submodule / gitlink) and convert
 * matching paths to normal tracked trees when the working directory already
 * contains files (vendored layout).
 *
 * For each path:
 * 1. Remove nested `.git` file/dir inside the path (stale submodule marker).
 * 2. `git rm --cached -f <path>` to drop the gitlink from the index.
 * 3. If the path exists on disk and is a non-empty directory, `git add <path>`.
 *
 * Policy: scripts/git-submodules-strategy.md (no root submodules; vendor libs).
 *
 * Usage:
 *   node scripts/clean-gitlink-index.mjs [--dry-run]
 *   node scripts/clean-gitlink-index.mjs --readd <dir> [...]   # after a partial run (Windows: fixes reserved names)
 *   node scripts/clean-gitlink-index.mjs --readd-vendor-packages
 */

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const dryRun = process.argv.includes('--dry-run')
const readdIdx = process.argv.indexOf('--readd')
const readdVendor = process.argv.includes('--readd-vendor-packages')

/** Paths that were historically recorded as gitlinks in this fork (see `git ls-files -s`). */
const VENDOR_GITLINK_PATHS = [
  'packages/default-token-list',
  'packages/ethers-rs-mobile',
  'packages/merkle-distributor',
  'packages/permit2-sdk/lib/forge-std',
  'packages/router-sdk',
  'packages/sdk-core',
  'packages/snapshot-gas-cost',
  'packages/swap-router-contracts',
  'packages/token-list-bridge-utils',
  'packages/token-lists',
  'packages/uniswap-lib',
  'packages/uniswap-v3-subgraph',
  'packages/uniswapx-sdk',
  'packages/universal-router',
  'packages/v2-core',
  'packages/v2-sdk',
  'packages/v3-core',
  'packages/v3-periphery',
  'packages/v3-sdk',
  'packages/v3-staker',
]

/** `git ls-files -s` on large repos exceeds spawnSync default maxBuffer (1 MiB). */
const GIT_MAX_BUFFER = 64 * 1024 * 1024

function git(args, opts = {}) {
  const r = spawnSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: GIT_MAX_BUFFER,
    // Never use shell: true here: on Windows, long `git rm --cached ...` argv lists
    // can be mangled and silently skip removing gitlinks from the index.
    shell: false,
    ...opts,
  })
  return r
}

/**
 * Read `git ls-files -s` output. Some Windows setups pipe the listing to stderr
 * (stdout empty); others use stdout. Prefer whichever side looks like index lines.
 */
function gitLsFilesIndexText(r) {
  const o = r.stdout ?? ''
  const e = r.stderr ?? ''
  if (o.includes('\t')) return o
  if (e.includes('\t')) return e
  return `${o}\n${e}`
}

function listGitlinks() {
  const r = git(['ls-files', '-s'])
  if (r.status !== 0) {
    console.error(r.stderr || r.stdout)
    process.exit(r.status ?? 1)
  }
  const paths = []
  for (const line of gitLsFilesIndexText(r).split('\n')) {
    if (!line.startsWith('160000')) continue
    const tab = line.lastIndexOf('\t')
    if (tab === -1) continue
    paths.push(line.slice(tab + 1))
  }
  return paths
}

function hasAnyFile(dir) {
  try {
    const st = fs.statSync(dir)
    if (!st.isDirectory()) return false
  } catch {
    return false
  }
  const stack = [dir]
  while (stack.length) {
    const d = stack.pop()
    let entries
    try {
      entries = fs.readdirSync(d, { withFileTypes: true })
    } catch {
      continue
    }
    for (const e of entries) {
      const full = path.join(d, e.name)
      if (e.isFile()) return true
      if (e.isDirectory() && e.name !== 'node_modules') stack.push(full)
    }
  }
  return false
}

function removeNestedGit(repoRel) {
  const abs = path.join(ROOT, repoRel)
  const gitMarker = path.join(abs, '.git')
  if (!fs.existsSync(gitMarker)) return
  if (dryRun) {
    console.log('[dry-run] would remove', path.relative(ROOT, gitMarker))
    return
  }
  fs.rmSync(gitMarker, { recursive: true, force: true })
  console.log('removed nested', path.relative(ROOT, gitMarker))
}

const WIN_RESERVED = new Set([
  'con',
  'prn',
  'aux',
  'nul',
  'com1',
  'com2',
  'com3',
  'com4',
  'com5',
  'com6',
  'com7',
  'com8',
  'com9',
  'lpt1',
  'lpt2',
  'lpt3',
  'lpt4',
  'lpt5',
  'lpt6',
  'lpt7',
  'lpt8',
  'lpt9',
])

function isWindowsReservedFilename(filename) {
  const { name, ext } = path.parse(filename)
  const base = name.toLowerCase()
  if (WIN_RESERVED.has(base)) return true
  if (/^com[1-9]$/i.test(name)) return true
  if (/^lpt[1-9]$/i.test(name)) return true
  void ext
  return false
}

/** NTFS paths like `\\?\C:\...` allow renaming reserved device names (e.g. `nul`). */
function winLongAbs(absPath) {
  const abs = path.resolve(absPath)
  if (abs.startsWith('\\\\?\\')) return abs
  return `\\\\?\\${abs}`
}

/**
 * Rename files whose names are reserved on Windows so `git add` can open them.
 * Upstream repos sometimes ship a test file named `nul` (valid on Unix only).
 */
function renameWindowsReservedUnder(repoRel) {
  if (process.platform !== 'win32' || dryRun) return
  const rootAbs = path.join(ROOT, repoRel)
  if (!fs.existsSync(rootAbs)) return

  const stack = [rootAbs]
  while (stack.length) {
    const dir = stack.pop()
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const e of entries) {
      const full = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name === 'node_modules' || e.name === '.git') continue
        stack.push(full)
        continue
      }
      if (!isWindowsReservedFilename(e.name)) continue
      const destName = `_git_windows_reserved_${e.name}`
      const dest = path.join(dir, destName)
      if (fs.existsSync(dest)) continue
      try {
        fs.renameSync(winLongAbs(full), winLongAbs(dest))
        console.log('renamed (Windows reserved):', path.relative(ROOT, full), '->', path.relative(ROOT, dest))
      } catch (err) {
        console.warn('could not rename reserved path', path.relative(ROOT, full), err.message)
      }
    }
  }
}

function runReaddDirs(dirs) {
  const list = dirs.filter(Boolean)
  if (list.length === 0) {
    console.error('No directories to re-add.')
    process.exit(1)
  }
  if (dryRun) {
    console.log('[dry-run] would --readd:', list.join(', '))
    process.exit(0)
  }
  for (const p of list) {
    renameWindowsReservedUnder(p)
  }
  for (const p of list) {
    const add = git(['add', p])
    if (add.status !== 0) {
      console.error(`git add failed for ${p}:`, add.stderr || add.stdout)
      process.exit(add.status ?? 1)
    }
  }
  console.log(`\n--readd: staged ${list.length} tree(s).`)
}

if (readdVendor) {
  runReaddDirs(VENDOR_GITLINK_PATHS)
  process.exit(0)
}

if (readdIdx !== -1) {
  const dirs = process.argv.slice(readdIdx + 1).filter((a) => a && !a.startsWith('-'))
  if (dirs.length === 0) {
    console.error('Usage: node scripts/clean-gitlink-index.mjs --readd <relative-dir> [...]')
    process.exit(1)
  }
  runReaddDirs(dirs)
  process.exit(0)
}

const paths = listGitlinks()
if (paths.length === 0) {
  console.log('No gitlink (160000) entries in index.')
  console.log('Tip: if submodule removal left D + ?? trees unstaged, run: node scripts/clean-gitlink-index.mjs --readd-vendor-packages')
  process.exit(0)
}

console.log(`Found ${paths.length} gitlink path(s) in index:`)
for (const p of paths) console.log(' ', p)

if (dryRun) {
  console.log('\n[dry-run] no changes.')
  process.exit(0)
}

for (const p of paths) {
  removeNestedGit(p)
}

for (const p of paths) {
  const rm = git(['rm', '--cached', '-f', p])
  if (rm.status !== 0) {
    console.error(`git rm --cached failed for ${p}:`, rm.stderr || rm.stdout)
    process.exit(rm.status ?? 1)
  }
}
console.log('\ngit rm --cached -f (per path; gitlinks dropped from index)')

const toAdd = paths.filter((p) => {
  const abs = path.join(ROOT, p)
  return hasAnyFile(abs)
})

if (toAdd.length === 0) {
  console.log('No on-disk directories to re-add (empty paths?).')
  process.exit(0)
}

for (const p of toAdd) {
  renameWindowsReservedUnder(p)
}

for (const p of toAdd) {
  const add = git(['add', p])
  if (add.status !== 0) {
    console.error(`git add failed for ${p}:`, add.stderr || add.stdout)
    process.exit(add.status ?? 1)
  }
}

console.log(`\ngit add (${toAdd.length} path(s)) as normal trees.`)

const checkR = git(['ls-files', '-s'])
if (checkR.status !== 0) {
  console.error(checkR.stderr || checkR.stdout)
  process.exit(checkR.status ?? 1)
}
const check = gitLsFilesIndexText(checkR)
/** Mode is the first column of `git ls-files -s` (e.g. 100644, 160000). */
const remaining = check.split('\n').filter((l) => {
  const mode = l.trim().split(/\s+/)[0]
  return mode === '160000'
})
if (remaining.length) {
  console.warn('\nWarning: still gitlink in index:')
  remaining.forEach((l) => console.warn(' ', l))
  process.exit(1)
}

console.log('\nOK: no 160000 entries remain in index.')
