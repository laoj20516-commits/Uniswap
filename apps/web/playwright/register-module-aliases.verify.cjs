/**
 * Smoke-check that Playwright preload can load monorepo aliases (run from apps/web):
 *   node playwright/register-module-aliases.verify.cjs
 */
'use strict'

const fs = require('fs')
const path = require('path')
const assert = require('assert')
const Module = require('module')

const repoRoot = path.resolve(__dirname, '../../..')
const aliasesConfig = path.join(repoRoot, 'config/monorepo-webpack-sdk-aliases.cjs')

assert.ok(fs.existsSync(aliasesConfig), `missing ${aliasesConfig}`)

require('./register-module-aliases.cjs')

function resolveOrThrow(request) {
  return require.resolve(request)
}

assert.ok(
  resolveOrThrow('@uniswap/sdk-core').replace(/\\/g, '/').includes('/packages/sdk-core/src'),
  '@uniswap/sdk-core should map to packages/sdk-core/src',
)
assert.ok(
  resolveOrThrow('uniswap/src/test/fixtures/testIDs').replace(/\\/g, '/').includes('/packages/uniswap/src/'),
  'uniswap/* should map to packages/uniswap/src',
)
assert.ok(
  resolveOrThrow('playwright/fixtures/e2eQuery').replace(/\\/g, '/').includes('/apps/web/src/playwright/fixtures/'),
  'playwright/fixtures/* should map to apps/web/src/playwright',
)
assert.ok(
  resolveOrThrow('playwright/utils/amplitudeHarness').replace(/\\/g, '/').includes('/apps/web/src/playwright/utils/'),
  'playwright/utils/* should map to apps/web/src/playwright',
)

assert.ok(
  resolveOrThrow('@laotl5342/swap-router-contracts/contractEncoding')
    .replace(/\\/g, '/')
    .includes('/packages/swap-router-contracts/src/contractEncoding'),
  '@laotl5342/swap-router-contracts/contractEncoding should map to packages/swap-router-contracts/src',
)

assert.ok(
  resolveOrThrow('@uniswap/permit2-sdk').replace(/\\/g, '/').includes('/packages/permit2-sdk/dist/cjs/'),
  '@uniswap/permit2-sdk should map to packages/permit2-sdk/dist/cjs (exports.require)',
)

// Simulate Playwright TS path rewrite → absolute dist/types entry, then relative child.
const typesIndex = path.join(repoRoot, 'packages/permit2-sdk/dist/types/src/index.d.ts')
assert.ok(fs.existsSync(typesIndex), `missing types entry ${typesIndex}`)
const remappedIndex = Module._resolveFilename(typesIndex, {
  id: 'verify-parent',
  filename: path.join(repoRoot, 'apps/web/src/pages/dummy.ts'),
  paths: [],
})
assert.ok(
  remappedIndex.replace(/\\/g, '/').includes('/permit2-sdk/dist/cjs/'),
  `absolute dist/types index should remap to cjs, got ${remappedIndex}`,
)
const allowanceFromTypesParent = Module._resolveFilename('./allowanceTransfer', {
  id: typesIndex,
  filename: typesIndex,
  paths: [],
})
assert.ok(
  allowanceFromTypesParent.replace(/\\/g, '/').includes('/permit2-sdk/dist/cjs/') &&
    /allowanceTransfer\.js$/i.test(allowanceFromTypesParent),
  `relative ./allowanceTransfer from types parent should resolve under cjs, got ${allowanceFromTypesParent}`,
)

console.log('register-module-aliases: OK')
