/* eslint-env node */
/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * `packages/permit2-sdk` 源码已改为扩展名省略的相对路径；若仍有 `./foo.js`（或旧依赖），在 `permit2-sdk/src` 下解析到同名 `.ts`。
 * `packages/utilities` 等仍可能使用 `./foo.js`（NodeNext 风格）。
 *
 * Jest 的 moduleNameMapper 只能匹配「模块名字符串」；相对路径 `./foo.js` 不会走 mapper，故用 resolver。
 *
 * @type {import('jest-resolve').SyncResolver}
 */
const path = require('path')
const fs = require('fs')

function isPermit2SdkSrcDir(basedir) {
  if (typeof basedir !== 'string') {
    return false
  }
  const n = basedir.replace(/\\/g, '/')
  return n.includes('/permit2-sdk/src') || n.endsWith('/permit2-sdk/src')
}

/** `packages/utilities` uses `./foo.js` specifiers (NodeNext); Jest must resolve to `.ts`. */
function isUtilitiesSrcDir(basedir) {
  if (typeof basedir !== 'string') {
    return false
  }
  const n = basedir.replace(/\\/g, '/')
  return n.includes('/utilities/src') || n.endsWith('/utilities/src')
}

/** `backend/src` NodeNext `.js` specifiers → 同名 `.ts`（供 web Jest 加载 `statsig.ts` 等） */
function isBackendSrcDir(basedir) {
  if (typeof basedir !== 'string') {
    return false
  }
  const n = basedir.replace(/\\/g, '/')
  return n.includes('/backend/src') || n.endsWith('/backend/src')
}

/** `packages/v3-sdk` uses `./foo.js` specifiers (NodeNext); Jest must resolve to `.ts`. */
function isV3SdkSrcDir(basedir) {
  if (typeof basedir !== 'string') {
    return false
  }
  const n = basedir.replace(/\\/g, '/')
  return (
    n.includes('/v3-sdk/src') ||
    n.endsWith('/v3-sdk/src') ||
    n.endsWith('/v3-sdk') ||
    n.includes('/v3-sdk/')
  )
}

/** `packages/v2-sdk` uses `./foo.js` specifiers (NodeNext); Jest must resolve to `.ts`. */
function isV2SdkSrcDir(basedir) {
  if (typeof basedir !== 'string') {
    return false
  }
  const n = basedir.replace(/\\/g, '/')
  return (
    n.includes('/v2-sdk/src') ||
    n.endsWith('/v2-sdk/src') ||
    n.endsWith('/v2-sdk') ||
    n.includes('/v2-sdk/')
  )
}

/** `packages/router-sdk` uses `./foo.js` specifiers (NodeNext); Jest must resolve to `.ts`. */
function isRouterSdkSrcDir(basedir) {
  if (typeof basedir !== 'string') {
    return false
  }
  const n = basedir.replace(/\\/g, '/')
  return (
    n.includes('/router-sdk/src') ||
    n.endsWith('/router-sdk/src') ||
    n.endsWith('/router-sdk') ||
    n.includes('/router-sdk/')
  )
}

module.exports = function permit2TsResolver(request, options) {
  const { defaultResolver } = options

  // Bare NodeNext specifier: `utilities/src/e2e/jsonObject.js` → packages/utilities/src/...ts
  if (typeof request === 'string' && /^utilities\/src\/.+\.js$/.test(request)) {
    const absTs = path.resolve(__dirname, '../../packages', request.replace(/\.js$/, '.ts'))
    if (fs.existsSync(absTs)) {
      return defaultResolver(absTs, {
        ...options,
        basedir: path.dirname(absTs),
      })
    }
  }

  if (
    (isPermit2SdkSrcDir(options.basedir) ||
      isUtilitiesSrcDir(options.basedir) ||
      isBackendSrcDir(options.basedir) ||
      isV3SdkSrcDir(options.basedir) ||
      isV2SdkSrcDir(options.basedir) ||
      isRouterSdkSrcDir(options.basedir)) &&
    typeof request === 'string' &&
    /\.js$/.test(request)
  ) {
    const absJs = path.isAbsolute(request)
      ? request
      : path.resolve(options.basedir, request)
    const absTs = absJs.replace(/\.js$/, '.ts')
    if (fs.existsSync(absTs)) {
      return defaultResolver(absTs, {
        ...options,
        basedir: path.dirname(absTs),
      })
    }
  }

  return defaultResolver(request, options)
}
