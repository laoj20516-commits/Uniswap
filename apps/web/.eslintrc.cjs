/* eslint-env node */
require('@uniswap/eslint-config/load')

const { tamaguiWebStyledPathRule } = require('@uniswap/eslint-config/restrictedImports')

module.exports = {
  root: true,
  extends: ['@uniswap/eslint-config/interface', 'plugin:storybook/recommended'],
  parserOptions: {
    project: 'tsconfig.eslint.json',
    tsconfigRootDir: __dirname,
    ecmaFeatures: {
      jsx: true,
    },
  },
  rules: {
    // TODO: had to add this rule to avoid errors on monorepo migration that didnt happen in interface
    'cypress/unsafe-to-chain-command': 'off',

    // let prettier do things:
    semi: 0,
    quotes: 0,
    'comma-dangle': 0,
    'no-trailing-spaces': 0,
    'no-extra-semi': 0,
  },

  overrides: [
    {
      files: [
        'src/index.tsx',
        'src/index.bootstrap.test.ts',
        'src/index.test.tsx',
        'cypress/utils/index.ts',
        'src/tracing/index.ts',
        'src/state/index.ts',
        'src/state/explore/index.tsx',
        'src/components/**',
        'src/features/**',
        'src/nft/**',
        'src/theme/**',
        'src/pages/**',
      ],
      rules: {
        'check-file/no-index': 'off',
      },
    },
    {
      files: ['src/**/*.ts', 'src/**/*.tsx'],
      rules: {
        'no-relative-import-paths/no-relative-import-paths': [
          'error',
          {
            allowSameFolder: false,
            rootDir: 'src',
          },
        ],
        'import/no-restricted-paths': [
          'error',
          {
            zones: [
              {
                target: ['src/**/*[!.test].ts', 'src/**/*[!.test].tsx'],
                from: 'src/test-utils',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['**/*'],
      rules: {
        'multiline-comment-style': ['error', 'separate-lines'],
        'local-rules/no-undefined-or': 'error',
      },
    },
    {
      // Configuration/typings typically export objects/definitions that are used outside of the transpiled package
      // (eg not captured by the tsconfig). Because it's typical and not exceptional, this is turned off entirely.
      files: ['**/*.config.*', '**/*.d.ts'],
      rules: {
        'import/no-unused-modules': 'off',
      },
    },
    {
      // Override base config's import/no-unused-modules rule to exclude type definition files
      // Type definition files export types that may be used dynamically, in other packages,
      // or are intentionally available for future use as part of the public API
      // This override must come after the base config's rule to properly exclude type files
      files: ['**/*.ts', '**/*.tsx'],
      excludedFiles: [
        'functions/**',
        'src/types/**/*.ts',
        '**/types/**/*.ts',
        '**/*.d.ts',
        /** 后段 override 会重新打开 unusedExports；config 入口被 tooling 消费，需显式排除 */
        '**/*.config.*',
        'src/__mocks__/**',
        'src/playwright/**',
        'src/test-utils/**',
        'src/test-fixtures/**',
        'src/**/testing/**',
        '**/*TestFixtures.ts',
        '**/*testFixtures.ts',
        '**/*TestDoubles.ts',
        'cypress/utils/**',
        '**/*.e2e.test.ts',
        'src/setupTests.ts',
        'src/setupTests.core.ts',
        'src/setupTests.wagmiConnectorsStub.ts',
        'src/setupTests.wagmi-real.ts',
        'src/setupTests.permit2-integration.ts',
      ],
      rules: {
        'import/no-unused-modules': ['error', { unusedExports: true }],
      },
    },
    {
      // Test fixtures and harness helpers are consumed by Jest/Playwright/Cypress, not production imports.
      files: [
        'src/**/testing/**/*',
        'src/test-fixtures/**/*',
        'src/state/swap/testFixtures.ts',
        'src/state/send/sendContextTestFixtures.ts',
        'src/components/Logo/queryTokenLogoTestFixtures.ts',
        '**/*E2e.ts',
      ],
      rules: {
        'import/no-unused-modules': 'off',
      },
    },
    {
      // Storybook: `default` / named story exports are loaded by the Storybook runtime, not by other app modules.
      files: ['**/*.stories.ts', '**/*.stories.tsx'],
      rules: {
        'import/no-unused-modules': 'off',
      },
    },
    {
      // Explicitly disable for type files (must come after the above override to ensure it takes precedence)
      files: ['src/types/**/*.ts', '**/types/**/*.ts'],
      rules: {
        'import/no-unused-modules': 'off',
      },
    },
    {
      // Disable import/no-unused-modules for component files that export styled components
      // These may be used dynamically or in ways that ESLint cannot detect
      files: ['src/components/DropdownSelector/index.tsx'],
      rules: {
        'import/no-unused-modules': 'off',
      },
    },
    {
      // Constants, hooks, utils, and contexts files export definitions that may be used dynamically,
      // in other packages, or are intentionally available for future use
      files: [
        'src/constants/**/*.ts',
        'src/contexts/**/*.tsx',
        'src/hooks/**/*.ts',
        'src/hooks/**/*.tsx',
        'src/utils/**/*.ts',
        'src/graphql/**/*.ts',
      ],
      rules: {
        'import/no-unused-modules': 'off',
      },
    },
    {
      files: ['**/*.ts', '**/*.tsx'],
      rules: {
        '@typescript-eslint/no-restricted-imports': [
          'error',
          {
            paths: [
              tamaguiWebStyledPathRule,
              {
                name: 'qs',
                importNames: ['ParsedQs'],
                message: 'Use QueryObject/QueryValue from `types/query` instead of ParsedQs.',
              },
            ],
          },
        ],
        'import/no-restricted-paths': [
          'error',
          {
            zones: [
              {
                target: ['src/**/*[!.test].ts', 'src/**/*[!.test].tsx'],
                from: 'src/test-utils',
              },
            ],
          },
        ],
        'no-restricted-syntax': [
          'error',
          {
            selector: ':matches(ExportAllDeclaration)',
            message: 'Barrel exports bloat the bundle size by preventing tree-shaking.',
          },
          {
            selector: `:matches(Literal[value='NATIVE'])`,
            message:
              "Don't use the string 'NATIVE' directly. Use the NATIVE_CHAIN_ID variable from constants/tokens instead.",
          },
          {
            selector:
              'ImportDeclaration[source.value="src/nft/components/icons"], ImportDeclaration[source.value="nft/components/icons"]',
            message: 'Please import icons from nft/components/iconExports instead of directly from icons.tsx',
          },
          // TODO(WEB-4251) - remove useWeb3React rules once web3 react is removed
          {
            selector: `VariableDeclarator[id.type='ObjectPattern'][init.callee.name='useWeb3React'] > ObjectPattern > Property[key.name='account']`,
            message:
              "Do not use account directly from useWeb3React. Use the useAccount hook from 'hooks/useAccount' instead.",
          },
          {
            selector: `VariableDeclarator[id.type='ObjectPattern'][init.callee.name='useWeb3React'] > ObjectPattern > Property[key.name='chainId']`,
            message:
              "Do not use chainId directly from useWeb3React. Use the useAccount hook from 'hooks/useAccount' and access account.chainId instead.",
          },
          {
            selector: `VariableDeclarator[id.type='ObjectPattern'][init.callee.name='useAccount'] > ObjectPattern > Property[key.name='address']`,
            message:
              "Do not use address directly from useWeb3React. Use the useAccount hook from 'hooks/useAccount' and access account.address instead.",
          },
          {
            selector: `TSTypeAssertion[typeAnnotation.typeName.name='Address'], TSAsExpression[typeAnnotation.typeName.name='Address'], TSAsExpression[typeAnnotation.type='TSUnionType'] TSTypeReference[typeName.name='Address'], TSTypeAssertion[typeAnnotation.type='TSUnionType'] TSTypeReference[typeName.name='Address']`,
            message:
              'Do not use type assertions with "<Address>". Use `assumeOxAddress` to treat a string as an address, or isAddress/getAddress from viem to validate a string as an Address.',
          },
        ],
      },
    },
    {
      files: ['**/*.e2e.test.ts'],
      rules: {
        'no-restricted-syntax': [
          'error',
          {
            selector: 'CallExpression[callee.property.name="getByTestId"] > Literal',
            message:
              'Use TestID enum from uniswap/src/test/fixtures/testIDs instead of string literals with getByTestId (e.g. TestID.SwapSettings)',
          },
        ],
      },
    },
    {
      files: ['**/*.ts', '**/*.tsx'],
      excludedFiles: ['src/analytics/*'],
      rules: {},
    },
    {
      files: ['scripts/copy-token-logos.js', 'src/setupProxy.js'],
      env: { node: true, browser: false },
      parserOptions: { ecmaVersion: 2022, sourceType: 'script' },
    },
    {
      // CommonJS tooling (craco / jest / hardhat / webpack configs) runs in Node, never in the browser bundle.
      files: ['**/*.cjs'],
      env: { node: true, browser: false },
      parserOptions: { ecmaVersion: 2022, sourceType: 'script' },
    },
    {
      files: ['hardhat.config.js', 'webpack.analyze.js'],
      env: { node: true, browser: false },
      parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
    },
    {
      files: ['scripts/**/*.js'],
      excludedFiles: ['scripts/copy-token-logos.js'],
      env: { node: true, browser: false },
      parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
    },
    {
      files: ['scripts/**/*.mjs', 'playwright-global-*.mjs', 'playwright-exit-reporter.mjs', 'playwright/**/*.mjs'],
      env: { node: true, browser: false },
      globals: {
        globalThis: 'readonly',
        window: 'readonly',
        document: 'readonly',
      },
      parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
    },
    {
      // Upstream-synced migrate/horizontal chart surface — not wired in local create loop yet.
      files: ['src/features/Liquidity/charts/D3HorizontalLiquidityChart/**'],
      rules: {
        'import/no-unused-modules': 'off',
      },
    },
    {
      files: [
        'src/__mocks__/**/*.ts',
        'src/__mocks__/**/*.tsx',
        'src/playwright/**/*.ts',
        'src/playwright/**/*.tsx',
      ],
      rules: {
        'import/no-unused-modules': 'off',
      },
    },
    {
      files: ['src/test-utils/**/*.ts', 'src/test-utils/**/*.tsx'],
      rules: {
        'import/no-restricted-paths': 'off',
        'import/no-unused-modules': 'off',
        'no-relative-import-paths/no-relative-import-paths': 'off',
      },
    },
    {
      files: ['src/setupTests.wagmiConnectorsStub.ts'],
      rules: {
        'import/no-restricted-paths': 'off',
      },
    },
    ...require('@uniswap/eslint-config/overrides/tamaguiConfigEntry'),
  ],
}
