/**
 * Playwright loads test files in Node without webpack/craco aliases.
 * Register the same monorepo resolution as Jest (`getMonorepoSdkJestModuleNameMapper`) and
 * `apps/web/tsconfig.json` paths (`uniswap/*`, `utilities/*`, `tsconfig.paths.json` baseUrl: apps/web) so imports like
 * `@uniswap/sdk-core` resolve to `packages/sdk-core/src` (not `dist/index.d.ts`).
 *
 * Loaded via NODE_OPTIONS=-r in package.json `playwright:*` scripts.
 *
 * **permit2-sdk:** Official package exports `types` → `dist/types/*.d.ts` and `require` →
 * `dist/cjs/*.js`. Playwright's TS path rewrite may still emit absolute `dist/types/...d.ts`
 * (from apps/web tsconfig or workspace-packages). Remap those — and relative children loaded
 * with a types parent — onto `dist/cjs` before Node's filesystem resolve.
 */
'use strict'

const fs = require('fs')
const path = require('path')
const Module = require('module')
const { builtinModules } = require('module')

/** `apps/web/playwright` → monorepo root */
const REPO_ROOT = path.resolve(__dirname, '../../..')
const WEB_SRC_DIR = path.resolve(__dirname, '../src')
const WEB_APP_ROOT = path.resolve(__dirname, '..')

const {
  REPO_PACKAGES_DIR,
  getMonorepoSdkWebpackAliases,
} = require(path.join(REPO_ROOT, 'config/monorepo-webpack-sdk-aliases.cjs'))

const sdkAliases = getMonorepoSdkWebpackAliases(REPO_PACKAGES_DIR)
// Playwright runs in Node (CJS require). Official package.json `exports.require` is dist/cjs —
// not webpack's ESM alias and not `dist/types` (tsconfig paths / types condition).
const PERMIT2_CJS_INDEX = path.join(REPO_PACKAGES_DIR, 'permit2-sdk/dist/cjs/src/index.js')
sdkAliases['@uniswap/permit2-sdk'] = PERMIT2_CJS_INDEX
sdkAliases['@laotl5342/permit2-sdk'] = PERMIT2_CJS_INDEX

/**
 * App-local Playwright helpers under `src/playwright/*` (not the npm `playwright` package).
 * Only prefix-match these subtrees so `playwright/lib/...` still resolves to node_modules.
 */
const PLAYWRIGHT_APP_SUBPATHS = ['fixtures', 'mocks', 'anvil', 'utils', 'selectors']

/**
 * App short imports under `src/` — mirrors `tsconfig.paths.json` `"*": ["src/*"]`.
 * Prefer filesystem existence over a hardcoded prefix list so new top-level dirs resolve automatically.
 */
const WEB_SRC_EXTENSIONS = ['', '.ts', '.tsx', '.js', '.jsx', '.json', '/index.ts', '/index.tsx', '/index.js']

/** @param {string} request */
function resolvePlaywrightAppAlias(request) {
  for (const subpath of PLAYWRIGHT_APP_SUBPATHS) {
    const prefix = `playwright/${subpath}`
    if (request === prefix || request.startsWith(`${prefix}/`)) {
      return path.join(WEB_SRC_DIR, 'playwright', request.slice('playwright/'.length))
    }
  }
  return null
}

function resolveCypressFixtureAlias(request) {
  if (request === 'cypress/fixtures' || request.startsWith('cypress/fixtures/')) {
    return path.join(WEB_APP_ROOT, request)
  }
  return null
}

/** @param {string} candidate */
function existingPath(candidate) {
  try {
    if (fs.existsSync(candidate)) {
      return candidate
    }
  } catch {
    // ignore
  }
  return null
}

/** @param {string} request */
function resolveWebAppSrcAlias(request) {
  if (request.startsWith('@/')) {
    return path.join(WEB_SRC_DIR, request.slice(2))
  }
  // Do not hijack scoped packages or node builtins
  if (request.startsWith('@') || request.includes(':')) {
    return null
  }
  const base = path.join(WEB_SRC_DIR, request)
  for (const ext of WEB_SRC_EXTENSIONS) {
    const hit = existingPath(base + ext)
    if (hit) {
      return hit
    }
  }
  return null
}

/** @param {string | undefined} parentFilename */
function isRequestFromWebAppSource(parentFilename) {
  if (!parentFilename) {
    return false
  }
  const normalized = parentFilename.replace(/\\/g, '/')
  return normalized.includes('/apps/web/src/')
}

/** @param {string} request */
function isNodeBuiltinModule(request) {
  const bare = request.startsWith('node:') ? request.slice(5) : request
  return builtinModules.includes(bare)
}

/** @param {string} request @param {string | undefined} parentFilename */
function resolveWorkspaceAlias(request, parentFilename) {
  if (isNodeBuiltinModule(request)) {
    return null
  }
  if (sdkAliases[request]) {
    return sdkAliases[request]
  }
  // Upstream web exact alias: bare `uniswap/src/i18n` → index.web-app (no wallet i18n-setup).
  if (request === 'uniswap/src/i18n') {
    return path.join(REPO_PACKAGES_DIR, 'uniswap/src/i18n/index.web-app.ts')
  }
  if (request.startsWith('uniswap/')) {
    return path.join(REPO_PACKAGES_DIR, 'uniswap', request.slice('uniswap/'.length))
  }
  if (request.startsWith('utilities/')) {
    return path.join(REPO_PACKAGES_DIR, 'utilities', request.slice('utilities/'.length))
  }
  if (request.startsWith('ui/')) {
    return path.join(REPO_PACKAGES_DIR, 'ui', request.slice('ui/'.length))
  }
  if (request === '@laotl5342/swap-router-contracts/contractEncoding') {
    return path.join(REPO_PACKAGES_DIR, 'swap-router-contracts/src/contractEncoding.ts')
  }
  if (request.startsWith('@laotl5342/swap-router-contracts/')) {
    return path.join(
      REPO_PACKAGES_DIR,
      'swap-router-contracts',
      request.slice('@laotl5342/swap-router-contracts/'.length),
    )
  }
  const playwrightApp = resolvePlaywrightAppAlias(request)
  if (playwrightApp) {
    return playwrightApp
  }
  const cypressFixture = resolveCypressFixtureAlias(request)
  if (cypressFixture) {
    return cypressFixture
  }
  if (isRequestFromWebAppSource(parentFilename)) {
    const webSrc = resolveWebAppSrcAlias(request)
    if (webSrc) {
      return webSrc
    }
  }
  return null
}

