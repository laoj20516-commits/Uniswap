'use strict'
/**
 * Jest（ts-jest + experimental-vm-modules）下 `import { cloneDeep } from 'lodash-es'`
 * 若仅 map 到 `lodash` 包名，常出现 “does not provide an export named 'cloneDeep'”：
 * CJS 主入口的命名导出在 ESM 链接阶段不可靠。
 * 本 shim 显式挂出 token-list-bridge-utils 等用到的成员（按需追加）。
 */
const _ = require('lodash')

module.exports = _
module.exports.default = _
module.exports.cloneDeep = _.cloneDeep
module.exports.groupBy = _.groupBy
module.exports.merge = _.merge
