require('@uniswap/eslint-config/load')

module.exports = {
  root: true,
  extends: ['@uniswap/eslint-config/node'],
  rules: {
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
    '@typescript-eslint/no-this-alias': [
      'error',
      {
        allowDestructuring: true,
        allowedNames: ['self'],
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
      files: ['packages/**/index.ts'],
      rules: {
        'check-file/no-index': 'off',
        '@typescript-eslint/triple-slash-reference': 'off',
      },
    },
  ],
  ignorePatterns: ['generated/*', 'build/*', '**/*.template.ts'],
}
