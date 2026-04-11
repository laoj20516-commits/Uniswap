'use strict'

// Avoid RTL's default async afterEach(flushMicroTasks + cleanup) hook timeouts under heavy parallel Jest workers.
// Teardown runs from `packages/wallet/jest-setup-after-env.js` instead.
process.env.RNTL_SKIP_AUTO_CLEANUP = 'true'
