#!/usr/bin/env node
/**
 * Cypress CLI entry — colocated under `cypress/scripts/` (Playwright parity: `playwright/start-*-e2e.mjs`).
 *
 * Usage (from apps/web):
 *   node cypress/scripts/run-cypress.mjs open
 *   node cypress/scripts/run-cypress.mjs run [--spec …]
 */
import { spawn } from 'node:child_process'
import { ensureWindowsShellPath } from './cypress-env.mjs'

const mode = process.argv[2]
const passthroughArgs = process.argv.slice(3)

const cypressArgs =
  mode === 'open'
    ? ['open', '--browser', 'chrome', '--e2e', ...passthroughArgs]
    : ['run', '--browser', 'chrome', '--e2e', ...passthroughArgs]

const env = ensureWindowsShellPath({ ...process.env })

const child = spawn('cypress', cypressArgs, {
  stdio: 'inherit',
  shell: true,
  env,
})

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
    return
  }
  process.exit(code ?? 1)
})
