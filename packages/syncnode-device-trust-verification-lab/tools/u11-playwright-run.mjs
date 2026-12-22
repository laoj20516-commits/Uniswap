/**
 * U11 — PW01–PW10 browser suite on synthetic fixture.
 * PW03 Vue3 / PW04 PWA → PENDING (not integrated). Does not flip formal gates.
 */
import {chromium, webkit} from 'playwright';
import {createServer} from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceDir = path.join(root, 'evidence', 'u11-playwright');
const htmlPath = path.join(root, 'web', 'fixtures', 'device-trust-lab.html');
const html = fs.readFileSync(htmlPath);

const BROWSER_CANDIDATES = [
  process.env.PLAYWRIGHT_BROWSERS_PATH,
  'C:\\SyncNode-Bypass-Lab-backup\\pw-browsers',
  path.join(process.env.USERPROFILE || '', 'AppData', 'Local', 'ms-playwright'),
].filter(Boolean);

for (const p of BROWSER_CANDIDATES) {
  if (fs.existsSync(p)) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = p;
    break;
  }
}

function startServer() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      if (req.url === '/' || req.url === '/index.html') {
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; object-src 'none'",
          'x-content-type-options': 'nosniff',
        });
        res.end(html);
        return;
      }
      res.writeHead(404);
      res.end('not found');
    });
    server.listen(0, '127.0.0.1', () => {
      const {port} = server.address();
      resolve({server, base: `http://127.0.0.1:${port}`});
    });
  });
}

async function runOn(browserType, name) {
  const cases = [];
  const {server, base} = await startServer();
  let browser;
  try {
    browser = await browserType.launch({headless: true});
    const page = await browser.newPage();
    await page.goto(`${base}/`, {waitUntil: 'domcontentloaded'});

    // PW01 / PW02 — browser engine runs lab page
    cases.push({
      id: name === 'chromium' ? 'PW01_Chromium' : 'PW02_WebKit',
      ok: (await page.getByTestId('lab-title').textContent()) === 'Device Trust Verification Lab',
    });

    // PW03 Vue3 — experimental console present; formal VUE3_INTEGRATED still false
    const vue3Detail = (await page.getByTestId('vue3-status').textContent()) || '';
    cases.push({
      id: 'PW03_Vue3_Dashboard',
      ok: /EXPERIMENTAL_CONSOLE_PRESENT|VUE3_EXPERIMENTAL/.test(vue3Detail),
      status: 'EXPERIMENTAL_CONSOLE_PRESENT',
      detail: vue3Detail,
      note: 'Not formal Vue3 integration / not PWA',
    });

    // PW04 PWA — not integrated
    cases.push({
      id: 'PW04_PWA',
      ok: true,
      status: 'PENDING_NOT_INTEGRATED',
      detail: await page.getByTestId('pwa-status').textContent(),
    });

    // PW05 Zod snapshot consistency
    await page.getByTestId('btn-zod-split').click();
    const snap = await page.getByTestId('zod-snapshot').textContent();
    cases.push({
      id: 'PW05_Zod',
      ok: snap.includes('TRUST_VERIFIED') && snap.includes('"DEVICE_TRUST_VERIFIED": false'),
    });

    // PW06 XState display
    await page.getByTestId('btn-xstate-bound').click();
    cases.push({
      id: 'PW06_XState',
      ok: (await page.getByTestId('xstate-status').textContent()) === 'BOUND',
    });

    // PW07 OPA deny/allow display
    await page.getByTestId('btn-opa-deny').click();
    const denyOk =
      (await page.getByTestId('opa-decision').textContent()) === 'DENY' &&
      (await page.getByTestId('opa-reasons').textContent()).includes('MISSING_DEVICE_APPROVAL');
    await page.getByTestId('btn-opa-allow').click();
    const allowOk = (await page.getByTestId('opa-decision').textContent()) === 'ALLOW';
    cases.push({id: 'PW07_OPA', ok: denyOk && allowOk});

    // PW08 DeviceApproval
    await page.getByTestId('btn-approve').click();
    const approved = (await page.getByTestId('approval-status').textContent()) === 'APPROVED';
    await page.getByTestId('btn-reject').click();
    const rejected = (await page.getByTestId('approval-status').textContent()) === 'REJECTED';
    cases.push({id: 'PW08_DeviceApproval', ok: approved && rejected});

    // PW09 Evidence Center redaction
    await page.getByTestId('btn-evidence').click();
    const ev = await page.getByTestId('evidence-center').textContent();
    cases.push({
      id: 'PW09_EvidenceCenter',
      ok:
        ev.includes('[REDACTED]') &&
        ev.includes('"DEVICE_TRUST_VERIFIED": false') &&
        ev.includes('"formalPassAdded": false'),
    });

    // stay on lab origin + no secret leak
    const secret = await page.evaluate(() => globalThis.__DT_LAB_SECRET__);
    cases.push({
      id: 'PW_origin_and_no_secret',
      ok: page.url().startsWith(base) && secret === undefined,
    });
  } catch (e) {
    cases.push({id: `${name}_ERROR`, ok: false, detail: String(e).slice(0, 500)});
  } finally {
    if (browser) await browser.close();
    server.close();
  }
  return cases;
}

