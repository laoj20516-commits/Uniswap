#!/usr/bin/env node
/**
 * PWA-V05: build into staging; only replace web/pwa-dist on success.
 * Failed builds leave the previous valid dist intact.
 * Mode A — R5.47-PWA-V01-V08-ACCEPTANCE.zh.md
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const viteRoot = path.join(pkg, 'web/pwa-vite');
const dist = path.join(pkg, 'web/pwa-dist');
const staging = path.join(pkg, 'web/pwa-dist-staging');
const backup = path.join(pkg, 'web/pwa-dist-prev');

function rmrf(p) {
  fs.rmSync(p, { recursive: true, force: true });
}

function hasIndex(dir) {
  return fs.existsSync(path.join(dir, 'index.html'));
}

if (!fs.existsSync(path.join(viteRoot, 'node_modules/vite'))) {
  console.error('web/pwa-vite deps missing. Run once: npm run pwa:vite:install');
  process.exit(2);
}

rmrf(staging);
fs.mkdirSync(staging, { recursive: true });

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const env = {
  ...process.env,
  SYNCNODE_PWA_DIST_OUT: staging,
};
console.error('[pwa:vite:build] staging →', staging);

const build = spawnSync(npm, ['run', 'build'], {
  cwd: viteRoot,
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env,
});

if (build.status !== 0) {
  console.error('[pwa:vite:build] FAILED — leaving existing pwa-dist untouched (PWA-V05)');
  rmrf(staging);
  process.exit(build.status || 1);
}

if (!hasIndex(staging) || !fs.existsSync(path.join(staging, 'service-worker.js'))) {
  console.error('[pwa:vite:build] staging incomplete — abort swap; pwa-dist untouched');
  rmrf(staging);
  process.exit(1);
}

rmrf(backup);
if (hasIndex(dist)) {
  fs.renameSync(dist, backup);
}
try {
  fs.renameSync(staging, dist);
} catch (err) {
  console.error('[pwa:vite:build] swap failed — restoring previous dist if any');
  if (fs.existsSync(backup) && !hasIndex(dist)) {
    fs.renameSync(backup, dist);
  }
  rmrf(staging);
  throw err;
}
rmrf(backup);
console.error('[pwa:vite:build] OK →', dist);
process.exit(0);
