#!/usr/bin/env node
/**
 * Pin Vue for classic /pwa/ vendor (Lab U12 / vitest-trees style).
 * Source of truth: npm vue@PIN → web/pwa/vendor/vue.esm-browser.prod.js
 * pwa-vite must use the same PIN (bundled shell); classic pages import absolute /pwa/vendor/…
 * Does not flip PRODUCTION_E2E_SUCCESS / DEVICE_TRUST_VERIFIED.
 */
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PIN = {
  id: 'VUE',
  name: 'Vue',
  npmPackage: 'vue',
  version: '3.5.47',
  officialSource: 'https://github.com/vuejs/core',
  build: 'vue.esm-browser.prod.js',
};

const pwaVite = path.join(root, 'web', 'pwa-vite');
const vendorDir = path.join(root, 'web', 'pwa', 'vendor');
const dest = path.join(vendorDir, PIN.build);
const pinPath = path.join(vendorDir, 'VUE-PIN.json');
const labRef = path.join(
  root,
  '..',
  'syncnode-device-trust-verification-lab',
  'upstream',
  'trees',
  'vitest',
);

function sha256File(p) {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function resolveVueDist() {
  const candidates = [
    path.join(pwaVite, 'node_modules', 'vue', 'dist', PIN.build),
    path.join(root, 'node_modules', 'vue', 'dist', PIN.build),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function ensureVueInstalled() {
  let src = resolveVueDist();
  if (src) return src;
  console.error(`[VUE] installing ${PIN.npmPackage}@${PIN.version} in web/pwa-vite…`);
  const r = spawnSync(
    'npm',
    ['install', `${PIN.npmPackage}@${PIN.version}`, '--save-exact', '--no-fund', '--no-audit'],
    {cwd: pwaVite, encoding: 'utf8', shell: true},
  );
  if (r.status !== 0) {
    throw new Error(`npm install vue failed: ${(r.stderr || r.stdout || '').slice(0, 800)}`);
  }
  src = resolveVueDist();
  if (!src) throw new Error('vue dist missing after install');
  return src;
}

fs.mkdirSync(vendorDir, {recursive: true});
const src = ensureVueInstalled();
fs.copyFileSync(src, dest);

const pkgJson = JSON.parse(
  fs.readFileSync(path.join(path.dirname(path.dirname(src)), 'package.json'), 'utf8'),
);
const pin = {
  id: PIN.id,
  name: PIN.name,
  version: PIN.version,
  resolvedVersion: pkgJson.version,
  npmPackage: PIN.npmPackage,
  officialSource: PIN.officialSource,
  build: PIN.build,
  vendorPath: 'web/pwa/vendor/vue.esm-browser.prod.js',
  sha256: sha256File(dest),
  bytes: fs.statSync(dest).size,
  labPattern: 'upstream/trees/* acquire + pin (see U12 vitest)',
  labVitestTreePresent: fs.existsSync(labRef),
  pwaViteMustPinExact: PIN.version,
  UPSTREAM_VERIFIED: false,
  PRODUCTION_E2E_SUCCESS: false,
  updatedAt: new Date().toISOString(),
};
fs.writeFileSync(pinPath, `${JSON.stringify(pin, null, 2)}\n`);

// Keep pwa-vite dependency exact-aligned when package.json drifts.
const vitePkgPath = path.join(pwaVite, 'package.json');
if (fs.existsSync(vitePkgPath)) {
  const vitePkg = JSON.parse(fs.readFileSync(vitePkgPath, 'utf8'));
  if (vitePkg.dependencies?.vue !== PIN.version) {
    vitePkg.dependencies = {...vitePkg.dependencies, vue: PIN.version};
    fs.writeFileSync(vitePkgPath, `${JSON.stringify(vitePkg, null, 2)}\n`);
    console.error(`[VUE] pinned web/pwa-vite dependencies.vue → ${PIN.version}`);
  }
}

console.log(JSON.stringify(pin, null, 2));
if (pin.resolvedVersion !== PIN.version) {
  console.error(`[VUE] WARN resolved ${pin.resolvedVersion} ≠ pin ${PIN.version}`);
  process.exitCode = 1;
}
