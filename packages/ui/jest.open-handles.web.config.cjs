'use strict'

/**
 * Web/jsdom leak detection (`test:web:open-handles*`). Same intent as
 * `jest.open-handles.config.cjs` but uses `jest.config.web.cjs` as base.
 */
const base = require('./jest.config.web.cjs')

module.exports = {
  ...base,
  forceExit: false,
  openHandlesTimeout: 120000,
}
