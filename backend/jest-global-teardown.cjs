'use strict'

const { runJestWorkerTeardown } = require('./jestWorkerTeardown.cjs')

/** Parent-process final sweep (workers use per-file teardown + beforeExit agent destroy). */
module.exports = async function jestGlobalTeardown() {
  await runJestWorkerTeardown({ destroyGlobalHttpAgents: true })
}
