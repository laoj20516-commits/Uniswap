#!/usr/bin/env node
/**
 * R5.47 档位 A — Playwright 浏览器回归（§0–§7 可自动化项）。
 * 需要本机 stack：`npm run stack:status` → relay :8443 ready。
 * Origin：SYNCNODE_PWA_ORIGIN（默认 https://127.0.0.1:8443）
 * Engine：SYNCNODE_PWA_BROWSER=chromium|webkit（默认 chromium）
 * Evidence：SYNCNODE_PWA_V07_EVIDENCE（可选，写 JSON）
 *
 * Playwright WebKit ≠ iPhone Safari（PWA-V07-03 FIELD）。
 * 不翻转 PRODUCTION_E2E_SUCCESS。
 */
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const playwright = require('playwright');

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = (process.env.SYNCNODE_PWA_ORIGIN || 'https://127.0.0.1:8443').replace(/\/$/, '');
const PWA = `${ORIGIN}/pwa/?rev=vue-shell-a2`;
const CLASSIC_CACHE = 'syncnode-device-pwa-v58-vue-shell-a2';
const VITE_RUNTIME = 'syncnode-pwa-vite-runtime-v1';
const BROWSER = (process.env.SYNCNODE_PWA_BROWSER || 'chromium').toLowerCase();
const V07_ID = process.env.SYNCNODE_PWA_V07_ID || '';
const EVIDENCE_PATH = process.env.SYNCNODE_PWA_V07_EVIDENCE || '';

const cases = [];
const check = (id, ok, detail = null) => {
  // ok: true | false | 'FIELD'
  cases.push({ id, ok, ...(detail != null ? { detail: String(detail) } : {}) });
  const mark = ok === true ? 'PASS' : ok === 'FIELD' ? 'FIELD' : 'FAIL';
  const line = `${mark.padEnd(5)} ${id}${detail != null ? ` — ${detail}` : ''}`;
  if (ok === true || ok === 'FIELD') console.log(line);
  else console.error(line);
};

function field(id, reason) {
  check(id, 'FIELD', reason);
}

