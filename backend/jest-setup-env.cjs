'use strict'

/**
 * Runs in each Jest worker **before** test modules load (setupFiles).
 * Aligns with `scripts/jestChildEnv.mjs` and `utilities/src/environment/unitTestRuntime.ts`:
 * workers must not inherit `development` from shell/.env when evaluating `config/env.ts`.
 */
process.env.NODE_ENV = 'test'
process.env.BACKEND_CLI_QUIET_STARTUP = process.env.BACKEND_CLI_QUIET_STARTUP || '1'

const { installBrokenPipeStreamGuards } = require('./jest-broken-pipe-guard.cjs')
installBrokenPipeStreamGuards()
