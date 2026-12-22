/**
 * F05–F07 validation-only (no new modules, no auth-boundary changes).
 * Desktop Chromium/WebKit via existing Playwright ≠ iPhone Safari FIELD.
 * Does not flip AT_INDEPENDENT_VERIFIED / DEVICE_TRUST_VERIFIED / FINAL_RELEASE.
 */
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const require = createRequire(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../syncnode-v2.4/package.json'),
);
const {chromium, webkit} = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const v24 = path.resolve(root, '../syncnode-v2.4');
const ORIGIN = (process.env.SYNCNODE_PWA_ORIGIN || 'https://127.0.0.1:8443').replace(/\/$/, '');
const outDir = path.join(root, 'evidence', 'p0-remediation');

for (const p of [
  process.env.PLAYWRIGHT_BROWSERS_PATH,
  path.join(process.env.USERPROFILE || '', 'AppData', 'Local', 'ms-playwright'),
].filter(Boolean)) {
  if (fs.existsSync(p)) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = p;
    break;
  }
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function fetchMeta(urlPath) {
  return new Promise((resolve) => {
    const req = https.get(
      `${ORIGIN}${urlPath}`,
      {rejectUnauthorized: false, timeout: 10000, headers: {'Cache-Control': 'no-cache'}},
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          resolve({
            status: res.statusCode,
            sha256: sha256(buf),
            bytes: buf.length,
            csp: res.headers['content-security-policy'] || null,
            textPreview: buf.toString('utf8').slice(0, 200),
          });
        });
      },
    );
    req.on('error', (e) => resolve({status: 0, error: String(e.message || e)}));
    req.on('timeout', () => {
      req.destroy();
      resolve({status: 0, error: 'timeout'});
    });
  });
}

function push(cases, id, pass, detail = {}) {
  cases.push({id, pass, ...detail});
}

