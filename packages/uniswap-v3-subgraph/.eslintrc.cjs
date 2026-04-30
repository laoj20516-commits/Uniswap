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
        allowDestructuring: true, // Allow `const { props, state } = this`; false by default
        allowedNames: [
          'self', // Allow `const self= this`; `[]` by default
        ],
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
      files: ['script/**/*.ts', 'config/**/*.ts'],
      rules: {
        'no-console': 'off',
        'react/forbid-elements': 'off',
      },
    },
  ],
  ignorePatterns: ['src/types/templates/*'],
}
