// The ESLint browser environment defines all browser globals as valid,
// even though most people don't know some of them exist (e.g. `name` or `status`).
// This is dangerous as it hides accidentally undefined variables.
// We blocklist the globals that we deem potentially confusing.
// To use them, explicitly reference them, e.g. `window.name` or `window.status`.
const path = require('path')
const restrictedGlobals = require('confusing-browser-globals')

/** Monorepo root (…/packages/eslint-config → two levels up). Used so import/typescript resolves the same `paths` as each package tsconfig. */
const monorepoRoot = path.resolve(__dirname, '../..')
const typescriptProjects = [
  path.join(monorepoRoot, 'backend/tsconfig.json'),
  /** CLI under `backend/scripts` (NodeNext); catches missing imports / undefined identifiers without `tsc -p` */
  path.join(monorepoRoot, 'backend/tsconfig.scripts.json'),
  path.join(monorepoRoot, 'apps/web/tsconfig.json'),
  /** `src/…` imports (baseUrl); required for `import/no-unused-modules` / resolver in extension */
  path.join(monorepoRoot, 'apps/extension/tsconfig.json'),
  path.join(monorepoRoot, 'packages/uniswap/tsconfig.json'),
  path.join(monorepoRoot, 'packages/routing-api/tsconfig.json'),
  path.join(monorepoRoot, 'packages/trading-api-route-types/tsconfig.json'),
  path.join(monorepoRoot, 'packages/permit2-sdk/tsconfig.json'),
  /** 与根 `package.json` 中 `@uniswap/sdk-core` → `@laotl5342/sdk-core` 别名一致；import 解析需覆盖 fork 与 SOR 双入口 */
  path.join(monorepoRoot, 'packages/sdk-core/tsconfig.json'),
  path.join(monorepoRoot, 'packages/smart-order-router/tsconfig.eslint.json'),
  /** Hardhat + workspace `paths` for `@laotl5342/v3-sdk` without a package.json dependency (Turbo cycle). */
  path.join(monorepoRoot, 'packages/v3-periphery/tsconfig.json'),
]

module.exports = {
  env: {
    es6: true,
    node: true,
  },
  plugins: [
    'import',
    'unused-imports',
    'check-file',
    'local-rules',
    'react',
    'react-hooks',
    'security',
    'no-unsanitized',
    '@typescript-eslint',
  ],
  extends: ['eslint:recommended', 'plugin:react/recommended', 'plugin:react-hooks/recommended'],
  parserOptions: {
    ecmaVersion: 2020,
    sourceType: 'module',
  },
  settings: {
    react: {
      version: 'detect',
    },
  },
  rules: {
    // Imports and file naming
    'check-file/no-index': ['error', { ignoreMiddleExtensions: true }],
    'unused-imports/no-unused-imports': 'error',

    // Basics
    'react/display-name': 'error',
    'no-shadow': 'off',
    'no-ex-assign': 'error',
    'no-eval': 'error',
    'guard-for-in': 'error',
    'no-extra-boolean-cast': 'error',
    'object-shorthand': ['error', 'always'],
    'consistent-return': ['error', { treatUndefinedAsUnspecified: false }],
    // Disallow unnecessary curly braces in JSX props and children
    'react/jsx-curly-brace-presence': ['error', { props: 'never', children: 'never' }],

    // Rules within the standard React plugin
    'react/no-danger': 'error',
    'react/no-danger-with-children': 'error',
    'react/no-unsafe': 'error',

    // Security Linting
    // Mozilla's No Unsanitized - https://github.com/mozilla/eslint-plugin-no-unsanitized
    'no-unsanitized/method': 'error',
    'no-unsanitized/property': 'error',
    // Generic Security Linting - https://www.npmjs.com/package/eslint-plugin-security
    'security/detect-unsafe-regex': 'error',
    'security/detect-buffer-noassert': 'error',
    'security/detect-child-process': 'error',
    'security/detect-disable-mustache-escape': 'error',
    'security/detect-eval-with-expression': 'error',
    'security/detect-non-literal-regexp': 'error',
    'security/detect-pseudoRandomBytes': 'error',
    'security/detect-new-buffer': 'error',

    // Globals
    'no-restricted-globals': ['error'].concat(restrictedGlobals),

    // Custom Rules
    'local-rules/no-unwrapped-t': ['error', { blockedElements: ['Flex', 'FlexReanimated', 'TouchableArea', 'Trace'] }],

    '@typescript-eslint/no-unused-vars': [
      'error',
      {
        args: 'all',
        argsIgnorePattern: '^_',
        caughtErrors: 'all',
        caughtErrorsIgnorePattern: '^(_|e|error)$',
        destructuredArrayIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        ignoreRestSiblings: true,
      },
    ],
  },
  overrides: [
    // All Typescript Files
    {
      files: ['**/*.ts', '**/*.tsx'],
      parser: '@typescript-eslint/parser',
      plugins: ['@typescript-eslint/eslint-plugin'],
      extends: ['plugin:@typescript-eslint/recommended', 'plugin:import/typescript'],
      settings: {
        'import/parsers': {
          '@typescript-eslint/parser': ['.ts', '.tsx'],
        },
        'import/resolver': {
          typescript: {
            alwaysTryTypes: true,
            project: typescriptProjects,
          },
        },
      },
      rules: {
        'local-rules/prevent-this-method-destructure': 'error',
        curly: 'error',
        // TS + React: allow `a && b()`, ternary expressions, tagged templates (aligns with native.js).
        '@typescript-eslint/no-unused-expressions': [
          'error',
          {
            allowShortCircuit: true,
            allowTernary: true,
            allowTaggedTemplates: true,
          },
        ],
        // PropTypes are redundant for .ts/.tsx; recommended enables them and floods interface builds.
        'react/prop-types': 'off',
        '@typescript-eslint/prefer-enum-initializers': 'error',
        '@typescript-eslint/no-explicit-any': 'off',
        '@typescript-eslint/ban-ts-comment': 'off',
        '@typescript-eslint/explicit-module-boundary-types': 'off',
        '@typescript-eslint/explicit-function-return-type': 'off',
        // Branding / empty extends patterns; stricter than legacy no-empty-interface for shared code.
        '@typescript-eslint/no-empty-object-type': 'off',
      },
    },
    // Non-Test Typescript Files
    {
      files: ['**/*.ts', '**/*.tsx'],
      excludedFiles: ['**/*.test.ts', '**/*.test.tsx'],
      rules: {
        'no-console': 'error',
        'react/forbid-elements': [
          'error',
          {
            forbid: [
              {
                element: 'div',
                message: 'Please avoid using div when possible, even in web code! Use `Flex` or  Fragments (`<>`).',
              },
            ],
          },
        ],
      },
    },
    // Test Files
    {
      files: ['**/__tests__/**/*.[jt]s?(x)', '**/?(*.)+(spec|test).[tj]s?(x)', '*.e2e.js'],
      excludedFiles: '**/cypress/**',
      env: {
        jest: true,
        'jest/globals': true,
      },
      extends: ['plugin:jest/recommended'],
      plugins: ['jest'],
      rules: {
        // Custom helpers named expect* (e.g. expectV3RangeWithoutSdkCycles) contain the real expect()s.
        'jest/expect-expect': ['warn', { assertFunctionNames: ['expect', 'expect*'] }],
      },
    },
    ...require('./overrides/outOfProjectJs'),
    // Cypress Files
    {
      files: ['**/cypress/**/*.[jt]s?(x)'],
      env: {
        'cypress/globals': true,
      },
      extends: ['plugin:cypress/recommended'],
      plugins: ['cypress'],
    },
  ],
}