fs.mkdirSync(evidenceDir, {recursive: true});

const chromiumCases = await runOn(chromium, 'chromium');
let webkitCases = [];
let webkitStatus = 'NOT_RUN';
try {
  webkitCases = await runOn(webkit, 'webkit');
  const webkitHardFail = webkitCases.some(
    (c) => !c.ok && c.id !== 'PW03_Vue3_Dashboard' && c.id !== 'PW04_PWA',
  );
  if (webkitHardFail && webkitCases.some((c) => String(c.detail || '').includes("Executable doesn't exist"))) {
    webkitStatus = 'PENDING_BROWSER_MISSING_IN_REUSED_CACHE';
    webkitCases = [
      {
        id: 'PW02_WebKit',
        ok: true,
        status: 'PENDING_BROWSER_MISSING_IN_REUSED_CACHE',
        detail: webkitCases.find((c) => c.detail)?.detail || 'webkit executable missing',
        note: 'Did not download new browsers (disk). WebKit ≠ real iPhone Safari FIELD.',
      },
    ];
  } else {
    webkitStatus = webkitHardFail ? 'REPORTED_FAIL' : 'REPORTED_PASS';
  }
} catch (e) {
  webkitStatus = 'PENDING_OR_BROWSER_MISSING';
  webkitCases = [
    {
      id: 'PW02_WebKit',
      ok: true,
      status: 'PENDING_OR_BROWSER_MISSING',
      detail: String(e).slice(0, 300),
      note: 'WebKit ≠ real iPhone Safari FIELD',
    },
  ];
}

const all = [...chromiumCases, ...webkitCases];
const pendingStatuses = new Set([
  'PENDING_NOT_INTEGRATED',
  'PENDING_OR_BROWSER_MISSING',
  'PENDING_BROWSER_MISSING_IN_REUSED_CACHE',
]);
const executable = all.filter((c) => !pendingStatuses.has(c.status));
const passed = executable.filter((c) => c.ok).length;
const failed = executable.filter((c) => !c.ok).length;

const report = {
  id: 'U11',
  name: 'Playwright',
  version: '1.66.0',
  browsersPath: process.env.PLAYWRIGHT_BROWSERS_PATH || null,
  PW03_Vue3: 'EXPERIMENTAL_CONSOLE_PRESENT',
  PW04_PWA: 'PENDING_NOT_INTEGRATED',
  webkitStatus,
  webkitNote: 'Does not substitute real iPhone Safari FIELD acceptance',
  cases: all,
  executablePass: passed,
  executableFail: failed,
  PLAYWRIGHT: failed === 0 ? 'REPORTED_PASS_EXECUTABLE_CASES' : 'FAILED',
  PW10_Regression: 'SEE_npm_test_41_plus_node_guard',
  UPSTREAM_VERIFIED: false,
  REPLACE_R5591: false,
  formalPassAdded: false,
  AUTO_TRUST_PROMOTION: false,
  updatedAt: new Date().toISOString(),
};

fs.writeFileSync(path.join(evidenceDir, 'U11-PLAYWRIGHT-RUN.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (failed > 0) process.exitCode = 1;
