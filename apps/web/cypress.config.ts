import path from 'path'
import fs from 'node:fs'
import dotenv from 'dotenv'
import { defineConfig } from 'cypress'
import { setupHardhatEvents } from 'cypress-hardhat'
import { readReactAppEnvVar } from '../../packages/utilities/src/environment/reactAppRuntimeEnv'
import { registerE2eHarnessTasks } from './cypress/plugins/e2eHarnessTasks'
import { applyReactAppEnvDefaultsForCypress } from './cypress/reactAppEnvDefaults'

// eslint-disable-next-line @typescript-eslint/no-require-imports -- CJS ESM interop in Node-only setup
const { registerHarnessReports } = require('./cypress/plugins/harnessReports.mjs') as typeof import('./cypress/plugins/harnessReports.mjs')

/**
 * Align with `apps/web/src/setupEnv.ts` (Jest `setupTests` imports it first): load monorepo
 * `.env.defaults` in the **Cypress Node process** before reading `process.env` for `baseUrl` / plugins.
 * `override: false` keeps CI or shell env wins — same as setupEnv.
 */
/** Cypress artifact dirs (gitignored). Kept in sync with `cypress/scripts/cypress-paths.mjs`. */
const downloadsFolder = path.join(__dirname, 'cypress', 'downloads')
const screenshotsFolder = path.join(__dirname, 'cypress', 'screenshots')
const cypressTestResultsDir = path.join(__dirname, 'test-results', 'cypress')

for (const artifactDir of [downloadsFolder, screenshotsFolder, cypressTestResultsDir]) {
  fs.mkdirSync(artifactDir, { recursive: true })
}

const repoRoot = path.resolve(__dirname, '..', '..')
dotenv.config({ path: path.join(repoRoot, '.env.defaults'), override: false })

// eslint-disable-next-line @typescript-eslint/no-require-imports -- Node-only hardhat fork env (see cypress-env.mjs)
const { applyHardhatForkEnv, loadForkEnvFromRepo } = require('./cypress/scripts/cypress-env.mjs') as typeof import('./cypress/scripts/cypress-env.mjs')
// eslint-disable-next-line @typescript-eslint/no-require-imports -- shared spec glob with harness (cypress-paths.mjs)
const { cypressE2eSpecPattern } = require('./cypress/scripts/cypress-paths.mjs') as typeof import('./cypress/scripts/cypress-paths.mjs')
loadForkEnvFromRepo()
applyHardhatForkEnv(process.env)

/** CI-safe fallbacks + `defineConfig({ env })` snapshot — read in browser via `cy.env(...)` after `primeMergedCyEnv()`. */
const cypressEnv = applyReactAppEnvDefaultsForCypress()

/** Align with Playwright `SWAP_E2E_PAGE_READY_TIMEOUT_MS` (cold connect + portfolio GraphQL). */
const TIMEOUT = 90_000
const domain = readReactAppEnvVar('REACT_APP_DOMAIN') || process.env.DOMAIN || 'http://localhost:3000'

// Some Windows shells ship a trimmed PATH (missing System32 / PowerShell). cypress-hardhat spawns
// PowerShell; profiles often run `chcp` which lives in System32 — without it, `chcp` fails and errors
// can render as mojibake.
if (process.platform === 'win32') {
  const systemRoot = process.env.SystemRoot || 'C:\\Windows'
  const pathDirs = [
    `${systemRoot}\\System32`,
    `${systemRoot}\\System32\\WindowsPowerShell\\v1.0`,
  ]
  const currentPath = process.env.PATH || process.env.Path || ''
  let nextPath = currentPath
  for (const dir of pathDirs) {
    if (!nextPath.toLowerCase().includes(dir.toLowerCase())) {
      nextPath = `${nextPath};${dir}`
    }
  }
  process.env.PATH = nextPath
  process.env.Path = nextPath
}

export default defineConfig({
  projectId: 'fabfoi',
  env: cypressEnv,
  downloadsFolder,
  screenshotsFolder,
  trashAssetsBeforeRuns: true,
  defaultCommandTimeout: TIMEOUT,
  pageLoadTimeout: TIMEOUT,
  requestTimeout: TIMEOUT,
  responseTimeout: TIMEOUT,
  /** cypress-hardhat cold fork on Windows can exceed the default 60s task budget. */
  taskTimeout: TIMEOUT,
  chromeWebSecurity: false,
  experimentalMemoryManagement: true, // better memory management, see https://github.com/cypress-io/cypress/pull/25462
  retries: { runMode: process.env.CYPRESS_RETRIES ? +process.env.CYPRESS_RETRIES : 1 },
  video: false, // GH provides 2 CPUs, and cypress video eats one up, see https://github.com/cypress-io/cypress/issues/20468#issuecomment-1307608025
  e2e: {
    allowCypressEnv: false,
    async setupNodeEvents(on, config) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- preprocessor is CJS; runs in Node only
      const webpackPreprocessor = require('@cypress/webpack-preprocessor')
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const webpackOptions = require('./cypress/webpack.cy.cjs')
      on('file:preprocessor', webpackPreprocessor({ webpackOptions, watchOptions: {} }))

      await setupHardhatEvents(on, config)
      registerE2eHarnessTasks(on)
      registerHarnessReports(on)
      return config
    },
    baseUrl: domain,
    specPattern: cypressE2eSpecPattern,
  },
})
