#!/usr/bin/env node
/**
 * Copy `connectRestFixtures.manifest.json` → `outFile` entries from
 *   packages/uniswap/src/data/rest/fixtures/generated/
 * to
 *   apps/web/public/connect-rest-fixtures/
 * (same basename; for `REACT_APP_CONNECT_REST_EXPLORE_FIXTURE` runtime fetch).
 * Also copies `_fixture-index.json` when present (Pools hooks gate on this list).
 *
 * Usage (repo root):
 *   yarn workspace uniswap copy:connect-rest-fixtures-to-web
 *   yarn workspace uniswap copy:connect-rest-fixtures-to-web -- --only-enabled
 *   yarn workspace uniswap copy:connect-rest-fixtures-to-web -- --strict
 *
 * Prerequisite: `yarn workspace uniswap generate:connect-rest-fixtures` (`-- --all` for ALL_NETWORKS explore; `-- --pools` for PoolsService JSON).
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { resolveConnectRestFixtureOutFile } from './connectRestPoolsFixtureResolveOutFile.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const pkgRoot = join(__dirname, '..')

function getRepoRoot() {
  let dir = pkgRoot
  for (let i = 0; i < 12; i++) {
    if (existsSync(join(dir, 'yarn.lock')) && existsSync(join(dir, 'packages'))) {
      return dir
    }
    const next = join(dir, '..')
    if (next === dir) {
      break
    }
    dir = next
  }
  return join(pkgRoot, '..', '..')
}

const repoRoot = getRepoRoot()
const MANIFEST_PATH = join(pkgRoot, 'src/data/rest/fixtures/connectRestFixtures.manifest.json')
const GENERATED_DIR = join(pkgRoot, 'src/data/rest/fixtures/generated')
const WEB_PUBLIC_FIXTURES = join(repoRoot, 'apps/web/public/connect-rest-fixtures')

function parseArgs(argv) {
  let onlyEnabled = false
  let strict = false
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--only-enabled') {
      onlyEnabled = true
    }
    if (argv[i] === '--strict') {
      strict = true
    }
  }
  return { onlyEnabled, strict }
}

function main() {
  const { onlyEnabled, strict } = parseArgs(process.argv)
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
  const entries = manifest.entries ?? []

  mkdirSync(WEB_PUBLIC_FIXTURES, { recursive: true })

  let copied = 0
  let skipped = 0
  const missing = []

  for (const entry of entries) {
    if (onlyEnabled && entry.enabled !== true) {
      continue
    }
    const name = resolveConnectRestFixtureOutFile(entry)
    if (!name || typeof name !== 'string') {
      continue
    }
    const src = join(GENERATED_DIR, name)
    const dest = join(WEB_PUBLIC_FIXTURES, name)
    if (!existsSync(src)) {
      missing.push(name)
      console.warn(`[copy-connect-rest-fixtures-to-web] skip (not found): ${src}`)
      skipped++
      continue
    }
    copyFileSync(src, dest)
    console.log(`[copy-connect-rest-fixtures-to-web] ${name}`)
    copied++
  }

  const indexName = '_fixture-index.json'
  const indexSrc = join(GENERATED_DIR, indexName)
  const indexDest = join(WEB_PUBLIC_FIXTURES, indexName)
  if (existsSync(indexSrc)) {
    copyFileSync(indexSrc, indexDest)
    console.log(`[copy-connect-rest-fixtures-to-web] ${indexName}`)
    copied++
  }

  console.log(
    `[copy-connect-rest-fixtures-to-web] done: ${copied} copied, ${skipped} missing/skipped` +
      (onlyEnabled ? ' (--only-enabled)' : ''),
  )

  if (strict && missing.length > 0) {
    console.error(
      '[copy-connect-rest-fixtures-to-web] --strict: missing files:',
      missing.join(', '),
    )
    process.exit(1)
  }
}

main()
