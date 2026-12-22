'use strict'

// Avoid RTL's default async afterEach(flushMicroTasks + cleanup) hook timeouts under heavy parallel Jest workers.
// Teardown runs from `packages/wallet/jest-setup-after-env.js` instead.
process.env.RNTL_SKIP_AUTO_CLEANUP = 'true'

// RN Jest env sets `global.window` but not always `window.location`; shared code (e.g. `initOpenAPI.ts`)
// reads `window.location.hostname` like in jsdom.
if (typeof global.window !== 'undefined' && (!global.window.location || typeof global.window.location.hostname === 'undefined')) {
  global.window.location = {
    hostname: 'localhost',
    href: 'http://localhost/',
    pathname: '/',
  }
}
