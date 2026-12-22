#!/usr/bin/env node
/**
 * npm run test:forge [-- <forge test args>] — Foundry fuzz + invariant suite (test/foundry).
 * forge resolves from FOUNDRY_BIN or ~/.foundry/bin only; nothing falls back to PATH.
 * forge-std comes from ../Data-Sync-Utils-/lib via foundry.toml remappings, so --offline
 * keeps the run from fetching anything. Hardhat remains the build of record.
 */
'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '..');
const binDir = process.env.FOUNDRY_BIN
  ? path.resolve(process.env.FOUNDRY_BIN)
  : path.join(os.homedir(), '.foundry', 'bin');
const forge = path.join(binDir, process.platform === 'win32' ? 'forge.exe' : 'forge');

if (!fs.existsSync(forge)) {
  console.error(`forge not found at ${forge}; install Foundry (foundryup) or set FOUNDRY_BIN.`);
  process.exit(127);
}

const forgeStd = path.resolve(root, '..', 'Data-Sync-Utils-', 'lib', 'forge-std', 'src', 'Test.sol');
if (!fs.existsSync(forgeStd)) {
  console.error(`forge-std not found at ${forgeStd}; run \`git submodule update --init\` in ../Data-Sync-Utils-.`);
  process.exit(127);
}

const version = spawnSync(forge, ['--version'], { encoding: 'utf8' });
console.log((version.stdout || '').split('\n')[0]);

const result = spawnSync(forge, ['test', '--offline', ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
});
if (result.error) {
  console.error(`Failed to start forge: ${result.error.message}`);
  process.exit(127);
}
process.exit(result.status ?? 1);
