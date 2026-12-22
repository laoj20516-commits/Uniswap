/**
 * Canonical Cypress artifact + harness paths (mirrors `playwright/` layout under apps/web).
 *
 * Stable CI reports: `test-results/cypress/` (Playwright parity: `test-results/`).
 * See `apps/web/docs/E2E-artifacts.md`.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/** `apps/web` root */
export const appsWebRoot = path.resolve(__dirname, '../..')

/** Monorepo root (`my-uniswap-interface-main`) */
export const repoRoot = path.resolve(appsWebRoot, '../..')

/** Stable Cypress report dir (Playwright parity: `test-results/cypress/`). */
export const cypressTestResultsDir = path.join(appsWebRoot, 'test-results', 'cypress')

export const cypressRoot = path.join(appsWebRoot, 'cypress')

/** Cypress default download dir — gitignored artifact output */
export const downloadsFolder = path.join(cypressRoot, 'downloads')

/** Cypress failure screenshots — gitignored artifact output */
export const screenshotsFolder = path.join(cypressRoot, 'screenshots')

/**
 * Harness run output root (smart-order-router parity: `cypress/.tmp/<run-type>/<timestamp>/`).
 * Override base with `CYPRESS_HARNESS_TMP` (relative to apps/web or absolute).
 */
export const harnessTmpRoot = process.env.CYPRESS_HARNESS_TMP
  ? path.isAbsolute(process.env.CYPRESS_HARNESS_TMP)
    ? process.env.CYPRESS_HARNESS_TMP
    : path.join(appsWebRoot, process.env.CYPRESS_HARNESS_TMP)
  : path.join(cypressRoot, '.tmp')

export const runAnvilForkScript = path.join(appsWebRoot, 'scripts', 'run-anvil-fork.mjs')

export const freeAnvilPortsScript = path.join(appsWebRoot, 'scripts', 'freeAnvilPorts.mjs')

export const runCypressScript = path.join(cypressRoot, 'scripts', 'run-cypress.mjs')

/** Single source of truth — keep in sync with `cypress.config.ts` `e2e.specPattern`. */
export const cypressE2eSpecPattern = 'cypress/{e2e,staging}/**/*.test.ts'

/**
 * Explicit globs for `cypress run --spec` (Windows-safe; brace expansion is unreliable on CLI).
 * Comma-separated per Cypress docs.
 */
export const cypressE2eSpecGlobs = 'cypress/e2e/**/*.test.ts,cypress/staging/**/*.test.ts'

/**
 * @param {string[]} argv process.argv slice after script name
 * @returns {string[]} passthrough args with default full-suite `--spec` when omitted
 */
export function resolveCypressPassthroughArgs(argv) {
  const hasSpec = argv.some((arg, index) => {
    if (arg === '--spec') {
      return Boolean(argv[index + 1])
    }
    return arg.startsWith('--spec=')
  })
  if (hasSpec) {
    return argv
  }
  return ['--spec', cypressE2eSpecGlobs, ...argv]
}
