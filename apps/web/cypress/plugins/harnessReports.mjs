import { writeHarnessReports } from '../scripts/harness-report-writer.mjs'

/**
 * Cypress `after:run` hook — writes Playwright-shaped JSON/JUnit to harness + stable dirs.
 * @param {import('cypress').PluginEvents} on
 */
export function registerHarnessReports(on) {
  on('after:run', (results) => {
    writeHarnessReports(results)
  })
}
