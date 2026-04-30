const path = require('path')

module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: {
    project: [path.join(__dirname, 'tsconfig.json')],
    ecmaVersion: 2020,
    sourceType: 'module'
  },
  plugins: ['@typescript-eslint'],
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended'
  ],
  env: {
    node: true,
    es6: true
  },
  rules: {
    'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
    '@typescript-eslint/no-unused-vars': 'warn',
    'no-eval': 'error',
    'no-implied-eval': 'error',
    'semi': ['warn', 'always'],
    'quotes': ['warn', 'single', { 'avoidEscape': true }],
    'indent': ['warn', 2],
    'max-len': ['warn', { 'code': 120 }],
    'camelcase': 'warn',
    '@typescript-eslint/explicit-module-boundary-types': 'warn',
    '@typescript-eslint/no-explicit-any': 'warn'
  },
  overrides: [
    {
      files: ['scripts/**/*.{js,ts}'],
      rules: {
        'no-console': 'off'
      }
    },
    {
      files: ['.eslintrc.js'],
      parser: 'espree',  // 对于.eslintrc.js使用普通的JavaScript解析器
      parserOptions: {
        ecmaVersion: 2020,
        sourceType: 'module'
      }
    }
  ],
  ignorePatterns: [
    'dist/**',
    'node_modules/**',
    'coverage/**',
    'artifacts/**',
    'cache/**',
    'typechain-types/**'
  ]
};