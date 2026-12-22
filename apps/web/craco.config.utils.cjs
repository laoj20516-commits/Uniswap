/**
 * Pure helpers extracted from `craco.config.cjs` for unit testing (no webpack / git / fs side effects).
 * @see craco.config.cjs
 */
'use strict'

const path = require('path')

/**
 * Parse KEY=value lines from a `.env.defaults`-style string (skips blanks and # comments).
 * @param {string} content
 * @returns {Record<string, string>}
 */
function parseEnvDefaultsContent(content) {
  const envDefaults = {}
  content.split('\n').forEach((line) => {
    const trimmed = line.trim()
    if (trimmed && !trimmed.startsWith('#')) {
      const [key, ...rest] = trimmed.split('=')
      if (key) {
        const value = rest.join('=').trim()
        envDefaults[key.trim()] = value.replace(/^["']|["']$/g, '')
      }
    }
  })
  return envDefaults
}

/**
 * CRA / monorepo `PUBLIC_URL` → webpack `output.publicPath` (production).
 * Mirrors `getProductionWebpackPublicPath` in craco.config.cjs.
 * @param {string | undefined | null} pub
 * @returns {string}
 */
function getProductionWebpackPublicPathFromPublicUrl(pub) {
  if (pub === undefined || pub === null || String(pub).trim() === '') {
    return '/'
  }
  const s = String(pub).trim()
  if (/^https?:\/\//i.test(s)) {
    return s.endsWith('/') ? s : `${s}/`
  }
  const base = s.replace(/\/$/, '')
  if (base === '' || base === '.') {
    return './'
  }
  return `${base}/`
}

/**
 * CRA uses `module.rules[1].oneOf` for the main loader chain; Storybook may nest differently.
 * @param {import('webpack').Configuration} webpackConfig
 * @returns {{ oneOf: unknown[] } | null}
 */
function resolveCraOneOfContainer(webpackConfig) {
  const rules = webpackConfig?.module?.rules
  if (!Array.isArray(rules)) {
    return null
  }
  if (rules[1] && typeof rules[1] === 'object' && Array.isArray(rules[1].oneOf)) {
    return rules[1]
  }
  const withOneOf = rules.find((r) => r && typeof r === 'object' && Array.isArray(r.oneOf))
  if (withOneOf) {
    return withOneOf
  }
  for (const r of rules) {
    if (r && typeof r === 'object' && Array.isArray(r.rules)) {
      const inner = r.rules.find((x) => x && typeof x === 'object' && Array.isArray(x.oneOf))
      if (inner) {
        return inner
      }
    }
  }
  return null
}

/**
 * CRA copies tsconfig `compilerOptions.baseUrl` into webpack `resolve.modules`.
 * `apps/web` keeps `baseUrl: "."` (app root) so monorepo `paths` resolve; short imports
 * (`entryRedirects`, `utils/serviceWorker`) still live under `src/` — same contract as
 * Jest `modulePaths: [src]`.
 *
 * Use concrete dirs (not webpack `"..."`): when both top-level and `byDependency.esm` use
 * `[src, '...']`, cleverMerge + removeOperations can leave only `[src, src]` and the overlay
 * still lists node_modules-only if an older process never picked up the prepend.
 *
 * Always write `byDependency.esm` / `commonjs` modules: ESM `import` in `.tsx` resolves via
 * `byDependency.esm`, which otherwise searches only `node_modules` (the overlay error list).
 *
 * @param {{ resolve?: { modules?: string[], byDependency?: Record<string, { modules?: string[] } & Record<string, unknown>> } }} webpackConfig
 * @param {string} appRoot absolute `apps/web` directory
 * @returns {string[]}
 */
function prependAppSrcToWebpackResolveModules(webpackConfig, appRoot) {
  const srcDir = path.resolve(appRoot, 'src')
  const appNodeModules = path.resolve(appRoot, 'node_modules')
  // Absolute src first; keep app + bare node_modules (CRA / yarn layout).
  const modules = [srcDir, appNodeModules, 'node_modules']
  if (!webpackConfig.resolve) {
    webpackConfig.resolve = {}
  }
  webpackConfig.resolve.modules = modules
  if (!webpackConfig.resolve.byDependency || typeof webpackConfig.resolve.byDependency !== 'object') {
    webpackConfig.resolve.byDependency = {}
  }
  const byDep = webpackConfig.resolve.byDependency
  for (const key of ['esm', 'commonjs']) {
    const entry = byDep[key]
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      entry.modules = modules.slice()
    } else {
      byDep[key] = { ...(entry && typeof entry === 'object' ? entry : {}), modules: modules.slice() }
    }
  }
  for (const key of Object.keys(byDep)) {
    if (key === 'esm' || key === 'commonjs') {
      continue
    }
    const entry = byDep[key]
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      entry.modules = modules.slice()
    }
  }
  return webpackConfig.resolve.modules
}

/**
 * RN-Babel loader exclude for `packages/uniswap/src` (must use SWC for ESM-heavy deps).
 * Paths are slash-normalized so Windows `data\links.ts` matches `data/links` (same as include).
 * @param {string} absPath
 * @returns {boolean}
 */
function shouldExcludeUniswapSrcFromRnBabel(absPath) {
  const n = String(absPath || '').replace(/\\/g, '/')
  return [
    'chains', // viem chains
    'transactions/swap/types', // uniswap sdks
    'data/rest', // connectrpc
    'data/links', // graphql-ws ESM named exports
    'i18n', // i18next
  ].some((p) => n.includes(p))
}

module.exports = {
  parseEnvDefaultsContent,
  getProductionWebpackPublicPathFromPublicUrl,
  resolveCraOneOfContainer,
  prependAppSrcToWebpackResolveModules,
  shouldExcludeUniswapSrcFromRnBabel,
}
