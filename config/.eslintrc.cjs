/* eslint-env node */
/**
 * ESLint root for the entire `config/` tree (lint-staged + `config-toolchain` workspace).
 * Rules live in `config/eslint/toolchain.eslintrc.cjs`.
 */
'use strict'

module.exports = {
  root: true,
  extends: [require.resolve('./eslint/toolchain.eslintrc.cjs')],
}