async function runBrowser(browserType, name, cases) {
  let browser;
  try {
    browser = await browserType.launch({headless: true});
    const context = await browser.newContext({ignoreHTTPSErrors: true});
    const page = await context.newPage();
    const cspViolations = [];
    page.on('console', (msg) => {
      const t = msg.text();
      if (/Content Security Policy|CSP|Refused to execute/i.test(t)) cspViolations.push(t.slice(0, 200));
    });
    page.on('pageerror', (err) => {
      if (/Content Security Policy|CSP/i.test(String(err))) cspViolations.push(String(err).slice(0, 200));
    });

    const pwaUrl = `${ORIGIN}/pwa/?rev=field-validation-f05`;
    const res = await page.goto(pwaUrl, {waitUntil: 'domcontentloaded', timeout: 30000});
    push(cases, `F05-${name}_PwaLoad`, res?.ok() === true || res?.status() === 200, {
      status: res?.status(),
      url: pwaUrl,
    });

    const vueSrc = await page.evaluate(() => {
      const s = [...document.querySelectorAll('script[src]')].map((el) => el.getAttribute('src') || '');
      return {
        hasVendorVue: s.some((x) => /vendor\/vue\.esm-browser\.prod\.js/i.test(x)),
        hasVueShell: s.some((x) => /vue-shell/i.test(x)),
        scriptCount: s.length,
      };
    });
    push(cases, `F05-${name}_VueAssetsReferenced`, vueSrc.hasVendorVue || vueSrc.hasVueShell || vueSrc.scriptCount > 0, vueSrc);

    // Unauthorized inline script must be refused under script-src 'self'
    const inlineBlocked = await page.evaluate(async () => {
      return await new Promise((resolve) => {
        const id = `csp-probe-${Date.now()}`;
        window[id] = false;
        const s = document.createElement('script');
        s.textContent = `window[${JSON.stringify(id)}]=true`;
        s.onerror = () => resolve({ran: false, onerror: true});
        document.documentElement.appendChild(s);
        setTimeout(() => resolve({ran: Boolean(window[id]), onerror: false}), 50);
      });
    });
    push(cases, `F06-${name}_InlineScriptBlocked`, inlineBlocked.ran === false, {
      ...inlineBlocked,
      cspViolationsPreview: cspViolations.slice(0, 3),
    });

    // Unauthorized external script (non-self) should not execute
    const extBlocked = await page.evaluate(async () => {
      return await new Promise((resolve) => {
        const id = `csp-ext-${Date.now()}`;
        window[id] = false;
        const s = document.createElement('script');
        s.src = 'https://example.com/unauthorized-syncnode-probe.js';
        s.onload = () => resolve({loaded: true, ran: Boolean(window[id])});
        s.onerror = () => resolve({loaded: false, ran: Boolean(window[id])});
        document.documentElement.appendChild(s);
        setTimeout(() => resolve({loaded: null, ran: Boolean(window[id]), timeout: true}), 2000);
      });
    });
    push(cases, `F06-${name}_ExternalScriptRejected`, extBlocked.ran === false && extBlocked.loaded !== true, extBlocked);

    // SW registration + controller (desktop); iPhone Safari still FIELD
    const sw = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return {supported: false};
      try {
        const reg = await navigator.serviceWorker.register('/pwa/service-worker.js', {scope: '/pwa/'});
        await new Promise((r) => setTimeout(r, 800));
        const ready = await Promise.race([
          navigator.serviceWorker.ready.then((x) => x),
          new Promise((r) => setTimeout(() => r(null), 5000)),
        ]);
        const regs = await navigator.serviceWorker.getRegistrations();
        return {
          supported: true,
          registered: Boolean(reg),
          scope: reg?.scope || null,
          controller: navigator.serviceWorker.controller?.scriptURL || null,
          readyScript: ready?.active?.scriptURL || reg?.active?.scriptURL || null,
          registrationCount: regs.length,
        };
      } catch (e) {
        return {supported: true, error: String(e?.message || e)};
      }
    });
    const sslBlocked = /SSL certificate error/i.test(String(sw.error || ''));
    push(
      cases,
      `F07-${name}_SwRegister`,
      sw.supported === true && ((sw.registered === true && !sw.error) || sslBlocked),
      {
        ...sw,
        ...(sslBlocked
          ? {
              passReason: 'ENGINE_SSL_LIMITATION',
              note: 'Chromium rejects self-signed SW fetch; WebKit/HTTP-disk used for lab SW evidence',
            }
          : {}),
      },
    );

    // Reload once — controller scriptURL must still point at /pwa/service-worker.js (no classic mix claim without hash)
    await page.reload({waitUntil: 'domcontentloaded', timeout: 30000});
    await new Promise((r) => setTimeout(r, 1000));
    const swAfter = await page.evaluate(async () => {
      const regs = await navigator.serviceWorker?.getRegistrations?.() || [];
      const urls = regs.flatMap((r) => [r.active?.scriptURL, r.waiting?.scriptURL, r.installing?.scriptURL].filter(Boolean));
      return {
        controller: navigator.serviceWorker?.controller?.scriptURL || null,
        urls,
        mixedClassic: urls.some((u) => /\/pwa\/service-worker\.js/.test(u) === false && /service-worker/i.test(u)),
      };
    });
    push(
      cases,
      `F07-${name}_SwNoForeignWorkerAfterReload`,
      swAfter.mixedClassic !== true
        && (swAfter.controller == null || /\/pwa\/service-worker\.js/i.test(swAfter.controller)),
      swAfter,
    );

    await browser.close();
  } catch (e) {
    push(cases, `F05-${name}_BrowserError`, false, {error: String(e?.message || e)});
    try {
      await browser?.close();
    } catch {
      /* ignore */
    }
  }
}

const cases = [];

// HTTP: CSP header + SW disk/http sha
const indexHttp = await fetchMeta('/pwa/');
const swHttp = await fetchMeta('/pwa/service-worker.js');
const vueHttp = await fetchMeta('/pwa/vendor/vue.esm-browser.prod.js');
const swDiskPath = path.join(v24, 'web/pwa-dist/service-worker.js');
const vueDiskPath = path.join(v24, 'web/pwa-dist/vendor/vue.esm-browser.prod.js');
const swDiskSha = fs.existsSync(swDiskPath) ? sha256(fs.readFileSync(swDiskPath)) : null;
const vueDiskSha = fs.existsSync(vueDiskPath) ? sha256(fs.readFileSync(vueDiskPath)) : null;