/**
 * Map any permit2-sdk `dist/types` path (absolute or already-resolved) onto `dist/cjs`.
 * @param {string} request
 * @returns {string | null}
 */
function remapPermit2TypesPathToCjs(request) {
  const normalized = request.replace(/\\/g, '/')
  if (!normalized.includes('/permit2-sdk/dist/types/')) {
    return null
  }
  let mapped = request
    .replace(/[/\\]dist[/\\]types[/\\]/, `${path.sep}dist${path.sep}cjs${path.sep}`)
    .replace(/\.d\.ts$/, '.js')
  if (!path.extname(mapped)) {
    mapped = `${mapped}.js`
  }
  if (fs.existsSync(mapped)) {
    return mapped
  }
  // Directory / extensionless — let resolveExistingModulePath finish.
  const withoutJs = mapped.replace(/\.js$/, '')
  if (fs.existsSync(withoutJs) || fs.existsSync(`${withoutJs}.js`)) {
    return mapped
  }
  return mapped
}

/**
 * When the TS transform left the *parent* on `dist/types/*.d.ts`, relative imports like
 * `./allowanceTransfer` would resolve under types/ (no JS). Re-root them under dist/cjs.
 *
 * @param {string} request
 * @param {string | undefined} parentFilename
 * @returns {string | null}
 */
function remapPermit2RelativeFromTypesParent(request, parentFilename) {
  if (!parentFilename || !request.startsWith('.')) {
    return null
  }
  const parentNorm = parentFilename.replace(/\\/g, '/')
  if (!parentNorm.includes('/permit2-sdk/dist/types/')) {
    return null
  }
  const parentCjs = parentFilename
    .replace(/[/\\]dist[/\\]types[/\\]/, `${path.sep}dist${path.sep}cjs${path.sep}`)
    .replace(/\.d\.ts$/, '.js')
  const resolved = path.resolve(path.dirname(parentCjs), request)
  return remapPermit2TypesPathToCjs(resolved) ?? resolveExistingModulePath(resolved)
}

/** @param {string} basePath */
function resolveExistingModulePath(basePath) {
  // Official permit2-sdk (and similar): tsconfig paths may point at dist/types/*.d.ts.
  // Node/Playwright need the CJS emit under dist/cjs (package.json exports.require).
  const remapped = remapPermit2TypesPathToCjs(basePath)
  if (remapped && remapped !== basePath && fs.existsSync(remapped)) {
    return remapped
  }
  if (basePath.endsWith('.d.ts')) {
    const withoutTypes = basePath.slice(0, -'.d.ts'.length)
    for (const ext of ['.ts', '.tsx', '.js', '.mjs', '.cjs']) {
      const candidate = `${withoutTypes}${ext}`
      if (fs.existsSync(candidate)) {
        return candidate
      }
    }
  }
  if (fs.existsSync(basePath)) {
    const stat = fs.statSync(basePath)
    if (stat.isFile()) {
      return basePath
    }
    if (stat.isDirectory()) {
      for (const ext of ['.ts', '.tsx', '.js', '.mjs', '.cjs']) {
        const indexPath = path.join(basePath, `index${ext}`)
        if (fs.existsSync(indexPath)) {
          return indexPath
        }
      }
    }
  }
  for (const ext of ['.ts', '.tsx', '.js', '.mjs', '.cjs']) {
    const withExt = `${basePath}${ext}`
    if (fs.existsSync(withExt)) {
      return withExt
    }
  }
  return basePath
}

const originalResolveFilename = Module._resolveFilename

Module._resolveFilename = function resolveFilenameWithMonorepoAliases(
  request,
  parent,
  isMain,
  options,
) {
  const parentFilename = parent?.filename

  const fromTypesParent = remapPermit2RelativeFromTypesParent(request, parentFilename)
  if (fromTypesParent) {
    return originalResolveFilename.call(this, fromTypesParent, parent, isMain, options)
  }

  const remappedTypes = remapPermit2TypesPathToCjs(request)
  if (remappedTypes) {
    return originalResolveFilename.call(this, remappedTypes, parent, isMain, options)
  }

  const aliased = resolveWorkspaceAlias(request, parentFilename)
  if (aliased) {
    const resolvedAlias = resolveExistingModulePath(aliased)
    const remappedAlias = remapPermit2TypesPathToCjs(resolvedAlias) ?? resolvedAlias
    return originalResolveFilename.call(this, remappedAlias, parent, isMain, options)
  }
  return originalResolveFilename.call(this, request, parent, isMain, options)
}

/** Stub binary/media requires (mirrors Jest asset mocks / webpack file-loader). */
for (const ext of ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.mp4']) {
  if (Module._extensions[ext]) {
    continue
  }
  Module._extensions[ext] = (module, filename) => {
    module.exports = filename
  }
}
