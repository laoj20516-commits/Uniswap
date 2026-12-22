/**
 * Single config for the whole monorepo (use with `yarn lint:staged`).
 * Subpackages may still list `lint-staged` in package.json for standalone/docs;
 * the pre-commit hook always passes `--config` here so behavior stays unified.
 */
export default {
  '*.{ts,tsx,js,jsx,mjs,cjs}': ['eslint --fix', 'prettier --write'],
  '*.{json,md,css,scss,html,yml,yaml,graphql}': 'prettier --write',
  // Yarn Berry lockfile: classic `yarn-deduplicate` cannot parse __metadata format
  'yarn.lock': 'yarn dedupe',
}