async function probeOrigin() {
  return new Promise((resolve) => {
    const req = https.get(
      `${ORIGIN}/pwa/`,
      { rejectUnauthorized: false, timeout: 8000 },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      },
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function stubDeeplinkAssign(page) {
  await page.evaluate(() => {
    window.__tlAssigns = [];
    try {
      window.location.assign = (href) => {
        window.__tlAssigns.push(String(href));
      };
    } catch {
      /* ignore */
    }
  });
}

function writeEvidence(extra = {}) {
  if (!EVIDENCE_PATH) return;
  const hard = cases.filter((c) => c.ok !== true && c.ok !== 'FIELD');
  const payload = {
    id: V07_ID || (BROWSER === 'webkit' ? 'V07-02' : 'V07-01'),
    browser: BROWSER,
    origin: ORIGIN,
    finishedAt: new Date().toISOString(),
    passed: cases.filter((c) => c.ok === true).length,
    field: cases.filter((c) => c.ok === 'FIELD').length,
    failed: hard.length,
    cases,
    note:
      BROWSER === 'webkit'
        ? 'Playwright WebKit desktop ≠ iPhone Safari FIELD (V07-03)'
        : 'Chromium desktop regression only',
    ...extra,
  };
  fs.mkdirSync(path.dirname(EVIDENCE_PATH), { recursive: true });
  fs.writeFileSync(EVIDENCE_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  console.error(`evidence → ${EVIDENCE_PATH}`);
}

async function main() {
  if (BROWSER !== 'chromium' && BROWSER !== 'webkit') {
    console.error(`unsupported SYNCNODE_PWA_BROWSER=${BROWSER} (use chromium|webkit)`);
    process.exit(2);
  }
  if (!(await probeOrigin())) {
    console.error(`ORIGIN unreachable: ${ORIGIN}/pwa/ (start stack: npm run stack:start)`);
    writeEvidence({ blocked: true, reason: 'origin_unreachable' });
    process.exit(2);
  }

  const launcher = playwright[BROWSER];
  if (!launcher) {
    console.error(`playwright.${BROWSER} unavailable`);
    writeEvidence({ blocked: true, reason: 'engine_unavailable' });
    process.exit(2);
  }

  // Self-signed :8443 — ignoreHTTPSErrors alone is not enough for Chromium SW fetch.
  const launchOpts =
    BROWSER === 'chromium'
      ? {
          headless: true,
          channel: process.platform === 'win32' ? 'chrome' : undefined,
          args: ['--ignore-certificate-errors', '--allow-insecure-localhost'],
        }
      : { headless: true };

  let browser;
  try {
    browser = await launcher.launch(launchOpts);
  } catch (e) {
    console.error(`launch ${BROWSER} failed: ${e.message}`);
    console.error(
      BROWSER === 'webkit'
        ? 'Install WebKit once: npx playwright install webkit'
        : 'Install Chromium/Chrome for Playwright',
    );
    writeEvidence({ blocked: true, reason: String(e.message || e) });
    process.exit(2);
  }

  const consoleErrors = [];
  const smvHits = [];
  let viteMarker = null;

  try {
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => consoleErrors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('request', (req) => {
      const u = req.url();
      if (/security-mechanism-lab/i.test(u)) smvHits.push(u);
    });

    // —— §0 准备 ——
    await page.goto(PWA, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#legacy-main', { timeout: 15000 });
    viteMarker = await page
      .evaluate(async () => {
        try {
          const r = await fetch('/pwa/syncnode-pwa-vite.json', { cache: 'no-store' });
          if (!r.ok) return null;
          return await r.json();
        } catch {
          return null;
        }
      })
      .catch(() => null);

    // Drop stale SW/cache so fresh precache is observable
    await page.evaluate(async () => {
      try {
        const regs = await navigator.serviceWorker?.getRegistrations?.();
        if (regs) await Promise.all(regs.map((r) => r.unregister()));
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
      } catch {
        /* ignore */
      }
    });
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('.vue-shell-bar', { timeout: 20000 });

    check('0.1', (await page.locator('.vue-shell-bar').count()) > 0, 'shell nav visible');

    await page.evaluate(async () => {
      const ready = navigator.serviceWorker?.ready;
      if (!ready) return;
      await Promise.race([ready, new Promise((r) => setTimeout(r, 8000))]);
    });
    // Trigger install precache: revisit after controller claims
    await page.waitForTimeout(1500);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2000);

    const cacheInfo = await page.evaluate(
      async ({ classic, viteRuntime }) => {
        if (!('caches' in window)) {
          return { names: [], hasClassic: false, hasViteRuntime: false, hasWorkbox: false, hasShellAsset: false };
        }
        const names = await caches.keys();
        const hasClassic = names.includes(classic);
        const hasViteRuntime = names.includes(viteRuntime);
        const hasWorkbox = names.some((n) => /workbox|precache/i.test(n));
        let hasShellAsset = false;
        for (const name of names) {
          const cache = await caches.open(name);
          const keys = await cache.keys();
          const urls = keys.map((r) => r.url);
          if (
            urls.some(
              (u) =>
                u.includes('vue-shell-app.js') ||
                u.includes('vue.esm-browser.prod.js') ||
                /\/assets\/index-.*\.js/.test(u) ||
                u.includes('/pwa/index.html'),
            )
          ) {
            hasShellAsset = true;
          }
        }
        return { names, hasClassic, hasViteRuntime, hasWorkbox, hasShellAsset };
      },
      { classic: CLASSIC_CACHE, viteRuntime: VITE_RUNTIME },
    );

    const cacheOk =
      (cacheInfo.hasClassic || cacheInfo.hasViteRuntime || cacheInfo.hasWorkbox) &&
      (cacheInfo.hasShellAsset || Boolean(viteMarker));
    check('0.2', cacheOk, JSON.stringify({ ...cacheInfo, viteMarker: Boolean(viteMarker) }));

    const vueResolveErrors = consoleErrors.filter((m) =>
      /failed to resolve.*vue|Cannot find module.*vue|importmap/i.test(m),
    );
    check('0.3', vueResolveErrors.length === 0, vueResolveErrors[0] || 'no vue resolve errors');

    // —— §1 杀开关 ——
    await page.goto(`${ORIGIN}/pwa/?vueShell=0&rev=vue-shell-a2`, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    check(
      '1.1',
      (await page.locator('.vue-shell-bar').count()) === 0 &&
        (await page.locator('#btn-r548-authorize').count()) === 1,
      'shell off, main intact',
    );

    await page.goto(`${ORIGIN}/pwa/?rev=vue-shell-a2`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.evaluate(() => localStorage.setItem('syncnode.vueShell', '0'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    check(
      '1.2',
      (await page.locator('.vue-shell-bar').count()) === 0 &&
        (await page.locator('#btn-r548-authorize').count()) === 1,
      'localStorage kill',
    );

    await page.evaluate(() => localStorage.removeItem('syncnode.vueShell'));
    await page.goto(`${ORIGIN}/pwa/?rev=vue-shell-a2`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('.vue-shell-bar', { timeout: 10000 });
    check('1.3', (await page.locator('.vue-shell-bar').count()) > 0, 'shell restored');

    // —— §2 DOM 契约 ——
    const dom = await page.evaluate(() => {
      const inMain = (id) => {
        const el = document.getElementById(id);
        if (!el) return { exists: false };
        return {
          exists: true,
          inMain: Boolean(el.closest('#legacy-main')),
          inShell: Boolean(el.closest('#vue-shell-root')),
        };
      };
      return {
        btn: inMain('btn-r548-authorize'),
        wallet: inMain('wallet-a-display'),
        status: inMain('r548-status'),
        welcome: inMain('step-welcome'),
        migrate: inMain('btn-authorize-migrate'),
        btnText: document.getElementById('btn-r548-authorize')?.textContent?.trim() || '',
      };
    });
    check('2.1', dom.btn.exists && dom.btn.inMain && !dom.btn.inShell, JSON.stringify(dom.btn));
    check(
      '2.2',
      dom.wallet.exists && dom.status.exists && dom.welcome.exists && dom.migrate.exists,
      'ids present in main',
    );
    check('2.3', dom.btnText === '打开 TronLink 并继续', dom.btnText);

    // —— §3 R5.48 主路径 ——
    const walletTimeout = BROWSER === 'webkit' ? 45000 : 20000;
    await page
      .waitForFunction(
        () => {
          const t = document.getElementById('wallet-a-display')?.textContent?.trim() || '';
          return t && t !== '加载中…';
        },
        null,
        { timeout: walletTimeout },
      )
      .catch(() => null);
    const walletText = (await page.locator('#wallet-a-display').textContent())?.trim() || '';
    check('3.1', walletText.length > 0 && walletText !== '加载中…', walletText.slice(0, 80));

    await stubDeeplinkAssign(page);
    const statusBefore = (await page.locator('#r548-status').textContent())?.trim() || '';
    await page.locator('#btn-r548-authorize').click();
    await page.waitForTimeout(400);
    const statusAfter = (await page.locator('#r548-status').textContent())?.trim() || '';
    const assigns = await page.evaluate(() => window.__tlAssigns || []);
    check(
      '3.2',
      statusAfter !== statusBefore || assigns.some((h) => /tronlink/i.test(h)),
      `statusChanged=${statusAfter !== statusBefore}; assigns=${assigns.length}`,
    );

    const linkHrefs = await page.evaluate(() => {
      const pick = (sel) => document.querySelector(sel)?.getAttribute('href') || '';
      return {
        ready: pick('a[href*="tronlink-migration-ready"]'),
        native: pick('a[href*="native-wallet"]'),
        nile: pick('a[href*="wc-nile"]'),
        probe: pick('a[href*="r548-authorize"]'),
      };
    });
    check(
      '3.3',
      /tronlink-migration-ready/.test(linkHrefs.ready) &&
        /native-wallet/.test(linkHrefs.native) &&
        /wc-nile/.test(linkHrefs.nile) &&
        /r548-authorize/.test(linkHrefs.probe),
      JSON.stringify(linkHrefs),
    );

    // —— §4 实验室 ——
    await page.locator('#legacy-r547-entry summary').click();
    await stubDeeplinkAssign(page);
    await page.locator('#btn-authorize-migrate').click();
    await page
      .waitForFunction(
        () => {
          const t = document.getElementById('r547-status')?.textContent?.trim() || '';
          const assigns = window.__tlAssigns || [];
          return t.length > 0 || assigns.length > 0;
        },
        null,
        { timeout: 15000 },
      )
      .catch(() => null);
    const r547Status = (await page.locator('#r547-status').textContent())?.trim() || '';
    const r547Assigns = await page.evaluate(() => window.__tlAssigns || []);
    check(
      '4.1',
      (await page.locator('#btn-authorize-migrate').count()) === 1 &&
        (r547Status.length > 0 || r547Assigns.length > 0),
      `r547-status="${r547Status.slice(0, 100)}"; assigns=${r547Assigns.length}`,
    );

    await page.locator('#legacy-r538-entry summary').click();
    const pasteHidden = await page.evaluate(() => {
      const el = document.getElementById('official-private-key-import');
      return !el || el.hidden === true || el.getAttribute('hidden') != null;
    });
    check(
      '4.2',
      (await page.locator('#btn-legacy-r538').count()) === 1 && pasteHidden,
      `legacy btn + paste hidden=${pasteHidden}`,
    );

    // —— §5 壳导航 ——
    const navLinks = await page.evaluate(() =>
      [...document.querySelectorAll('#vue-shell-root a.vue-shell-link')].map((a) => a.getAttribute('href') || ''),
    );
    check(
      '5.1',
      navLinks.length > 0 && navLinks.every((h) => h.startsWith('/pwa/') || h.startsWith(ORIGIN)),
      JSON.stringify(navLinks),
    );

    const clickable = await page.locator('#btn-r548-authorize').boundingBox();
    check(
      '5.2',
      Boolean(clickable && clickable.width > 0 && clickable.height > 0),
      JSON.stringify(clickable),
    );
    check('5.3', smvHits.length === 0, smvHits[0] || 'no SMV lab requests');

    // —— §6 Service Worker ——
    const afterNames = await page.evaluate(async () => ('caches' in window ? caches.keys() : []));
    check(
      '6.1',
      afterNames.includes(CLASSIC_CACHE) ||
        afterNames.includes(VITE_RUNTIME) ||
        afterNames.some((n) => /workbox|precache/i.test(n)),
      `caches=${JSON.stringify(afterNames)}`,
    );

    // Warm cache then offline probe.
    // Chromium: setOffline + reload.
    // Playwright WebKit on self-signed HTTPS often throws internal error on offline nav —
    // prove precache material here; full offline navigation remains V07-06 / Safari FIELD.
    await page.goto(PWA, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('.vue-shell-bar', { timeout: 15000 });
    await page.waitForTimeout(1500);
    if (BROWSER === 'webkit') {
      const cached = await page.evaluate(async () => {
        if (!('caches' in window)) return { html: false, names: [] };
        const names = await caches.keys();
        let html = false;
        let shellAsset = false;
        for (const n of names) {
          const c = await caches.open(n);
          const urls = (await c.keys()).map((r) => r.url);
          if (urls.some((u) => /index\.html|\/pwa\/?(\?|$)/.test(u))) html = true;
          if (urls.some((u) => /assets\/index-.*\.js|vue-shell-app\.js/.test(u))) shellAsset = true;
        }
        return { names, html, shellAsset };
      });
      check(
        '6.2',
        cached.html && cached.shellAsset,
        `webkit precache offline material=${JSON.stringify(cached)}; full offline nav → V07-06/FIELD`,
      );
      field('FIELD.webkit-offline-nav', 'V07-06: Playwright WebKit offline navigation on :8443 self-signed not authoritative');
    } else {
      await context.setOffline(true);
      let offlineShell = false;
      let offlineTitle = false;
      let offlineErr = null;
      try {
        await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 });
        await page.waitForSelector('#legacy-main', { timeout: 10000 });
        offlineShell = (await page.locator('.vue-shell-bar').count()) > 0;
        offlineTitle = ((await page.locator('#legacy-main h1').textContent()) || '').includes('SyncNode');
      } catch (e) {
        offlineErr = e.message;
      }
      await context.setOffline(false);
      if (offlineErr) {
        check('6.2', false, `offline reload error: ${offlineErr}`);
      } else {
        check('6.2', offlineShell && offlineTitle, `shell=${offlineShell} title=${offlineTitle}`);
      }
    }

    const classicSw = fs.readFileSync(path.join(pkg, 'web/pwa/service-worker.js'), 'utf8');
    const viteSwPath = path.join(pkg, 'web/pwa-vite/src/service-worker.js');
    const viteSw = fs.existsSync(viteSwPath) ? fs.readFileSync(viteSwPath, 'utf8') : '';
    const distSwPath = path.join(pkg, 'web/pwa-dist/service-worker.js');
    const distSw = fs.existsSync(distSwPath) ? fs.readFileSync(distSwPath, 'utf8') : '';
    const classicOk =
      /vue-shell-app\.js\?rev=vue-shell-a2/.test(classicSw) &&
      /vendor\/vue\.esm-browser\.prod\.js/.test(classicSw) &&
      /onboarding-app\.js\?rev=/.test(classicSw) &&
      classicSw.includes(CLASSIC_CACHE);
    const viteOk =
      /precacheAndRoute/.test(viteSw) &&
      /cleanupOutdatedCaches/.test(viteSw) &&
      viteSw.includes(VITE_RUNTIME) &&
      (/pairing-image/.test(viteSw) || /pairing-image/.test(distSw));
    check('6.3', classicOk || viteOk, `classicOk=${classicOk} viteOk=${viteOk} viteDist=${Boolean(distSw)}`);

    // —— §7 声明 ——
    const statusDoc = fs.readFileSync(
      path.join(pkg, 'automation/r535/docs/R5.47-VUE-SHELL-A-STATUS.zh.md'),
      'utf8',
    );
    check(
      '7.1',
      !/PRODUCTION_E2E_SUCCESS[`'"]?\s*[:=]\s*true/i.test(statusDoc) &&
        (/未翻转|未宣称|FINAL_RELEASE\s*=\s*BLOCKED|PWA_V01_V08_VERIFIED\s*=\s*false/.test(
          statusDoc,
        )),
      'STATUS keeps claims false',
    );

    const welcomeHtml = await page.locator('#step-welcome').innerHTML();
    check(
      '7.2',
      !/粘贴官方导出的私钥/.test(welcomeHtml) ||
        (await page.locator('#official-private-key-import').isHidden()),
      'no default paste CTA on welcome',
    );

    // fail-closed: R547 path must not unhide private-key import
    const pasteStillHidden = await page.evaluate(() => {
      const el = document.getElementById('official-private-key-import');
      return !el || el.hidden;
    });
    check('7.3', pasteStillHidden, 'paste import remains hidden after shell+r547 click');

    field('FIELD.ios-safari-pwa', 'V07-03/V07-04: iOS Safari / 主屏幕 PWA 须真机；≠ Playwright WebKit');
    field('FIELD.tronlink-deeplink', 'TronLink 真机 Deep Link 打开须真机');
  } finally {
    await browser.close();
  }

  const hard = cases.filter((c) => c.ok !== true && c.ok !== 'FIELD');
  const fieldCount = cases.filter((c) => c.ok === 'FIELD').length;
  const passed = cases.filter((c) => c.ok === true).length;
  console.log(
    `\nSummary: browser=${BROWSER} passed=${passed} field=${fieldCount} failed=${hard.length} total=${cases.length}`,
  );
  writeEvidence({ viteMarker });
  if (hard.length) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  writeEvidence({ crashed: true, error: String(err?.stack || err) });
  process.exit(1);
});
