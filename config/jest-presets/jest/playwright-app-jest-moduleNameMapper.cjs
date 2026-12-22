/* eslint-env node */
/**
 * Jest `moduleNameMapper` for app-local Playwright assets under `apps/web/src/playwright/*`.
 * Mirrors `apps/web/playwright/register-module-aliases.cjs` `PLAYWRIGHT_APP_SUBPATHS`.
 * Does not map the npm `playwright` package (only these anchored subtrees).
 *
 * Needed because npm `playwright` shadows app-root `playwright/...` aliases
 * (helpers live in `src/playwright/*`) — Jest cannot resolve them via `modulePaths: src` alone.
 *
 * @returns {Record<string, string>}
 */
function getPlaywrightAppJestModuleNameMapper() {
  // Keep in sync with PLAYWRIGHT_APP_SUBPATHS in register-module-aliases.cjs
  const subpaths = ['fixtures', 'mocks', 'anvil', 'utils', 'selectors']
  /** @type {Record<string, string>} */
  const mapper = {}
  for (const subpath of subpaths) {
    mapper[`^playwright/${subpath}/(.*)$`] = `<rootDir>/src/playwright/${subpath}/$1`
  }
  return mapper
}

module.exports = { getPlaywrightAppJestModuleNameMapper }
