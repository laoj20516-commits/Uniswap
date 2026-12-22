#!/usr/bin/env node
/**
 * Backend/apps import @laotl5342/universal-router via package exports → dist/*.mjs.
 * Run before `yarn dev` if dist/ was cleaned.
 */
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')

const PACKAGE_ROOT = path.join(__dirname, '..')
const marker = path.join(PACKAGE_ROOT, 'dist', 'deploy-addresses.mjs')

if (fs.existsSync(marker)) {
  process.exit(0)
}

console.log('[universal-router] dist/ missing; running tsup…')
execSync('yarn tsup', {
  cwd: PACKAGE_ROOT,
  stdio: 'inherit',
  shell: process.platform === 'win32',
})
