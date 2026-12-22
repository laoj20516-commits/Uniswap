#!/usr/bin/env node
/**
 * Optional: pwa:vite:build then stack:restart.
 * Does NOT run pwa:vite:install (AUTO_INSTALL_ON_RESTART=false).
 * Mode A freeze: R5.47-ARCHITECTURE-MODE-A-FREEZE.zh.md
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vitePkg = path.join(pkg, 'web/pwa-vite/package.json');
const viteNm = path.join(pkg, 'web/pwa-vite/node_modules/vite');

if (!fs.existsSync(vitePkg)) {
  console.error('missing web/pwa-vite — Mode A Vite PWA package not found');
  process.exit(2);
}
if (!fs.existsSync(viteNm)) {
  console.error('web/pwa-vite deps missing. Run once: npm run pwa:vite:install');
  process.exit(2);
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, {
    cwd: pkg,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: process.env,
  });
  if (r.status !== 0) process.exit(r.status || 1);
}

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
console.error('[stack:restart:pwa] building Vite PWA (no install)…');
run(npm, ['run', 'pwa:vite:build']);
console.error('[stack:restart:pwa] restarting product stack…');
run(npm, ['run', 'stack:restart']);
