'use strict'

/**
 * Leak detection only (`test:open-handles*`). No forceExit, long wait for `--detectOpenHandles`.
 */
const base = require('./jest.config.cjs')

module.exports = {
  ...base,
  forceExit: false,
  openHandlesTimeout: 120000,
}
