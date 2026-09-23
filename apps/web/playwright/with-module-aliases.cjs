/**
 * Run Playwright with monorepo module aliases preloaded (absolute path — safe on Windows).
 * Usage: node playwright/with-module-aliases.cjs test [playwright args…]
 */
'use strict'

const path = require('path')
const { spawnSync } = require('child_process')

const webAppRoot = path.resolve(__dirname, '..')
const aliasesFile = path.join(__dirname, 'register-module-aliases.cjs')
const playwrightCli = require.resolve('@playwright/test/cli')
const cleanupScript = path.join(__dirname, 'cleanup-e2e-stack.mjs')
const { shouldSkipPlaywrightE2eStackCleanup } = require('./playwright-e2e-reuse.cjs')

function cleanupStaleE2eStackBeforeRun() {
  if (shouldSkipPlaywrightE2eStackCleanup()) {
    return
  }
  console.log('[playwright/with-module-aliases] pre-run cleanup of stale E2E stack listeners')
  spawnSync(process.execPath, [cleanupScript], { cwd: webAppRoot, stdio: 'inherit', windowsHide: true })
}

cleanupStaleE2eStackBeforeRun()

const priorNodeOptions = process.env.NODE_OPTIONS?.trim()
const nodeOptions = [priorNodeOptions, `--require=${aliasesFile}`].filter(Boolean).join(' ')

/**
 * Playwright sets FORCE_COLOR for list/blob reporters. Cursor / CI often export NO_COLOR=1.
 * Node warns when both are set; PowerShell treats stderr warnings as NativeCommandError.
 */
function resolvePlaywrightRunnerEnv(baseEnv = process.env) {
  const env = { ...baseEnv, NODE_OPTIONS: nodeOptions }
  if (env.NO_COLOR != null && String(env.NO_COLOR).trim() !== '') {
    delete env.NO_COLOR
  }
  return env
}

const result = spawnSync(process.execPath, [playwrightCli, ...process.argv.slice(2)], {
  cwd: webAppRoot,
  env: resolvePlaywrightRunnerEnv(),
  stdio: 'inherit',
})

process.exit(result.status ?? 1)
