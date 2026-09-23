/**
 * Production-path stack spawns for Cypress wallet E2E (same strategy as playwright/start-*-e2e.mjs).
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import {
  mergeNodeOptions,
  resolveNodePackageScript,
  runNodeScriptOrExit,
  stripPlaywrightNodeOptions,
} from '../../playwright/e2e-process-utils.mjs'
import { resolveBackendPort } from '../../playwright/resolve-e2e-urls.mjs'
import { appsWebRoot } from './cypress-paths.mjs'
import { buildCypressWalletStackEnv } from './cypress-env.mjs'
import { spawnWithHarnessLog } from './harness-utils.mjs'

const backendRoot = path.resolve(appsWebRoot, '../../backend')

/**
 * @param {string} command
 * @param {string[]} args
 * @param {import('node:child_process').SpawnOptionsWithoutStdio} options
 * @param {import('node:fs').WriteStream | undefined} logStream
 */
function spawnStackChild(command, args, options, logStream) {
  if (logStream) {
    return spawnWithHarnessLog(command, args, options, logStream)
  }
  return spawn(command, args, { ...options, stdio: 'inherit' })
}

/**
 * Full backend (`src/index.ts`) without `yarn dev:lean` / cross-env — avoids Windows early exit.
 * @param {NodeJS.ProcessEnv} baseEnv
 * @param {import('node:fs').WriteStream} [logStream]
 * @returns {import('node:child_process').ChildProcess}
 */
export function spawnCypressWalletBackend(baseEnv, logStream) {
  const env = buildCypressWalletStackEnv(baseEnv)
  if (!fs.existsSync(backendRoot)) {
    throw new Error(`[cypress/spawn-stack] backend directory not found: ${backendRoot}`)
  }
  runNodeScriptOrExit(
    'cypress/spawn-stack/backend',
    backendRoot,
    path.join(backendRoot, 'scripts', 'sync-csp.mjs'),
    env,
  )
  const tsxCli = resolveNodePackageScript(backendRoot, 'tsx', 'dist/cli.mjs')
  return spawnStackChild(tsxCli.command, [...tsxCli.args, 'src/index.ts'], {
    cwd: backendRoot,
    env,
    shell: false,
    windowsHide: true,
  }, logStream)
}

/**
 * CRA dev server without `yarn start` / cross-env wrapper.
 * @param {NodeJS.ProcessEnv} baseEnv
 * @param {import('node:fs').WriteStream} [logStream]
 * @returns {import('node:child_process').ChildProcess}
 */
export function spawnCypressWalletFrontendCra(baseEnv, logStream) {
  const env = stripPlaywrightNodeOptions({
    ...buildCypressWalletStackEnv(baseEnv),
    BROWSER: 'none',
    CI: 'false',
    NODE_OPTIONS: mergeNodeOptions('--no-deprecation --max-old-space-size=12288'),
  })
  const cracoCli = resolveNodePackageScript(appsWebRoot, '@craco/craco', 'dist/bin/craco.js')
  return spawnStackChild(cracoCli.command, [...cracoCli.args, 'start'], {
    cwd: appsWebRoot,
    env,
    shell: false,
    windowsHide: true,
  }, logStream)
}

/** @returns {string} */
export function resolveBackendHealthBaseUrl() {
  return `http://127.0.0.1:${resolveBackendPort()}`
}
