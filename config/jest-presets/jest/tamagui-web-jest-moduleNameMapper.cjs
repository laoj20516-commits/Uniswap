/* eslint-env node */
/**
 * Tamagui + Jest: resolve **web** CJS without changing global `customExportConditions`.
 *
 * **Problem**
 * - Shared Jest preset sets `testEnvironmentOptions.customExportConditions` to include `react-native`.
 * - Many `@tamagui/*` packages use `package.json#exports` where `react-native` and often `default` point at
 *   native artifacts — `isWeb` from `@tamagui/constants` is `false` in tests.
 * - Broadly changing export conditions globally breaks unrelated packages (e.g. `dedent` + ESM).
 *
 * **Approach**
 * - Map each `@tamagui/<pkg>` root import to `dist/cjs/index.cjs` under the **same** install that Node would
 *   resolve from your app. Paths come from `require.resolve('@tamagui/<pkg>/package.json', { paths: resolveRoots })`
 *   — same as the runtime resolver — then `join(<pkgRoot>, 'dist/cjs/index.cjs')`. No hand-built `node_modules/...`
 *   strings (except joining under an already-resolved package root).
 *
 * **Discovery**
 * - Anchor with `require.resolve('@tamagui/constants/package.json', { paths })`, derive `@tamagui` scope dir,
 *   `readdir` package names. Optional packages are skipped if resolve or `index.cjs` is missing.
 *
 * @param {{ resolveRoots: string[] }} options
 * @param {string[]} options.resolveRoots — Absolute dirs passed to `require.resolve(..., { paths })`, e.g.
 *   `[ join(__dirname, '..') ]` for `apps/web` + optional monorepo root so hoisted installs resolve.
 * @returns {Record<string, string>} Jest `moduleNameMapper` fragment
 */
const fs = require('fs')
const path = require('path')

function escapeForJestMapperKeyRe(scopeName) {
  return scopeName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** @param {{ resolveRoots: string[] }} options */
function getTamaguiWebJestModuleNameMapper({ resolveRoots }) {
  if (!Array.isArray(resolveRoots) || resolveRoots.length === 0) {
    return {}
  }

  const roots = resolveRoots.map((r) => path.resolve(r)).filter((p) => {
    try {
      return fs.existsSync(p)
    } catch {
      return false
    }
  })
  if (roots.length === 0) {
    return {}
  }

  let tamaguiScopeDir
  try {
    const anchor = require.resolve('@tamagui/constants/package.json', { paths: roots })
    tamaguiScopeDir = path.dirname(path.dirname(anchor))
  } catch {
    return {}
  }

  if (!fs.existsSync(tamaguiScopeDir) || !fs.statSync(tamaguiScopeDir).isDirectory()) {
    return {}
  }

  /** @type {Record<string, string>} */
  const mapper = {}

  for (const ent of fs.readdirSync(tamaguiScopeDir, { withFileTypes: true })) {
    if (!ent.isDirectory()) {
      continue
    }
    const pkg = ent.name
    const key = `^@tamagui/${escapeForJestMapperKeyRe(pkg)}$`
    if (mapper[key] !== undefined) {
      continue
    }
    let pkgRoot
    try {
      pkgRoot = path.dirname(require.resolve(`@tamagui/${pkg}/package.json`, { paths: roots }))
    } catch {
      continue
    }
    const cjs = path.join(pkgRoot, 'dist', 'cjs', 'index.cjs')
    if (fs.existsSync(cjs)) {
      mapper[key] = cjs
    }
  }

  return mapper
}

module.exports = { getTamaguiWebJestModuleNameMapper }
