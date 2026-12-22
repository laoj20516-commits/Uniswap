#!/usr/bin/env node
/**
 * Independent product-side PWA-V01—V08 audit (does not start SMV Lab).
 * Writes automation/r535/docs/R5.47-PWA-V01-V08-ACCEPTANCE.json
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docsJson = path.join(pkg, 'automation/r535/docs/R5.47-PWA-V01-V08-ACCEPTANCE.json');
const freezeJson = path.join(pkg, 'automation/r535/docs/R5.47-ARCHITECTURE-MODE-A-FREEZE.json');
const dist = path.join(pkg, 'web/pwa-dist');
const classicSw = path.join(pkg, 'web/pwa/service-worker.js');
const viteSwSrc = path.join(pkg, 'web/pwa-vite/src/service-worker.js');
const viteCfg = path.join(pkg, 'web/pwa-vite/vite.config.js');
const safeBuild = path.join(pkg, 'scripts/pwa-vite-build-safe.mjs');
const stackPwa = path.join(pkg, 'scripts/stack-restart-pwa.mjs');
const pwaStatic = path.join(pkg, 'server/pwa-static.mjs');

const items = {
  'PWA-V01': { name: 'Vite repeatable build', status: 'NOT_RUN', evidence: [] },
  'PWA-V02': { name: 'Workbox SW lifecycle', status: 'NOT_RUN', evidence: [] },
  'PWA-V03': { name: 'Classic PWA fallback', status: 'NOT_RUN', evidence: [] },
  'PWA-V04': { name: 'Cache isolation', status: 'NOT_RUN', evidence: [] },
  'PWA-V05': { name: 'Build failure preserves dist', status: 'NOT_RUN', evidence: [] },
  'PWA-V06': { name: 'No sensitive cache', status: 'NOT_RUN', evidence: [] },
  'PWA-V07': { name: 'Chromium / WebKit regression', status: 'NOT_RUN', evidence: [] },
  'PWA-V08': { name: 'Product vs SMV Lab isolation', status: 'NOT_RUN', evidence: [] },
};

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function set(id, status, evidence) {
  items[id].status = status;
  items[id].evidence = evidence;
  console.error(`[${id}] ${status} — ${evidence.join('; ')}`);
}

function readText(p) {
  return fs.readFileSync(p, 'utf8');
}

// --- PWA-V05 static gate first (safe build must exist; emptyOutDir must not hit live dist) ---
{
  const cfg = readText(viteCfg);
  const hasSafe = fs.existsSync(safeBuild);
  const usesEnvOut = /SYNCNODE_PWA_DIST_OUT/.test(cfg);
  const pkgJson = JSON.parse(readText(path.join(pkg, 'package.json')));
  const buildScript = pkgJson.scripts?.['pwa:vite:build'] || '';
  const wiredSafe = /pwa-vite-build-safe/.test(buildScript);
  if (hasSafe && usesEnvOut && wiredSafe) {
    set('PWA-V05', 'PASS', [
      'pwa-vite-build-safe.mjs present',
      'vite outDir honors SYNCNODE_PWA_DIST_OUT staging',
      'npm run pwa:vite:build → safe wrapper',
    ]);
  } else {
    set('PWA-V05', 'FAIL', [
      `safeBuild=${hasSafe}`,
      `envOutDir=${usesEnvOut}`,
      `wiredSafe=${wiredSafe}`,
      'emptyOutDir on live pwa-dist is not acceptable',
    ]);
  }
}

// --- PWA-V02 / V04 / V06 from sources ---
{
  const src = readText(viteSwSrc);
  const classic = readText(classicSw);
  const hasPrecache = /precacheAndRoute/.test(src) && /cleanupOutdatedCaches/.test(src);
  const hasSkip = /skip-waiting/.test(src) && /clients\.claim/.test(src);
  const classicCache = (classic.match(/const CACHE = '([^']+)'/) || [])[1] || '';
  const viteRuntime = (src.match(/const RUNTIME = '([^']+)'/) || [])[1] || '';
  const pairingBypass = /pairing-image/.test(src);
  const noStoreGuard = /no-store|private/i.test(src);
  const authGuard = /authorization/i.test(src);

  if (hasPrecache && hasSkip) {
    set('PWA-V02', 'PASS', ['injectManifest Workbox precache+cleanup', 'skip-waiting + clients.claim']);
  } else {
    set('PWA-V02', 'FAIL', [`precache=${hasPrecache}`, `lifecycle=${hasSkip}`]);
  }

  if (classicCache && viteRuntime && classicCache !== viteRuntime) {
    set('PWA-V04', 'PASS', [`classic=${classicCache}`, `viteRuntime=${viteRuntime}`, 'cleanupOutdatedCaches in Vite SW']);
  } else {
    set('PWA-V04', 'FAIL', [`classic=${classicCache}`, `viteRuntime=${viteRuntime}`]);
  }

  if (pairingBypass && noStoreGuard && authGuard) {
    set('PWA-V06', 'PASS', ['pairing-image bypass', 'Cache-Control no-store/private', 'Authorization request guard']);
  } else {
    set('PWA-V06', 'FAIL', [
      `pairingBypass=${pairingBypass}`,
      `noStoreGuard=${noStoreGuard}`,
      `authGuard=${authGuard}`,
    ]);
  }
}

// --- PWA-V03 mount logic ---
{
  const modPath = pathToFileURLSafe(pwaStatic);
  let ok = false;
  let detail = '';
  try {
    const { resolvePwaStaticRoots } = await import(modPath);
    const roots = resolvePwaStaticRoots();
    const classicIndex = fs.existsSync(path.join(roots.classicPwa, 'index.html'));
    detail = `useVite=${roots.useVite}; classicIndex=${classicIndex}`;
    ok = classicIndex && typeof roots.useVite === 'boolean';
    // Soft check: if dist missing, useVite must be false
    const distIndex = fs.existsSync(path.join(roots.viteDist, 'index.html'));
    if (!distIndex && roots.useVite) ok = false;
  } catch (e) {
    detail = String(e?.message || e);
  }
  set('PWA-V03', ok ? 'PASS' : 'FAIL', [detail, 'mountPwaStatic: vite first else classic']);
}

function pathToFileURLSafe(p) {
  const u = path.resolve(p).replace(/\\/g, '/');
  return u.startsWith('/') ? `file://${u}` : `file:///${u}`;
}

// --- PWA-V08 isolation (static) ---
{
  const freeze = JSON.parse(readText(freezeJson));
  const ports = freeze.runtimes || {};
  const p8443 = ports.relay?.port === 8443;
  const p8785 = ports.v25?.port === 8785;
  const p5180 = ports.pwaViteDev?.port === 5180;
  const p5179 = ports.smvDashboard?.port === 5179;
  const stackSrc = readText(stackPwa);
  const noLabInStack = !/5179|smv:dashboard|security-mechanism-lab/i.test(stackSrc);
  const noAutoInstall = freeze.AUTO_INSTALL_ON_RESTART === false && freeze.AUTO_BUILD_ON_RESTART === false;
  if (p8443 && p8785 && p5180 && p5179 && noLabInStack && noAutoInstall) {
    set('PWA-V08', 'PASS', [
      'ports 8443/8785/5180/5179 distinct in freeze JSON',
      'stack-restart-pwa does not start Lab',
      'AUTO_INSTALL/BUILD_ON_RESTART=false',
    ]);
  } else {
    set('PWA-V08', 'FAIL', [
      `ports=${p8443}/${p8785}/${p5180}/${p5179}`,
      `noLabInStack=${noLabInStack}`,
      `noAutoInstall=${noAutoInstall}`,
    ]);
  }
}

// --- PWA-V07: chromium script exists; WebKit not claimed ---
{
  const reg = path.join(pkg, 'scripts/r547-vue-shell-a-regression.mjs');
  if (fs.existsSync(reg)) {
    set('PWA-V07', 'BLOCKED', [
      'Chromium runner present (r547:vue-shell-a-regression) — run separately for live PASS',
      'WebKit / Safari FIELD not independently verified in this audit',
    ]);
  } else {
    set('PWA-V07', 'FAIL', ['missing r547-vue-shell-a-regression.mjs']);
  }
}

// --- PWA-V01: optional live double-build when deps exist ---
{
  const viteOk = fs.existsSync(path.join(pkg, 'web/pwa-vite/node_modules/vite'));
  if (!viteOk) {
    set('PWA-V01', 'BLOCKED', ['vite deps missing — run pwa:vite:install']);
  } else if (process.env.PWA_V01_SKIP_BUILD === '1') {
    const required = ['index.html', 'service-worker.js', 'syncnode-pwa-vite.json', 'onboarding-app.js'];
    const missing = required.filter((f) => !fs.existsSync(path.join(dist, f)));
    set(
      'PWA-V01',
      missing.length ? 'FAIL' : 'PASS',
      missing.length ? [`missing: ${missing.join(',')}`] : ['skipped rebuild; existing dist complete', ...required],
    );
  } else {
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const runBuild = () =>
      spawnSync(npm, ['run', 'pwa:vite:build'], {
        cwd: pkg,
        stdio: 'inherit',
        shell: process.platform === 'win32',
        env: process.env,
      });
    const r1 = runBuild();
    if (r1.status !== 0) {
      set('PWA-V01', 'FAIL', ['first build failed']);
    } else {
      const h1 = sha256File(path.join(dist, 'service-worker.js'));
      const marker1 = readText(path.join(dist, 'syncnode-pwa-vite.json'));
      const r2 = runBuild();
      if (r2.status !== 0) {
        set('PWA-V01', 'FAIL', ['second build failed; first dist should still exist (V05)']);
      } else {
        const required = ['index.html', 'service-worker.js', 'syncnode-pwa-vite.json', 'onboarding-app.js'];
        const missing = required.filter((f) => !fs.existsSync(path.join(dist, f)));
        const h2 = sha256File(path.join(dist, 'service-worker.js'));
        const marker2 = JSON.parse(readText(path.join(dist, 'syncnode-pwa-vite.json')));
        if (missing.length) {
          set('PWA-V01', 'FAIL', [`missing after rebuild: ${missing.join(',')}`]);
        } else {
          set('PWA-V01', 'PASS', [
            'two consecutive pwa:vite:build OK',
            `swSha first=${h1.slice(0, 12)}… second=${h2.slice(0, 12)}…`,
            `marker.mode=${marker2.mode}`,
            `BUSINESS_REWRITE=${marker2.BUSINESS_REWRITE}`,
            `marker1Bytes=${marker1.length}`,
          ]);
        }
      }
    }
  }
}

const statuses = Object.values(items).map((x) => x.status);
const allPass = statuses.every((s) => s === 'PASS');
const verified = allPass;

const out = {
  title: 'PRODUCT_PWA_V01_V08_ACCEPTANCE',
  phase: 'post_architecture_freeze_security_acceptance',
  auditedAt: new Date().toISOString(),
  ARCHITECTURE_MODE: 'A',
  ARCHITECTURE_FROZEN: true,
  numbering: {
    product: 'PWA-V01..PWA-V08',
    smvLab: 'V01..V18',
    note: 'Do not conflate product PWA-V* with Lab V*',
  },
  PWA_V01_V08_VERIFIED: verified,
  UPSTREAM_UG_VERIFIED: false,
  PRODUCTION_E2E_SUCCESS: false,
  FINAL_RELEASE: 'BLOCKED',
  items,
  auditCommand: 'npm run pwa:v01-v08:audit',
  docs: {
    acceptance: 'R5.47-PWA-V01-V08-ACCEPTANCE.zh.md',
    freeze: 'R5.47-ARCHITECTURE-MODE-A-FREEZE.zh.md',
  },
};

fs.writeFileSync(docsJson, `${JSON.stringify(out, null, 2)}\n`, 'utf8');
console.error(`\nPWA_V01_V08_VERIFIED=${verified}`);
console.error(`wrote ${docsJson}`);
process.exit(verified ? 0 : 1);
