/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Monorepo 目录 `packages/permit2-sdk`（npm 包名 `@laotl5342/permit2-sdk`，apps 侧常通过 `@uniswap/permit2-sdk` → workspace 解析到此）
 * 的源码使用 `./foo.js` 与 TS NodeNext / Webpack `resolve.extensionAlias` 对齐。
 *
 * Jest 的 moduleNameMapper 只能匹配「模块名字符串」；相对路径 `./foo.js` 不含 `packages/permit2-sdk`，映射永远不命中。
 * 因此在基于 `basedir` 判断是否处于上述包的 `src` 目录后，再尝试同名 `.ts`（与 webpack 行为一致）。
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

/** `packages/utilities` uses `./foo.js` specifiers (NodeNext) like permit2-sdk; Jest must resolve to `.ts`. */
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
