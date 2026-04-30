#!/usr/bin/env node
/* eslint-env node */
/**
 * Ensure no `package.json` script runs `craco test` with a Jest-style `--config` / `-c`.
 * `react-scripts/scripts/test.js` always appends its own `--config` (inline JSON); a second
 * file `--config` breaks Jest (`argv.config.match is not a function`). Use `jest --config=…`
 * in a separate process instead (see `apps/web/jest.config.cjs`).
 *
 * Usage:
 *   node packages/eslint-config/scripts/verify-craco-test-no-jest-config.cjs
 *     → all roots in `verify-craco-test-no-jest-config.manifest.json`
 *   node …/verify-craco-test-no-jest-config.cjs --packageRoot apps/web
 *     → single workspace (typical from that app’s `yarn lint`)
 *   node …/verify-craco-test-no-jest-config.cjs apps/extension apps/mobile
 *     → explicit list (positional, repo-relative roots)
 *
 * Env: `CRACO_TEST_VERIFY_ROOTS=apps/web,apps/extension` overrides manifest + default roots.
 */
'use strict'

const fs = require('fs')
const path = require('path')

const repoRoot = path.join(__dirname, '../../..')
const manifestPath = path.join(__dirname, 'verify-craco-test-no-jest-config.manifest.json')

/** Jest-style --config / -c (file path), not unrelated flags. */
const hasJestConfigFlag = (s) => /--config(\s|=)/.test(s) || /(?:^|\s)-c(\s|=)/.test(s)

function readManifestRoots() {
  try {
    const raw = fs.readFileSync(manifestPath, 'utf8')
    const data = JSON.parse(raw)
    if (Array.isArray(data.packageRoots) && data.packageRoots.length > 0) {
      return data.packageRoots
    }
  } catch {
    /* fall through */
  }
  return ['apps/web']
}

function parseRoots(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(`Usage: verify-craco-test-no-jest-config.cjs [--packageRoot <dir>] … | [<repoRelativeRoot> …]

Default: all packageRoots from verify-craco-test-no-jest-config.manifest.json
Env:     CRACO_TEST_VERIFY_ROOTS=apps/web,apps/extension`)
    process.exit(0)
  }
  const env = process.env.CRACO_TEST_VERIFY_ROOTS
  if (env && env.trim()) {
    return env
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  }
  const roots = []
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--packageRoot' && argv[i + 1]) {
      roots.push(argv[++i])
    } else if (!argv[i].startsWith('-')) {
      roots.push(argv[i])
    }
  }
  if (roots.length > 0) {
    return roots
  }
  return readManifestRoots()
}

function verifyPackageJson(pkgPath, label) {
  let pkg
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
  } catch (e) {
    console.error(`[verify-craco-test-no-jest-config] could not read ${pkgPath}:`, e.message)
    return true
  }
  let failed = false
  for (const [name, script] of Object.entries(pkg.scripts || {})) {
    if (typeof script !== 'string' || !script.includes('craco test')) {
      continue
    }
    const segments = script.split('&&').map((x) => x.trim())
    for (const seg of segments) {
      if (!seg.includes('craco test')) {
        continue
      }
      if (hasJestConfigFlag(seg)) {
        console.error(
          `[verify-craco-test-no-jest-config] ${label} script "${name}" runs \`craco test\` with --config/-c.\n` +
            `  Use plain \`jest --config=…\` for alternate configs; do not pass file --config to craco test.\n` +
            `  Segment: ${seg.slice(0, 200)}${seg.length > 200 ? '…' : ''}`,
        )
        failed = true
      }
    }
  }
  return failed
}

const argv = process.argv.slice(2)
const roots = parseRoots(argv)
let anyFailed = false
for (const root of roots) {
  const pkgPath = path.join(repoRoot, root, 'package.json')
  if (!fs.existsSync(pkgPath)) {
    console.warn(`[verify-craco-test-no-jest-config] skip missing ${pkgPath}`)
    continue
  }
  if (verifyPackageJson(pkgPath, `${root}/package.json`)) {
    anyFailed = true
  }
}

if (anyFailed) {
  process.exit(1)
}
