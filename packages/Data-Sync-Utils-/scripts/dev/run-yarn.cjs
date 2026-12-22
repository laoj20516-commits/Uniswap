/**
 * Portable yarn entry: Yarn classic 1.22.19 with YARN_IGNORE_PATH.
 * Invoked by repo-root yarn.cmd / yarn.ps1.
 *
 * Why vendor: package.json packageManager is npm (so VS Code CodeLens uses
 * `npm run` and avoids parent monorepo Yarn 4). Corepack then refuses `yarn`
 * with "configured to use npm". The vendored classic CLI ignores that field.
 *
 * Ensure vendor file via: node scripts/dev/sync-toolchain.cjs
 */
const { spawnSync } = require('child_process');
const path = require('path');
const { resolveYarnInvocation } = require('./yarn-invocation.cjs');

const root = path.resolve(__dirname, '../..');

function main() {
  let yarn;
  try {
    yarn = resolveYarnInvocation();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }

  const result = spawnSync(yarn.command, [...yarn.args, ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: { ...process.env, ...yarn.env },
    cwd: root,
  });
  process.exit(result.status == null ? 1 : result.status);
}

main();
