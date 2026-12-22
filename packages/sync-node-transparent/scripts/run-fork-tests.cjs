#!/usr/bin/env node
/**
 * npm run test:fork — preflight, then the canonical-Permit2 suite on a pinned mainnet fork.
 * Sets MAINNET_FORK=1 for the Hardhat child only (no cross-env dependency). Requires
 * MAINNET_RPC_URL in the current shell session (archive-capable mainnet RPC). Read-only.
 */
'use strict';

const { spawnSync } = require('child_process');

function run(cmd, args, extraEnv = {}) {
  const result = spawnSync(cmd, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...extraEnv },
  });
  if (result.error) {
    console.error(`Failed to start ${cmd}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

if (!process.env.MAINNET_RPC_URL || !process.env.MAINNET_RPC_URL.trim()) {
  console.error('MAINNET_RPC_URL is required for npm run test:fork (set it in this shell session; never commit it).');
  process.exit(1);
}

run('npx', ['ts-node', 'scripts/check-mainnet-fork.ts']);
run('npx', ['hardhat', 'test', 'test/fork/permit2.fork.test.ts'], { MAINNET_FORK: '1' });
