 
/**
 * Wallet / mobile / extension Jest: delegate to the canonical resolver (v3-sdk, router-sdk, utilities, …).
 * @type {import('jest-resolve').SyncResolver}
 */
module.exports = require('../../apps/web/jest-permit2-resolver.cjs')
