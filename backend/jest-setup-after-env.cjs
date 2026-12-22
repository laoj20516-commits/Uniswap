'use strict'

const { afterAll, beforeAll } = require('@jest/globals')
const { runJestWorkerTeardown } = require('./jestWorkerTeardown.cjs')

beforeAll(async () => {
  try {
    const { installAxiosAbortTracking } = await import('./src/utils/axiosAbortTracking.js')
    installAxiosAbortTracking()
  } catch {
    /* optional when helpers are not compiled yet */
  }
})

afterAll(async () => {
  // Per test file: full cleanup including http(s).globalAgent.destroy().
  // Keep-alive freeSockets otherwise hold the worker open → force-exit after openHandlesTimeout.
  // SOR shutdown inside teardown uses destroyHttpKeepAliveAgents:false so we only destroy agents once
  // at the end (avoids double-destroy + mid-shutdown races). Mid-suite AlphaRouter tests use
  // teardownAlphaRouter() which never touches globalAgent.
  await runJestWorkerTeardown({ destroyGlobalHttpAgents: true })
})
