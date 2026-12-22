#!/usr/bin/env node
/**
 * Copy legacy /pwa/ business assets into public/ for Vite PWA build.
 * Skips Vite-managed entrypoints (index, vue-shell, classic SW).
 * Mode A: BUSINESS_REWRITE=false — do not transform business ESM.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcPwa = path.resolve(root, '../pwa');
const publicDir = path.join(root, 'public');

const SKIP = new Set([
  'index.html',
  // Keep classic vue-shell-app.js in public/ so R548 pages
  // (tronlink-migration-ready.html) can import /pwa/vue-shell-app.js under pwa-dist.
  // Vite index.html still uses the bundled shell from src/main.js — dual path is Mode A.
  'service-worker.js',
]);

function shouldSkip(relPosix) {
  const base = path.posix.basename(relPosix);
  // Do NOT skip vendor/vue.esm-browser.prod.js — R548 pages under pwa-dist must
  // resolve /pwa/vendor/* (same pin as Lab U12-style acquire; Vite shell uses npm vue@PIN).
  return SKIP.has(base);
}

function rimraf(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function copyTree(from, to, rel = '') {
  const entries = fs.readdirSync(from, { withFileTypes: true });
  for (const ent of entries) {
    const relPosix = rel ? `${rel}/${ent.name}` : ent.name;
    if (shouldSkip(relPosix.replace(/\\/g, '/'))) continue;
    const srcPath = path.join(from, ent.name);
    const destPath = path.join(to, ent.name);
    if (ent.isDirectory()) {
      fs.mkdirSync(destPath, { recursive: true });
      copyTree(srcPath, destPath, relPosix);
    } else if (ent.isFile()) {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

rimraf(publicDir);
fs.mkdirSync(publicDir, { recursive: true });
copyTree(srcPwa, publicDir);

const count = [];
function walk(dir, rel = '') {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${ent.name}` : ent.name;
    if (ent.isDirectory()) walk(path.join(dir, ent.name), r);
    else count.push(r);
  }
}
walk(publicDir);
console.log(`pwa-vite sync-public: ${count.length} files from web/pwa → public/`);
