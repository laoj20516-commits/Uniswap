/**
 * Node-only（webpack-dev-server / craco 配置阶段）环境合并：与浏览器 `readReactAppEnvVar` 分离。
 *
 * - 不读 `__RUNTIME_REACT_APP_ENV__`（该常量由本模块的 DefinePlugin 注入进浏览器 bundle；Node 配置进程没有它）。
 * - 不 `require` `packages/utilities`（避免 TS 图、潜在循环依赖与 Node 解析成本）。
 * - 语义与原先 `craco.config.cjs` 内联逻辑一致：`process.env` 中已声明的键（含空字符串）优先，否则回落根目录 `.env.defaults`。
 *
 * @see apps/web/craco.config.cjs
 * @see packages/utilities/src/environment/reactAppRuntimeEnv.ts（浏览器侧）
 */
'use strict'

// eslint-disable-next-line security/detect-child-process -- fixed `git rev-parse HEAD` for REACT_APP_GIT_COMMIT_HASH; no user input
const { execSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const { parseEnvDefaultsContent } = require('./craco.config.utils.cjs')

/**
 * Aligned with `utilities/src/environment/nodeProcessEnv.ts` (Node webpack / dev-server only).
 * @returns {boolean}
 */
function isNodeDevelopmentEnv() {
  return typeof process !== 'undefined' && process.env?.NODE_ENV === 'development'
}

/**
 * @returns {boolean}
 */
function isNodeProductionEnv() {
  return typeof process !== 'undefined' && process.env?.NODE_ENV === 'production'
}

/** Storybook sets `STORYBOOK=1` in `.storybook/main.ts` while reusing this webpack hook. */
function isStorybookWebpackBuild() {
  return process.env.STORYBOOK === '1'
}

/**
 * DefinePlugin value for web interface (`setupTests.core` sets `EXPO_OS=web` in Jest).
 * @type {string}
 */
const EXPO_OS_WEB_DEFINE_PLUGIN_VALUE = '"web"'

/**
 * @param {string} key
 * @returns {string | undefined}
 */
function readNodeProcessEnv(key) {
  const value = process.env?.[key]
  if (value == null || value === '') {
    return undefined
  }
  return value
}

/**
 * @param {{ envDefaultsPath?: string }} [opts]
 * @returns {Record<string, string>}
 */
function loadEnvDefaultsObject(opts = {}) {
  const repoRoot = path.resolve(__dirname, '../..')
  const envDefaultsPath =
    opts.envDefaultsPath ?? path.join(repoRoot, '.env.defaults')
  /** @type {Record<string, string>} */
  const envDefaults = {}
  for (const rel of ['.env.defaults', '.env', '.env.local']) {
    const filePath =
      rel === '.env.defaults' ? envDefaultsPath : path.join(repoRoot, rel)
    try {
      const content = fs.readFileSync(filePath, 'utf-8')
      Object.assign(envDefaults, parseEnvDefaultsContent(content))
    } catch (error) {
      if (rel === '.env.defaults') {
        console.warn('[cracoNodeEnv] Failed to load .env.defaults:', error.message)
      }
    }
  }
  return envDefaults
}

/**
 * @param {Record<string, string>} envDefaults
 * @param {string} key
 * @returns {string | undefined}
 */
function getNodeMergedEnvValue(envDefaults, key) {
  if (key in process.env) {
    return process.env[key]
  }
  return envDefaults[key]
}

/**
 * After CRA `config/env.js` loads `.env.defaults`, apply repo `.env` / `.env.local` overrides
 * (same order as `apps/web/src/setupEnv.ts`) so DefinePlugin matches local dev secrets.
 *
 * @param {{ skipInTest?: boolean }} [opts]
 */
function applyMonorepoEnvFileOverridesToProcessEnv(opts = {}) {
  if (opts.skipInTest !== false && process.env.NODE_ENV === 'test') {
    return
  }
  const repoRoot = path.resolve(__dirname, '../..')
  // When Playwright E2E injects REACT_APP_* via start-frontend-e2e, those shell values must
  // win over `.env` / `.env.local` overlays (same contract as loadRepoEnvDefaults + CRA dotenv).
  const isPlaywrightE2E =
    process.env.PLAYWRIGHT_E2E === '1' ||
    process.env.PLAYWRIGHT_E2E === 'true' ||
    process.env.REACT_APP_PLAYWRIGHT_E2E === '1' ||
    process.env.REACT_APP_PLAYWRIGHT_E2E === 'true'
  const playwrightShellPreserve = isPlaywrightE2E
    ? {
        REACT_APP_CHART_PRICE_FIXTURE: process.env.REACT_APP_CHART_PRICE_FIXTURE,
        REACT_APP_PLAYWRIGHT_E2E: process.env.REACT_APP_PLAYWRIGHT_E2E,
        REACT_APP_RPC_USE_BACKEND_PROXY: process.env.REACT_APP_RPC_USE_BACKEND_PROXY,
        REACT_APP_CONNECT_REST_EXPLORE_SOURCE: process.env.REACT_APP_CONNECT_REST_EXPLORE_SOURCE,
        REACT_APP_GATING_USE_LOCAL: process.env.REACT_APP_GATING_USE_LOCAL,
      }
    : null

  for (const rel of ['.env', '.env.local']) {
    const filePath = path.join(repoRoot, rel)
    try {
      const content = fs.readFileSync(filePath, 'utf-8')
      const parsed = parseEnvDefaultsContent(content)
      for (const [key, value] of Object.entries(parsed)) {
        process.env[key] = value
      }
    } catch {
      // optional files
    }
  }

  if (playwrightShellPreserve) {
    for (const [key, value] of Object.entries(playwrightShellPreserve)) {
      if (value !== undefined) {
        process.env[key] = value
      }
    }
  }
}

/**
 * Build JSON-stringified `process.env.REACT_APP_*` entries for CRA's nested DefinePlugin.
 *
 * @param {Record<string, string>} envDefaults
 * @param {(key: string) => string | undefined} getEnvValue
 * @param {string} commitHash
 * @returns {Record<string, string>}
 */
function buildReactAppEnvProcessEnvPatch(envDefaults, getEnvValue, commitHash) {
  /** @type {Record<string, string>} */
  const patch = {}

  for (const key of Object.keys(envDefaults)) {
    if (!key.startsWith('REACT_APP_')) {
      continue
    }
    const value = getEnvValue(key)
    if (value !== undefined) {
      patch[key] = JSON.stringify(value)
    }
  }

  for (const key of Object.keys(process.env)) {
    if (key.startsWith('REACT_APP_') && !(key in envDefaults)) {
      patch[key] = JSON.stringify(process.env[key])
    }
  }

  if (!patch.REACT_APP_SPENDER_ADDRESS) {
    const value =
      envDefaults.REACT_APP_SPENDER_ADDRESS || '0x000000000022d473030f116ddee9f6b43ac78ba3'
    patch.REACT_APP_SPENDER_ADDRESS = JSON.stringify(value)
  }

  patch.REACT_APP_GIT_COMMIT_HASH = JSON.stringify(commitHash)
  return patch
}

/**
 * DefinePlugin source for `__RUNTIME_REACT_APP_ENV__` (object literal).
 * Enables dynamic `readReactAppEnvVar(key)` in the browser — webpack does not rewrite
 * computed `process.env[key]`, and `process/browser` ships an empty `env`.
 *
 * **Single source of truth** for the DefinePlugin code fragment (CRA/craco + Storybook).
 * Do not rebuild this object ad hoc in Storybook or other webpack entries.
 *
 * @param {Record<string, string>} processEnvPatch values already JSON.stringify'd for DefinePlugin
 * @returns {string} JS object-literal source (e.g. `{"REACT_APP_FOO":"bar"}`)
 */
function buildRuntimeReactAppEnvDefineValue(processEnvPatch) {
  /** @type {Record<string, string>} */
  const runtime = {}
  for (const [key, jsonEncoded] of Object.entries(processEnvPatch)) {
    try {
      const parsed = JSON.parse(jsonEncoded)
      if (typeof parsed === 'string') {
        runtime[key] = parsed
      }
    } catch {
      // skip malformed patch entries
    }
  }
  return JSON.stringify(runtime)
}

/**
 * @param {import('webpack').Configuration} webpackConfig
 * @returns {boolean} true if any DefinePlugin already defines `__RUNTIME_REACT_APP_ENV__`
 */
function webpackConfigHasRuntimeReactAppEnvDefine(webpackConfig) {
  for (const plugin of webpackConfig.plugins || []) {
    if (
      plugin &&
      plugin.constructor?.name === 'DefinePlugin' &&
      plugin.definitions &&
      typeof plugin.definitions === 'object' &&
      typeof plugin.definitions.__RUNTIME_REACT_APP_ENV__ === 'string'
    ) {
      return true
    }
  }
  return false
}

/**
 * Merge REACT_APP_* into CRA's nested `process.env` DefinePlugin (avoid a second flat DefinePlugin).
 * Also sets `__RUNTIME_REACT_APP_ENV__` via {@link buildRuntimeReactAppEnvDefineValue}.
 *
 * When no DefinePlugin exists, adds one so Storybook / non-CRA graphs still get the full contract:
 * nested `process.env` + `__RUNTIME_REACT_APP_ENV__`.
 *
 * DefinePlugin.definitions contract after this runs:
 * - `process.env`: nested map of JSON-encoded `REACT_APP_*` values (CRA shape)
 * - `__RUNTIME_REACT_APP_ENV__`: object-literal source string from {@link buildRuntimeReactAppEnvDefineValue}
 * - flat `process.env.<KEY>` entries for patched keys are removed
 *
 * @param {import('webpack').Configuration} webpackConfig
 * @param {Record<string, string>} processEnvPatch JSON-stringified values keyed by env name
 */
function patchWebpackDefinePluginProcessEnv(webpackConfig, processEnvPatch) {
  if (!webpackConfig.plugins) {
    webpackConfig.plugins = []
  }
  const plugins = webpackConfig.plugins
  const runtimeDefine = buildRuntimeReactAppEnvDefineValue(processEnvPatch)
  let patchedExisting = false

  for (const plugin of plugins) {
    if (!plugin || plugin.constructor?.name !== 'DefinePlugin') {
      continue
    }
    const definitions = plugin.definitions
    if (!definitions || typeof definitions !== 'object') {
      continue
    }

    // CRA uses nested `{ 'process.env': { REACT_APP_*: '"..."' } }`.
    if (definitions['process.env'] && typeof definitions['process.env'] === 'object') {
      Object.assign(definitions['process.env'], processEnvPatch)
      for (const key of Object.keys(processEnvPatch)) {
        delete definitions[`process.env.${key}`]
      }
    } else {
      // Remove legacy flat keys if present to prevent DefinePlugin conflicts.
      for (const key of Object.keys(processEnvPatch)) {
        delete definitions[`process.env.${key}`]
      }
    }

    definitions.__RUNTIME_REACT_APP_ENV__ = runtimeDefine
    patchedExisting = true
  }

  if (!patchedExisting) {
    // Storybook / custom graphs may lack CRA's DefinePlugin — still inject the official contract.
    const { DefinePlugin } = require('webpack')
    plugins.push(
      new DefinePlugin({
        'process.env': {
          NODE_ENV: JSON.stringify(process.env.NODE_ENV || 'development'),
          ...processEnvPatch,
        },
        __RUNTIME_REACT_APP_ENV__: runtimeDefine,
      }),
    )
  }
}

/**
 * Resolve `REACT_APP_GIT_COMMIT_HASH` the same way as production CRA/craco builds:
 * env / `.env.defaults` first, then `git rev-parse HEAD`, else `"unknown"`.
 *
 * @param {(key: string) => string | undefined} getEnvValue
 * @returns {string}
 */
function resolveReactAppGitCommitHash(getEnvValue) {
  let commitHash = getEnvValue('REACT_APP_GIT_COMMIT_HASH') || 'unknown'
  if (commitHash === 'unknown') {
    try {
      commitHash = execSync('git rev-parse HEAD', {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        maxBuffer: 1024 * 1024,
      })
        .toString()
        .trim()
    } catch {
      console.warn(
        '[cracoNodeEnv] Unable to read git commit hash, using "unknown". Put `git` on PATH or set REACT_APP_GIT_COMMIT_HASH for reproducible builds.',
      )
    }
  }
  return commitHash
}

/**
 * Sync Node `process.env.REACT_APP_GIT_COMMIT_HASH` before DefinePlugin patch
 * (same contract as `craco.config.cjs` module init / webpack configure).
 *
 * Lives in this CJS module so TypeScript entries (Storybook) do not assign through
 * read-only `NodeJS.ProcessEnv` typings.
 *
 * @param {string} commitHash
 */
function syncReactAppGitCommitHashToProcessEnv(commitHash) {
  process.env.REACT_APP_GIT_COMMIT_HASH = commitHash
}

/**
 * CRA + Storybook entry contract: build the REACT_APP_* patch and apply DefinePlugin injection.
 * Idempotent when called after an earlier patch with the same inputs.
 *
 * @param {import('webpack').Configuration} webpackConfig
 * @param {{
 *   envDefaults: Record<string, string>,
 *   getEnvValue: (key: string) => string | undefined,
 *   commitHash: string,
 * }} opts
 * @returns {Record<string, string>} processEnvPatch applied
 */
function applyReactAppEnvDefinePluginContract(webpackConfig, opts) {
  syncReactAppGitCommitHashToProcessEnv(opts.commitHash)
  const processEnvPatch = buildReactAppEnvProcessEnvPatch(
    opts.envDefaults,
    opts.getEnvValue,
    opts.commitHash,
  )
  patchWebpackDefinePluginProcessEnv(webpackConfig, processEnvPatch)
  return processEnvPatch
}

/**
 * 加载一次 `.env.defaults`，返回合并读取函数与原始表（供 DefinePlugin 遍历 `REACT_APP_*`）。
 *
 * @param {{ envDefaultsPath?: string }} [opts]
 * @returns {{ envDefaults: Record<string, string>, getEnvValue: (key: string) => string | undefined }}
 */
function createCracoNodeEnvContext(opts) {
  const envDefaults = loadEnvDefaultsObject(opts)
  return {
    envDefaults,
    getEnvValue(key) {
      return getNodeMergedEnvValue(envDefaults, key)
    },
  }
}

module.exports = {
  isNodeDevelopmentEnv,
  isNodeProductionEnv,
  isStorybookWebpackBuild,
  EXPO_OS_WEB_DEFINE_PLUGIN_VALUE,
  readNodeProcessEnv,
  loadEnvDefaultsObject,
  getNodeMergedEnvValue,
  createCracoNodeEnvContext,
  applyMonorepoEnvFileOverridesToProcessEnv,
  resolveReactAppGitCommitHash,
  syncReactAppGitCommitHashToProcessEnv,
  buildReactAppEnvProcessEnvPatch,
  buildRuntimeReactAppEnvDefineValue,
  webpackConfigHasRuntimeReactAppEnvDefine,
  patchWebpackDefinePluginProcessEnv,
  applyReactAppEnvDefinePluginContract,
}
