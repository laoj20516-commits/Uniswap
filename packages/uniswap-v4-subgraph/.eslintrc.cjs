require('@uniswap/eslint-config/load')

module.exports = {
  root: true,
  extends: ['@uniswap/eslint-config/node'],
  rules: {
    '@typescript-eslint/no-inferrable-types': 'off',
    'import/no-unused-modules': 'off',
    '@typescript-eslint/no-restricted-imports': 'off',
    '@typescript-eslint/no-unused-vars': [
      'error',
      {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^(_|e|error)$',
      },
    ],
    '@typescript-eslint/no-non-null-assertion': 'off',
    '@typescript-eslint/no-explicit-any': 'off',
    // v6+ removed `ban-types`; `no-restricted-types` defaults ban nothing — BigInt stays allowed.
  },
  overrides: [
    {
      files: ['**/*.ts', '**/*.tsx'],
      parserOptions: {
        project: './tsconfig.json',
        tsconfigRootDir: __dirname,
      },
    },
    {
      files: ['scripts/**/*.ts', 'tests/**/*.ts'],
      rules: {
        'no-console': 'off',
        'react/forbid-elements': 'off',
        'security/detect-non-literal-regexp': 'off',
      },
    },
    {
      files: ['src/**/index.ts'],
      rules: {
        'check-file/no-index': 'off',
      },
    },
    {
      files: ['tests/**/*.ts'],
      settings: {
        jest: {
          version: 26,
        },
        // jest is added as a plugin in our org's eslint config, but we use
        // matchstick, and this would crash when linting matchstick files.
        'disable/plugins': ['jest'],
      },
    },
  ],
}
