/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * `packages/permit2-sdk` 源码在 NodeNext 下使用 `./foo.js` 风格导入。
 * Jest 在测试时不会自动把这些相对 `.js` specifier 映射到 `.ts` 源文件。
 *
 * 这里复用 web 侧同样策略：
 * - 当解析基于 `permit2-sdk/src` 且 request 以 `.js` 结尾时
 * - 尝试同路径 `.ts`
 * - 存在则交给 defaultResolver 继续解析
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

module.exports = function permit2TsResolver(request, options) {
  const { defaultResolver } = options

  if (
    isPermit2SdkSrcDir(options.basedir) &&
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
