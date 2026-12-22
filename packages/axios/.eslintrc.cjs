module.exports = {
  root: true,
  extends: ['@uniswap/eslint-config/native'],
  ignorePatterns: [
    'node_modules',
    'dist',
    '.turbo',
    'vendor/**',
    '.eslintrc.cjs',
    '**/*.cjs',
    'scripts/**',
  ],
  rules: {
    'check-file/no-index': 'off',
  },
  parserOptions: {
    project: 'tsconfig.json',
    tsconfigRootDir: __dirname,
    ecmaVersion: 2018,
    sourceType: 'module',
  },
}
