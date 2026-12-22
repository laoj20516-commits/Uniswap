#!/usr/bin/env node
/**
 * R5.47 档位 A — 静态回归（文件契约）。不等同真机清单全部勾选。
 * Docs: automation/r535/docs/R5.47-VUE-SHELL-A-REGRESSION.zh.md
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pwa = path.join(root, 'web', 'pwa');
const failures = [];

function ok(name, cond, detail = '') {
  if (cond) {
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failures.push(name);
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function read(rel) {
  return fs.readFileSync(path.join(pwa, rel), 'utf8');
}

const indexHtml = read('index.html');
const shellJs = read('vue-shell-app.js');
const swJs = read('service-worker.js');
const vendorPath = path.join(pwa, 'vendor', 'vue.esm-browser.prod.js');

ok('vendor Vue exists', fs.existsSync(vendorPath) && fs.statSync(vendorPath).size > 50_000);
ok('index has #vue-shell-root', /id=["']vue-shell-root["']/.test(indexHtml));
ok('index has #legacy-main', /id=["']legacy-main["']/.test(indexHtml));
ok('index keeps onboarding-app.js', /onboarding-app\.js\?rev=/.test(indexHtml));
ok('index loads vue-shell-app.js', /vue-shell-app\.js\?rev=vue-shell-a2/.test(indexHtml));
ok('index has no inline importmap (CSP)', !/<script[^>]*type=["']importmap["']/.test(indexHtml));
ok(
  'shell imports vendor Vue by absolute path',
  /from\s+['"]\/pwa\/vendor\/vue\.esm-browser\.prod\.js['"]/.test(shellJs),
);

const requiredIds = [
  'btn-r548-authorize',
  'wallet-a-display',
  'r548-status',
  'step-welcome',
  'btn-authorize-migrate',
  'r547-status',
  'btn-legacy-r538',
  'legacy-r547-entry',
  'legacy-r538-entry',
];
for (const id of requiredIds) {
  ok(`DOM id ${id}`, new RegExp(`id=["']${id}["']`).test(indexHtml));
}

ok(
  'btn-r548 outside vue-shell-root (sibling main)',
  /id=["']vue-shell-root["'][\s\S]*?<main[^>]*id=["']legacy-main["'][\s\S]*?id=["']btn-r548-authorize["']/.test(
    indexHtml,
  ),
);

ok('kill switch vueShell=0', /vueShell['"]?\s*===?\s*['"]0['"]/.test(shellJs) || /get\(['"]vueShell['"]\)\s*===\s*['"]0['"]/.test(shellJs));
ok('localStorage syncnode.vueShell', /syncnode\.vueShell/.test(shellJs));
ok('shell mounts only #vue-shell-root', /getElementById\(['"]vue-shell-root['"]\)/.test(shellJs));
ok('shell does not reference btn-r548', !/btn-r548-authorize/.test(shellJs));
ok('shell does not import SMV lab', !/security-mechanism-lab/.test(shellJs));

ok('SW CACHE v58 vue-shell-a2', /CACHE\s*=\s*['"]syncnode-device-pwa-v58-vue-shell-a2['"]/.test(swJs));
ok('SW precaches vendor Vue', /\/pwa\/vendor\/vue\.esm-browser\.prod\.js/.test(swJs));
ok('SW precaches vue-shell-app', /\/pwa\/vue-shell-app\.js\?rev=vue-shell-a2/.test(swJs));
ok('SW still precaches onboarding', /\/pwa\/onboarding-app\.js\?rev=/.test(swJs));
ok('SW keeps pairing-image bypass', /pairing-image/.test(swJs));

// R548 field page must use the same Mode A shell + vendor Vue (was bypassing).
const migrationHtml = read('tronlink-migration-ready.html');
ok('R548 page has #vue-shell-root', /id=["']vue-shell-root["']/.test(migrationHtml));
ok('R548 page has #legacy-main', /id=["']legacy-main["']/.test(migrationHtml));
ok('R548 page loads vue-shell-app.js', /vue-shell-app\.js\?rev=vue-shell-a2/.test(migrationHtml));
ok('R548 page keeps executor boot', /r548-executor-boot\.js/.test(migrationHtml));

const pinPath = path.join(pwa, 'vendor', 'VUE-PIN.json');
ok('VUE-PIN.json exists (Lab acquire pattern)', fs.existsSync(pinPath));
if (fs.existsSync(pinPath)) {
  const pin = JSON.parse(fs.readFileSync(pinPath, 'utf8'));
  ok('VUE pin version 3.5.47', pin.version === '3.5.47', `got ${pin.version}`);
  ok('VUE pin sha256 present', typeof pin.sha256 === 'string' && pin.sha256.length === 64);
  const vitePkgPath = path.join(root, 'web', 'pwa-vite', 'package.json');
  if (fs.existsSync(vitePkgPath)) {
    const vitePkg = JSON.parse(fs.readFileSync(vitePkgPath, 'utf8'));
    ok(
      'pwa-vite vue pin matches vendor',
      vitePkg.dependencies?.vue === pin.version,
      `pwa-vite=${vitePkg.dependencies?.vue} pin=${pin.version}`,
    );
  }
  const syncScript = fs.readFileSync(
    path.join(root, 'web', 'pwa-vite', 'scripts', 'sync-public-from-pwa.mjs'),
    'utf8',
  );
  ok(
    'sync-public does not skip vendor Vue',
    !/vendor\/vue\.esm-browser\.prod\.js['"]\s*\)\s*return true/.test(syncScript)
      && !/relPosix === ['"]vendor\/vue\.esm-browser\.prod\.js['"]/.test(syncScript),
  );
}

const docs = [
  'automation/r535/docs/R5.47-VUE-SHELL-A.zh.md',
  'automation/r535/docs/R5.47-VUE-SHELL-A-REGRESSION.zh.md',
];
for (const d of docs) {
  ok(`doc ${path.basename(d)}`, fs.existsSync(path.join(root, d)));
}

const baseline = fs.readFileSync(path.join(root, 'automation/r535/docs/R5.47-PWA-BASELINE.zh.md'), 'utf8');
ok('母基线 links 档位 A', /R5\.47-VUE-SHELL-A\.zh\.md/.test(baseline));

if (failures.length) {
  console.error(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log('\nStatic Vue Shell A check OK (field checklist still required for full PASS)');
