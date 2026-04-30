'use strict'

/**
 * Used only for leak detection (`test:open-handles*`). Overrides CI `forceExit` from
 * jest.config.cjs and waits long enough for `--detectOpenHandles` to report handles.
 */
const base = require('./jest.config.cjs')

module.exports = {
  ...base,
  forceExit: false,
  openHandlesTimeout: 120000,
}
