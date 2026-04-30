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
  parserOptions: {
    project: 'tsconfig.json',
    tsconfigRootDir: __dirname,
    ecmaVersion: 2018,
    sourceType: 'module',
  },
}
