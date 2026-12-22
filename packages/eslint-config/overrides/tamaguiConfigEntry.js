/**
 * Tamagui root config files (`tamagui.config.ts`) compose tokens/themes and often need
 * package-prefixed internal imports (e.g. `ui/src/theme/...`) to avoid circular graphs.
 *
 * Consumers that set `@typescript-eslint/no-restricted-imports` with a ban on those paths
 * (typical in `packages/ui`) should append this override.
 *
 * Usage:
 *   overrides: [
 *     // ...other overrides
 *     ...require('@uniswap/eslint-config/overrides/tamaguiConfigEntry'),
 *   ]
 */
module.exports = [
  {
    files: ['**/tamagui.config.ts'],
    rules: {
      // Entry file imports are intentionally narrow; stricter list lives on other modules.
      '@typescript-eslint/no-restricted-imports': 'off',
    },
  },
]
