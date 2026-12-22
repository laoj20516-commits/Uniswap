'use strict'
/**
 * Jest transform：把纯 ESM 的 Buf / `@uniswap/*_pb.js` 转成 CommonJS，且命名导出可被
 * ESM `import { X } from '...'` 识别（Node cjs-module-lexer）。
 *
 * `@swc/core` 的 CJS 产物用 `Object.defineProperty(exports, name, { get })`，
 * Node 与 Jest(vm-modules) 下 `import { FeeData } from '...'` 会失败；Babel `loose: true`
 * 会生成 `exports.FeeData = …`，与真实集成链路兼容。
 *
 * .cjs：与 utilities/jest-package-mocks.cjs 一致。
 */

const babel = require('@babel/core')

const babelOpts = (filename) => ({
  filename,
  babelrc: false,
  configFile: false,
  presets: [
    [
      '@babel/preset-env',
      {
        modules: 'cjs',
        loose: true,
        targets: { node: 'current' },
      },
    ],
  ],
})

module.exports = {
  process(source, filename) {
    return { code: babel.transformSync(source, babelOpts(filename)).code }
  },
  async processAsync(source, filename) {
    const result = await babel.transformAsync(source, babelOpts(filename))
    return { code: result.code }
  },
}
