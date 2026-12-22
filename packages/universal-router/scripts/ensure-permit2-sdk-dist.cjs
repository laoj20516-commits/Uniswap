#!/usr/bin/env node
/**
 * Hardhat integration tests import @laotl5342/permit2-sdk via package exports → dist/.
 * Invoked from run-hardhat-tests.cjs when dist/ is missing (same pattern as ensure-dist-for-runtime.cjs).
 */
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')

const UR_ROOT = path.resolve(__dirname, '..')
const REPO_ROOT = path.resolve(UR_ROOT, '../..')
const PERMIT2_SDK_ROOT = path.join(REPO_ROOT, 'packages/permit2-sdk')
const PERMIT2_SDK_DIST_MARKER = path.join(PERMIT2_SDK_ROOT, 'dist/cjs/src/index.js')

function ensurePermit2SdkDist({ force = false } = {}) {
  if (!force && fs.existsSync(PERMIT2_SDK_DIST_MARKER)) {
    return
  }

  console.log('[universal-router] building @laotl5342/permit2-sdk (Hardhat tests require dist/)…')
  execSync('yarn workspace @laotl5342/permit2-sdk build', {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
}

if (require.main === module) {
  ensurePermit2SdkDist({ force: process.argv.includes('--force') })
}

module.exports = { ensurePermit2SdkDist, PERMIT2_SDK_DIST_MARKER }
