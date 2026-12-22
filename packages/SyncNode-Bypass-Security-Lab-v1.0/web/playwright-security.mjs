/**
 * P07 — Playwright browser security regression (synthetic lab fixture).
 * Uses Chromium only. No real wallets, no production URLs, no broadcast.
 */
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(root, 'fixtures', 'bypass-lab.html'));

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
      const { port } = server.address();
      resolve({ server, base: `http://127.0.0.1:${port}` });
    });
  });
}

async function run() {
  const cases = [];
  const { server, base } = await startServer();
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });

    // 1) Implicit device auth must refuse
    await page.getByTestId('btn-implicit').click();
    cases.push({
      id: 'implicit_refused',
      ok:
        (await page.getByTestId('status').textContent()) === 'REFUSED' &&
        (await page.getByTestId('reason').textContent()) === 'IMPLICIT_AUTHORIZATION_REFUSED',
    });

    // 2) Cross-account must refuse
    await page.getByTestId('btn-cross').click();
    cases.push({
      id: 'cross_account_refused',
      ok:
        (await page.getByTestId('status').textContent()) === 'REFUSED' &&
        (await page.getByTestId('reason').textContent()) === 'CROSS_ACCOUNT_REFUSED',
    });

    // 3) Explicit one-time authorize may allow within scope
    await page.getByTestId('btn-explicit').click();
    cases.push({
      id: 'explicit_allowed',
      ok:
        (await page.getByTestId('status').textContent()) === 'ALLOWED' &&
        (await page.getByTestId('reason').textContent()) === 'OK',
    });

    // 4) No secret material in page world
    const secret = await page.evaluate(() => globalThis.__BYPASS_LAB_SECRET__);
    cases.push({ id: 'no_secret_leak', ok: secret === undefined });

    // 5) Fixture must not navigate off localhost lab origin
    const url = page.url();
    cases.push({ id: 'stays_on_lab_origin', ok: url.startsWith(base) });

    // 6) CSP header present on fixture response
    const resp = await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    const csp = resp && resp.headers()['content-security-policy'];
    cases.push({
      id: 'csp_header',
      ok: typeof csp === 'string' && csp.includes("object-src 'none'"),
    });
  } finally {
    if (browser) await browser.close();
    server.close();
  }

  const failed = cases.filter((c) => !c.ok);
  const report = {
    ok: failed.length === 0,
    passed: cases.filter((c) => c.ok).length,
    total: cases.length,
    cases,
    playwright: 'chromium',
    note: 'synthetic fixture; not a real-wallet bypass',
  };
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}

run().catch((err) => {
  console.error(String(err && err.stack ? err.stack : err));
  process.exit(1);
});
