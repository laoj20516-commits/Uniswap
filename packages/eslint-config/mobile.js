const path = require('path')

/** Monorepo root (…/packages/eslint-config → two levels up). */
const monorepoRoot = path.resolve(__dirname, '../..')
/** Mobile `src/…` baseUrl (no project refs) — required for `import/no-unused-modules` / TypeScript resolver. */
const mobileTypescriptProject = path.join(monorepoRoot, 'apps/mobile/tsconfig.eslint.json')

module.exports = {
  extends: [require.resolve('./native.js')],
  rules: {
    // Official mobile policy relies on inference; explicit returns remain enforced
    // in shared packages where they form a public API boundary.
    '@typescript-eslint/explicit-function-return-type': 'off',
  },
  settings: {
    'import/resolver': {
      typescript: {
        alwaysTryTypes: true,
        project: mobileTypescriptProject,
      },
    },
  },
}
