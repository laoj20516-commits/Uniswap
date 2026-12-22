/**
 * L08 browser closed-loop — Playwright against Vue console (Chromium + WebKit if available).
 * Records lab evidence only. Does NOT set L08_BROWSER_VERIFIED / WEBKIT_VERIFIED / PWA_INTEGRATED.
 */
import {chromium, webkit} from 'playwright';
import {createServer} from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const consoleDir = path.join(root, 'web', 'console');
const evidenceDir = path.join(root, 'evidence', 'l08-webcrypto');
fs.mkdirSync(evidenceDir, {recursive: true});

const vueSrc = path.join(root, 'node_modules', 'vue', 'dist', 'vue.esm-browser.js');
const vendorDir = path.join(consoleDir, 'vendor');
fs.mkdirSync(vendorDir, {recursive: true});
if (fs.existsSync(vueSrc)) {
  fs.copyFileSync(vueSrc, path.join(vendorDir, 'vue.esm-browser.js'));
}

// Prefer pinned Bypass Lab browser cache (chromium-1259) over incomplete user installs
const browserRoots = [
  'C:\\SyncNode-Bypass-Lab-backup\\pw-browsers',
  process.env.PLAYWRIGHT_BROWSERS_PATH,
  path.join(process.env.USERPROFILE || '', 'AppData', 'Local', 'ms-playwright'),
].filter(Boolean);
for (const p of browserRoots) {
  if (fs.existsSync(p)) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = p;
    break;
  }
}

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function startServer() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const url = (req.url || '/').split('?')[0];
      const rel = url === '/' ? '/index.html' : url;
      const file = path.normalize(path.join(consoleDir, rel.replace(/^\//, '')));
      if (!file.startsWith(consoleDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, {
        'content-type': mime[path.extname(file)] || 'application/octet-stream',
        'cache-control': 'no-store',
        'service-worker-allowed': '/',
      });
      res.end(fs.readFileSync(file));
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({server, base: `http://127.0.0.1:${server.address().port}`});
    });
  });
}

async function runBrowser(browserType, name) {
  const cases = [];
  const {server, base} = await startServer();
  let browser;
  try {
    browser = await browserType.launch({headless: true});
    const page = await browser.newPage();
    await page.goto(`${base}/`, {waitUntil: 'networkidle', timeout: 60000});

    cases.push({
      id: `${name}_L08_panel`,
      ok: (await page.getByTestId('l08-panel').count()) === 1,
    });

    await page.waitForFunction(
      () => {
        const el = document.querySelector('[data-testid="l08-evidence-status"]');
        return el && el.textContent && el.textContent !== 'NONE';
      },
      {timeout: 20000},
    );

    const evidenceStatus = (await page.getByTestId('l08-evidence-status').textContent()) || '';
    const findings = (await page.getByTestId('l08-findings').textContent()) || '';
    const formal = (await page.getByTestId('l08-formal').textContent()) || '';
    const auth = (await page.getByTestId('l08-auth').textContent()) || '';
    const webcrypto = (await page.getByTestId('l08-webcrypto').textContent()) || '';

    cases.push({
      id: `${name}_L08_conflict_rejected`,
      ok:
        evidenceStatus.includes('REJECTED') &&
        findings.includes('CROSS_MODULE_STATUS_CONFLICT') &&
        findings.includes('SUMMARY_CLAIMS_FORMAL_VERIFIED'),
      evidenceStatus,
      findings: findings.slice(0, 400),
    });
    cases.push({
      id: `${name}_L08_no_auth`,
      ok: formal.includes('false') && auth.includes('NOT_GRANTED'),
    });
    cases.push({
      id: `${name}_WebCrypto_AVAILABLE`,
      ok: webcrypto.includes('AVAILABLE'),
      webcrypto,
    });

    // PWA SW — may need secure context; localhost qualifies
    await page.waitForTimeout(800);
    const pwaIntegrated = (await page.getByTestId('pwa-integrated').textContent()) || '';
    const pwaRegistered = (await page.getByTestId('pwa-registered').textContent()) || '';
    cases.push({
      id: `${name}_PWA_INTEGRATED_false`,
      ok: pwaIntegrated.trim() === 'false',
      pwaRegistered,
      note: 'Lab SW may register; formal PWA_INTEGRATED must stay false',
    });

    // Formal refuse
    await page.getByTestId('btn-try-formal').click();
    const verified = (await page.getByTestId('verified').textContent()) || '';
    cases.push({
      id: `${name}_formal_refuse`,
      ok: verified.trim() === 'false',
    });
  } catch (e) {
    cases.push({id: `${name}_EXCEPTION`, ok: false, error: String(e?.message || e)});
  } finally {
    await browser?.close().catch(() => {});
    await new Promise((r) => server.close(r));
  }
  return cases;
}

const engines = [
  {name: 'chromium', type: chromium, required: true},
  {name: 'webkit', type: webkit, required: false},
];

const all = [];
for (const eng of engines) {
  try {
    const cases = await runBrowser(eng.type, eng.name);
    all.push({engine: eng.name, launched: true, cases});
  } catch (e) {
    all.push({
      engine: eng.name,
      launched: false,
      error: String(e?.message || e),
      cases: [{id: `${eng.name}_LAUNCH_FAILED`, ok: !eng.required, error: String(e?.message || e)}],
    });
  }
}

const flat = all.flatMap((a) => a.cases);
const failed = flat.filter((c) => !c.ok);
const chromiumOk = all.find((a) => a.engine === 'chromium')?.cases.every((c) => c.ok) === true;
const webkitBlock = all.find((a) => a.engine === 'webkit');
const webkitLaunchFailed = webkitBlock?.cases?.some((c) => c.id.includes('LAUNCH_FAILED') || c.id.includes('EXCEPTION'));
const webkitOk = webkitBlock?.launched === true && !webkitLaunchFailed && webkitBlock.cases.every((c) => c.ok);
const webkitStatus = webkitOk
  ? 'REPORTED_PASS'
  : webkitLaunchFailed || webkitBlock?.launched === false
    ? 'NOT_AVAILABLE'
    : 'FAILED';

const report = {
  id: 'L08-PLAYWRIGHT',
  generatedAt: new Date().toISOString(),
  engines: all,
  passed: flat.filter((c) => c.ok).length,
  total: flat.length,
  failed: failed.map((c) => c.id),
  CHROMIUM_L08_LAB: chromiumOk ? 'REPORTED_PASS' : 'FAILED',
  WEBKIT_L08_LAB: webkitStatus,
  L08_BROWSER_VERIFIED: false,
  WEBKIT_VERIFIED: false,
  PWA_INTEGRATED: false,
  DEVICE_TRUST_VERIFIED: false,
  formalPassAdded: false,
  note:
    'Chromium+WebKit lab closed-loop recorded when binaries available. Desktop WebKit REPORTED_PASS ≠ iPhone Safari FIELD. Formal L08_BROWSER_VERIFIED / WEBKIT_VERIFIED stay false.',
};

fs.writeFileSync(path.join(evidenceDir, 'L08-PLAYWRIGHT-CHECK.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
// Fail only when Chromium lab loop fails — WebKit absence is NOT_AVAILABLE, not Chromium FAIL
if (!chromiumOk) process.exitCode = 1;
