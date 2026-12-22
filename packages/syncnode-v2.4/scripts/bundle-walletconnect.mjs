#!/usr/bin/env node
/**
 * Bundle @tronweb3/tronwallet-adapter-walletconnect for the static V2.5 page.
 * Uses the esbuild JS API (avoids Windows npx/cmd quoting issues).
 * Run: node scripts/bundle-walletconnect.mjs
 */
import { assertWalletBundleSdk } from '../server/wallet-sdk-catalog.mjs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entry = path.join(root, 'scripts/walletconnect-browser-entry.mjs');
const shim = path.join(root, 'scripts/walletconnect-browser-shims.mjs');
const outDir = path.join(root, 'web/v25/vendor');
const outfile = path.join(outDir, 'walletconnect-adapter.bundle.js');

fs.mkdirSync(outDir, { recursive: true });

async function loadEsbuild() {
  try {
    return await import('esbuild');
  } catch {
    const require = createRequire(import.meta.url);
    try {
      return require('esbuild');
    } catch {
      console.log('esbuild not installed locally; installing esbuild@0.25.0 …');
      const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      const r = spawnSync(npm, ['install', 'esbuild@0.25.0', '--no-save', '--no-fund', '--no-audit'], {
        cwd: root,
        stdio: 'inherit',
        shell: true,
      });
      if (r.status !== 0) process.exit(r.status || 1);
      return await import('esbuild');
    }
  }
}

assertWalletBundleSdk();
const esbuild = await loadEsbuild();
const result = await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  minify: true,
  format: 'esm',
  platform: 'browser',
  target: ['safari15', 'chrome100'],
  outfile,
  inject: [shim],
  define: {
    global: 'globalThis',
    'process.env.NODE_ENV': '"production"',
  },
  legalComments: 'none',
  logLevel: 'warning',
});

if (result.errors?.length) {
  console.error(result.errors);
  process.exit(1);
}

const size = fs.statSync(outfile).size;
const text = fs.readFileSync(outfile, 'utf8');
if (!/\bexport\s*\{[\s\S]*WalletConnectAdapter/.test(text) && !text.includes('WalletConnectAdapter')) {
  // minified may use export{X as WalletConnectAdapter}
  if (!/WalletConnectAdapter/.test(text)) {
    console.error('bundle missing WalletConnectAdapter export');
    process.exit(1);
  }
}
console.log(`walletconnect bundle → ${path.relative(root, outfile)} (${Math.round(size / 1024)} KiB)`);
