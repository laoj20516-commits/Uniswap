/* eslint-env node */
/**
 * Jest `moduleNameMapper` for `utilities/src/...` platform splits.
 *
 * Production resolvers pick platform files before the stub:
 * - Web (webpack): `.web.ts` / `.web.tsx` before `.ts` (see `apps/web/craco.config.cjs`)
 * - Native (Metro): `.native.ts` / `.ios.ts` before `.ts`
 *
 * Some Jest packages (notably `packages/wallet`) intentionally omit `native` from haste
 * `platforms` so *wallet-owned* stubs stay selected. That also breaks resolution of
 * **utilities** platform files (`environment/env` → stub → `PlatformSplitStubError`).
 * Explicit mapper entries bind logical imports to the real platform implementations
 * without enabling haste `native` for the whole package (same strategy as
 * `tamagui-web-jest-moduleNameMapper.cjs`).
 *
 * @param {{ packagesDir: string, platform: 'web' | 'native' }} options
 * @returns {Record<string, string>} fragment for Jest `moduleNameMapper` (keys anchored with `^…$`).
 */
'use strict'

const fs = require('fs')
const path = require('path')

/** @param {string} s */
function escapeForJestMapperKeyRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * @param {string} utilitiesSrcDir - absolute `packages/utilities/src`
 * @param {'web' | 'native'} platform
 * @returns {Record<string, string>}
 */
function buildMapperFromDisk(utilitiesSrcDir, platform) {
  /** @type {Record<string, string>} */
  const out = {}
  if (!fs.existsSync(utilitiesSrcDir) || !fs.statSync(utilitiesSrcDir).isDirectory()) {
    return out
  }

  const platformExtRe = new RegExp(`^(.*)\\.${platform}\\.(tsx?)$`)

  /**
   * @param {string} dir
   */
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name)
      if (ent.isDirectory()) {
        walk(full)
        continue
      }
      if (!ent.isFile()) {
        continue
      }
      const relFromSrc = path.relative(utilitiesSrcDir, full).replace(/\\/g, '/')
      const m = relFromSrc.match(platformExtRe)
      if (!m) {
        continue
      }
      /** e.g. `platform/index` or `environment/env` (must use full relative path, not `ent.name`) */
      const baseWithFolder = m[1]
      const isIndexPlatform =
        baseWithFolder === 'index' ||
        baseWithFolder.endsWith('/index') ||
        baseWithFolder.endsWith('\\index')

      let logicalTail
      if (isIndexPlatform) {
        const d = path.posix.dirname(baseWithFolder.replace(/\\/g, '/'))
        logicalTail = d === '.' ? '' : d
      } else {
        logicalTail = baseWithFolder.replace(/\\/g, '/')
      }

      const logicalId = logicalTail ? `utilities/src/${logicalTail}` : 'utilities/src'
      const key = `^${escapeForJestMapperKeyRe(logicalId)}$`
      if (out[key] !== undefined && path.resolve(out[key]) !== path.resolve(full)) {
        throw new Error(
          `[utilities-${platform}-module-name-mapper] duplicate Jest mapper key "${key}" → ${out[key]} vs ${full}`,
        )
      }
      out[key] = full
    }
  }

  walk(utilitiesSrcDir)
  return out
}

/**
 * @param {{ packagesDir: string, platform: 'web' | 'native' }} options
 * @returns {Record<string, string>}
 */
function getUtilitiesPlatformModuleNameMapper({ packagesDir, platform }) {
  if (platform !== 'web' && platform !== 'native') {
    throw new Error(
      `[utilities-platform-module-name-mapper] platform must be "web" or "native", got ${String(platform)}`,
    )
  }
  const utilitiesSrcDir = path.join(packagesDir, 'utilities', 'src')
  return buildMapperFromDisk(utilitiesSrcDir, platform)
}

/**
 * @param {{ packagesDir: string }} options
 * @returns {Record<string, string>}
 */
function getUtilitiesWebModuleNameMapper({ packagesDir }) {
  return getUtilitiesPlatformModuleNameMapper({ packagesDir, platform: 'web' })
}

/**
 * @param {{ packagesDir: string }} options
 * @returns {Record<string, string>}
 */
function getUtilitiesNativeModuleNameMapper({ packagesDir }) {
  return getUtilitiesPlatformModuleNameMapper({ packagesDir, platform: 'native' })
}

module.exports = {
  getUtilitiesPlatformModuleNameMapper,
  getUtilitiesWebModuleNameMapper,
  getUtilitiesNativeModuleNameMapper,
}
