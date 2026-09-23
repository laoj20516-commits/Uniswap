#!/usr/bin/env node
'use strict'

const { describe, it } = require('node:test')
const assert = require('node:assert/strict')
const {
  lineMatchesInstallProgress,
  formatInstallProgress,
  INSTALL_PROGRESS_PREFIX,
} = require('./install-progress-pattern.cjs')

describe('install-progress-pattern', () => {
  it('should match Yarn YN lines and Done in', () => {
    assert.equal(lineMatchesInstallProgress('➤ YN0009: │ canvas@npm:3.1.2 couldn\'t be built successfully'), true)
    assert.equal(lineMatchesInstallProgress('➤ YN0000: · Done in 12s'), true)
    assert.equal(lineMatchesInstallProgress('➤ YN0085: │ + typescript@patch:typescript@npm%3A5.9.3'), true)
  })

  it('should match turbo stream + install-progress phase banners', () => {
    assert.equal(lineMatchesInstallProgress('[install-progress] phase=turbo-prepare start'), true)
    assert.equal(lineMatchesInstallProgress('• Running prepare in 40 packages'), true)
    assert.equal(lineMatchesInstallProgress(' Tasks:    12 successful, 12 total'), true)
    assert.equal(lineMatchesInstallProgress('[ensure-native-deps] canvas OK'), true)
  })

  it('should not match unrelated chatter', () => {
    assert.equal(lineMatchesInstallProgress('compiling dependency graph…'), false)
    assert.equal(lineMatchesInstallProgress('rollup v4.0.0'), false)
  })

  it('should format stable phase banners', () => {
    assert.equal(formatInstallProgress('turbo-prepare', 'done'), `${INSTALL_PROGRESS_PREFIX} phase=turbo-prepare done`)
  })
})
