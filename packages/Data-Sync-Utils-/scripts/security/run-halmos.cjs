/**
 * `yarn security:halmos [halmos args]` — run the Halmos proofs in test/halmos
 * with the pinned install from `yarn security:tools`. Bounds come from halmos.toml.
 */
const { spawnSync } = require('child_process');
const { prependLocalToolPath } = require('../dev/local-tool-path.cjs');

prependLocalToolPath(process.cwd());
const result = spawnSync('halmos', ['--no-status', ...process.argv.slice(2)], {
  stdio: 'inherit',
  shell: false,
});
if (result.error && result.error.code === 'ENOENT') {
  console.error('halmos not found. Run `yarn security:tools` first.');
  process.exitCode = 127;
} else if (result.error) {
  throw result.error;
} else {
  process.exitCode = result.status ?? 1;
}
