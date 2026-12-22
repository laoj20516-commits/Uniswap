'use strict'

/**
 * Jest config used only for leak detection (`test:open-handles*`).
 * Waits long enough for the event loop to drain so `--detectOpenHandles` can report
 * what kept the process alive. Must not use `forceExit`.
 */
const base = require('./jest.config.js')

module.exports = {
  ...base,
  forceExit: false,
  /** Longer than default so slow teardown / native handles still show up in reports. */
  openHandlesTimeout: 120000,
}
