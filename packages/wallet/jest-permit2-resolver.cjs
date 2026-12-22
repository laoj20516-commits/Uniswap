/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * `packages/permit2-sdk` 源码在 NodeNext 下使用 `./foo.js` 风格导入。
 * Jest 在测试时不会自动把这些相对 `.js` specifier 映射到 `.ts` 源文件。
 *
 * 与 `apps/web/jest-permit2-resolver.cjs` 对齐：
 * - `permit2-sdk/src` 与 `packages/utilities/src` 在 NodeNext 下使用 `./foo.js` 导入
 * - Jest 需解析到同名 `.ts`
 *
 * @type {import('jest-resolve').SyncResolver}
 */
const path = require('path')
const fs = require('fs')

function isPermit2SdkSrcDir(basedir) {
  if (typeof basedir !== 'string') {
    return false
  }
  const normalized = basedir.replace(/\\/g, '/')
  return normalized.includes('/permit2-sdk/src') || normalized.endsWith('/permit2-sdk/src')
}

function isUtilitiesSrcDir(basedir) {
  if (typeof basedir !== 'string') {
    return false
  }
  const n = basedir.replace(/\\/g, '/')
  return n.includes('/utilities/src') || n.endsWith('/utilities/src')
}

module.exports = function permit2TsResolver(request, options) {
  const { defaultResolver } = options

  if (
    (isPermit2SdkSrcDir(options.basedir) || isUtilitiesSrcDir(options.basedir)) &&
    typeof request === 'string' &&
    /\.js$/.test(request)
  ) {
    const absJsPath = path.isAbsolute(request) ? request : path.resolve(options.basedir, request)
    const absTsPath = absJsPath.replace(/\.js$/, '.ts')
    if (fs.existsSync(absTsPath)) {
      return defaultResolver(absTsPath, {
        ...options,
        basedir: path.dirname(absTsPath),
      })
    }
  }

  return defaultResolver(request, options)
}
