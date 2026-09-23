'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')

test('waitForTcp rejects when port is not listening', async () => {
  const { waitForTcp } = await import('./e2e-tcp-wait.mjs')
  await assert.rejects(() => waitForTcp('127.0.0.1', 19, 800), /not ready within/)
})