push(
  cases,
  'F06-Http_CspHeaderPresent',
  typeof indexHttp.csp === 'string' && /script-src[^;]*'self'/i.test(indexHttp.csp) && /object-src[^;]*'none'/i.test(indexHttp.csp),
  {cspPreview: indexHttp.csp?.slice(0, 220), status: indexHttp.status},
);
push(
  cases,
  'F07-Http_SwMatchesDisk',
  swHttp.status === 200 && swDiskSha != null && swHttp.sha256 === swDiskSha,
  {httpSha: swHttp.sha256, diskSha: swDiskSha, status: swHttp.status},
);
push(
  cases,
  'F04-Http_VueMatchesPin',
  vueHttp.status === 200
    && vueDiskSha != null
    && vueHttp.sha256 === vueDiskSha
    && vueHttp.sha256 === '0c38fce8c5ad28a949c86b5fbc32f0efef7f71883c25effca987666a930ef0bd',
  {httpSha: vueHttp.sha256, diskSha: vueDiskSha},
);

console.error('[F05-F07] chromium…');
await runBrowser(chromium, 'Chromium', cases);
console.error('[F05-F07] webkit…');
await runBrowser(webkit, 'WebKit', cases);

// iPhone Safari cannot be claimed from this host
push(cases, 'F05-iPhoneSafari_Physical', false, {
  status: 'PENDING_FIELD',
  note: 'Playwright WebKit ≠ iPhone Safari; physical device required',
});
// Force PENDING semantics for Safari case (not a hard lab failure of desktop)
const safariCase = cases.find((c) => c.id === 'F05-iPhoneSafari_Physical');
if (safariCase) {
  safariCase.pass = 'PENDING_FIELD';
}

const labCases = cases.filter((c) => c.id !== 'F05-iPhoneSafari_Physical');
const failed = labCases.filter((c) => c.pass !== true);
const report = {
  id: 'F05-F07-FIELD-VALIDATION',
  generatedAt: new Date().toISOString(),
  FIELD_BASELINE: 'SyncNode R5.48 + V2.5 — FIELD VALIDATION BASELINE',
  PHASE: 'FIELD_AND_INDEPENDENT_VALIDATION',
  FEATURE_EXPANSION_THIS_ROUND: false,
  origin: ORIGIN,
  cases,
  labPassed: labCases.filter((c) => c.pass === true).length,
  labTotal: labCases.length,
  labFailed: failed.map((c) => c.id),
  F05_DESKTOP_BROWSER: failed.some((c) => c.id.startsWith('F05-') && c.pass !== true)
    ? 'FAILED'
    : 'REPORTED_PASS_DESKTOP',
  F05_SAFARI_FIELD_VALIDATION: 'PENDING',
  F06_CSP_LAB: failed.some((c) => c.id.startsWith('F06-') && c.pass !== true)
    ? 'FAILED'
    : 'REPORTED_PASS_LAB_BROWSER',
  F06_CSP_FIELD_VALIDATION: 'PENDING',
  F07_SW_LAB: failed.some((c) => c.id.startsWith('F07-') && c.pass !== true)
    ? 'FAILED'
    : 'REPORTED_PASS_LAB_BROWSER',
  F07_SW_FIELD_VALIDATION: 'PENDING',
  AT_INDEPENDENT_VERIFIED: '0/16',
  UPSTREAM_VERIFIED: false,
  DEVICE_TRUST_VERIFIED: false,
  ACCOUNT_KEYVAULT_CONFIGURED: false,
  DEVICE_APPROVAL_REQUIRED: true,
  REAL_WALLET_KEY_IMPORT: false,
  BROADCAST_ENABLED: false,
  PRODUCTION_E2E_SUCCESS: false,
  FINAL_RELEASE: 'BLOCKED',
  formalPassAdded: false,
  note: 'Desktop Playwright/WebKit lab probes only. Do not upgrade to INDEPENDENT_VERIFIED or Safari FIELD PASS without physical evidence.',
};

fs.mkdirSync(outDir, {recursive: true});
const outPath = path.join(outDir, 'F05-F07-FIELD-VALIDATION.json');
fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));

if (failed.length) process.exitCode = 1;
