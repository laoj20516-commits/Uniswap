/**
 * Node-only（webpack-dev-server / craco 配置阶段）环境合并：与浏览器 `readReactAppEnvVar` 分离。
 *
 * - 不读 `__RUNTIME_REACT_APP_ENV__`（该常量仅存在于 Storybook / DefinePlugin 注入的 bundle）。
 * - 不 `require` `packages/utilities`（避免 TS 图、潜在循环依赖与 Node 解析成本）。
 * - 语义与原先 `craco.config.cjs` 内联逻辑一致：`process.env` 中已声明的键（含空字符串）优先，否则回落根目录 `.env.defaults`。
 *
 * @see apps/web/craco.config.cjs
 * @see packages/utilities/src/environment/reactAppRuntimeEnv.ts（浏览器侧）
 */
'use strict'

const fs = require('fs')
const path = require('path')
const { parseEnvDefaultsContent } = require('./craco.config.utils.cjs')

/**
 * @param {{ envDefaultsPath?: string }} [opts]
 * @returns {Record<string, string>}
 */
function loadEnvDefaultsObject(opts = {}) {
  const envDefaultsPath =
    opts.envDefaultsPath ?? path.resolve(__dirname, '../../.env.defaults')
  /** @type {Record<string, string>} */
  const envDefaults = {}
  try {
    const content = fs.readFileSync(envDefaultsPath, 'utf-8')
    Object.assign(envDefaults, parseEnvDefaultsContent(content))
  } catch (error) {
    console.warn('[cracoNodeEnv] Failed to load .env.defaults:', error.message)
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
  loadEnvDefaultsObject,
  getNodeMergedEnvValue,
  createCracoNodeEnvContext,
}
