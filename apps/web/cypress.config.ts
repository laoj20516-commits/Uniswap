import path from 'path'
import dotenv from 'dotenv'
import { defineConfig } from 'cypress'
import { setupHardhatEvents } from 'cypress-hardhat'
import { readReactAppEnvVar } from '../../packages/utilities/src/environment/reactAppRuntimeEnv'
import { registerE2eHarnessTasks } from './cypress/plugins/e2eHarnessTasks'
import { applyReactAppEnvDefaultsForCypress } from './cypress/reactAppEnvDefaults'

/**
 * Align with `apps/web/src/setupEnv.ts` (Jest `setupTests` imports it first): load monorepo
 * `.env.defaults` in the **Cypress Node process** before reading `process.env` for `baseUrl` / plugins.
 * `override: false` keeps CI or shell env wins — same as setupEnv.
 */
const repoRoot = path.resolve(__dirname, '..', '..')
dotenv.config({ path: path.join(repoRoot, '.env.defaults'), override: false })

/** CI-safe fallbacks + `defineConfig({ env })` snapshot — read in browser via `cy.env(...)` after `primeMergedCyEnv()`. */
const cypressEnv = applyReactAppEnvDefaultsForCypress()

const TIMEOUT = 24000 // 2x average block time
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
  defaultCommandTimeout: TIMEOUT,
  requestTimeout: TIMEOUT,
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
      return config
    },
    baseUrl: domain,
    specPattern: 'cypress/{e2e,staging}/**/*.test.ts',
  },
})
