'use strict'

/**
 * Jest config for leak detection only (`test:open-handles*`). No forceExit, long wait so
 * `--detectOpenHandles` can report active handles after all suites finish.
 */
const base = require('./jest.config.cjs')

module.exports = {
  ...base,
  forceExit: false,
  openHandlesTimeout: 120000,
}
