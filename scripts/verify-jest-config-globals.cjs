#!/usr/bin/env node
/* eslint-env node */
/**
 * Ensures every Jest config file either:
 * - merges `config/jest-presets/jest/globals.js` via `withJestGlobals` / `getJestGlobalsInner`, or
 * - `require()`s the shared monorepo `jest-preset` (or uses `preset` pointing at `jest-presets/jest/backend`), or
 * - only spreads a local base config that itself satisfies the above (resolved recursively).
 *
 * Usage: `node scripts/verify-jest-config-globals.cjs` (repo root), or
 * `yarn workspace backend verify:jest-config-globals` / `yarn verify:jest-config-globals`.
 * Covers `backend/jest.config.js` and `backend/jest.open-handles.config.mjs` (preset →
 * `config/jest-presets/jest/backend` → `withJestGlobals`). Exit 1 on failure.
 */
'use strict'

const fs = require('fs')
const path = require('path')

const REPO_ROOT = path.join(__dirname, '..')

const IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'coverage',
  '.turbo',
  '.next',
])

/** @param {string} basename */
function isJestConfigFilename(basename) {
  if (!/\.(js|cjs|mjs|ts)$/.test(basename)) {
    return false
  }
  if (basename.startsWith('jest.config')) {
    return true
  }
  if (basename.includes('jest.open-handles.config')) {
    return true
  }
  // e.g. jest.permit2-integration.open-handles.config.cjs
  if (basename.startsWith('jest.') && basename.includes('.config.')) {
    return true
  }
  return false
}

/**
 * @param {string} dir
 * @param {string[]} out
 */
function collectJestConfigs(dir, out) {
  let entries
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const ent of entries) {
    if (ent.name.startsWith('.')) {
      continue
    }
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) {
      if (IGNORE_DIRS.has(ent.name)) {
        continue
      }
      collectJestConfigs(p, out)
    } else if (isJestConfigFilename(ent.name)) {
      out.push(p)
    }
  }
}

/**
 * @param {string} content
 */
function hasDirectCompliance(content) {
  if (/\bwithJestGlobals\b/.test(content) || /\bgetJestGlobalsInner\b/.test(content)) {
    return true
  }
  // backend / routing-api style preset folder
  if (/jest-presets[\\/]jest[\\/]backend/.test(content)) {
    return true
  }
  // require('…/jest-preset') or require("…jest-preset") — trailing quote or paren
  if (/require\s*\(\s*['"][^'"]*jest-preset/.test(content)) {
    return true
  }
  if (/from\s+['"][^'"]*jest-preset/.test(content)) {
    return true
  }
  return false
}

/**
 * Local `./jest.config…` refs that delegate to another file in the same package.
 * @param {string} content
 * @returns {string[]}
 */
function extractLocalJestBaseRefs(content) {
  const refs = new Set()
  const rRequire = /require\s*\(\s*['"](\.\/[^'"]*jest\.config[^'"]*)['"]\s*\)/g
  const rFrom = /from\s+['"](\.\/[^'"]*jest\.config[^'"]*)['"]/g
  let m
  while ((m = rRequire.exec(content))) {
    refs.add(m[1])
  }
  while ((m = rFrom.exec(content))) {
    refs.add(m[1])
  }
  return [...refs]
}

/**
 * @param {string} filePath
 * @param {Set<string>} visited
 * @returns {boolean}
 */
function fileCompliant(filePath, visited) {
  const norm = path.normalize(filePath)
  if (visited.has(norm)) {
    return false
  }
  visited.add(norm)

  let content
  try {
    content = fs.readFileSync(norm, 'utf8')
  } catch {
    return false
  }

  if (hasDirectCompliance(content)) {
    return true
  }

  const refs = extractLocalJestBaseRefs(content)
  const dir = path.dirname(norm)
  for (const rel of refs) {
    const target = path.resolve(dir, rel)
    if (fs.existsSync(target) && fileCompliant(target, visited)) {
      return true
    }
  }

  return false
}

function main() {
  const files = []
  collectJestConfigs(REPO_ROOT, files)
  files.sort()

  const failures = []
  for (const f of files) {
    if (fileCompliant(f, new Set())) {
      continue
    }
    failures.push(path.relative(REPO_ROOT, f))
  }

  if (failures.length > 0) {
    console.error(
      '[verify-jest-config-globals] The following Jest config files do not merge monorepo globals (withJestGlobals / getJestGlobalsInner / jest-preset / backend preset) or inherit from a compliant local base:\n',
    )
    for (const f of failures) {
      console.error(`  - ${f}`)
    }
    console.error(
      '\nFix: use `withJestGlobals` from `config/jest-presets/jest/with-jest-globals.cjs`, or `getJestGlobalsInner` in craco, or `require(\'../../config/jest-presets/jest/jest-preset\')`, or `preset` → `jest-presets/jest/backend`. Thin wrappers may `require(\'./jest.config.cjs\')` only if that base is compliant.\n',
    )
    process.exit(1)
  }

  console.log(`[verify-jest-config-globals] OK (${files.length} config file(s))`)
}

main()
