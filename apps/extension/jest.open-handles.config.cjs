'use strict'

/**
 * Leak detection only (`test:open-handles*`). No forceExit, long wait for `--detectOpenHandles`.
 */
const base = require('./jest.config.js')

module.exports = {
  ...base,
  forceExit: false,
  openHandlesTimeout: 120000,
}
