import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { withFailureDiagnostics } from './helpers/failure-diagnostics.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { expect } = require('@playwright/test');
const address = 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf';

test('desktop RC2 switches to the wallet and restores the approved connection after reload', { timeout: 30_000 }, withFailureDiagnostics('tron-wallet-rc2-browser', async (t, diag) => {
  diag.phase('server-setup');
  const app = express();
  app.use(diag.httpMiddleware());
  let connected = false;
  let pairCount = 0;
  let closed = false;
  let limited = false;
  app.get('/api/walletconnect/config', (_req, res) => res.json({enabled: false}));
  app.post('/api/rc2/tron/pair', (_req, res) => {
    pairCount++;
    connected = true;
    res.json({ pairId: 'test-pair', uri: 'wc:fixture@2?relay-protocol=irn', qr: 'data:image/png;base64,iVBORw0KGgo=' });
  });
  app.get('/api/rc2/tron/config', (_req, res) => res.json({ enabled: true, networks: ['Nile', 'Mainnet'] }));
  app.get('/api/rc2/tron/pair', (_req, res) => res.json({
    status: connected ? 'connected' : 'disconnected',
    address,
    sessionApproval: { address, chain: 'tron:0x2b6653dc', methods: [], events: [], expiresAt: Date.now() + 60_000 },
    permissions: { requestMessageSignature: false, requestTransactionSignature: false },
  }));
  app.get('/api/rc2/tron/assets', (_req, res) => limited ? res.status(429).json({error:'限流'}) : res.json({ trxSun: '2000001', usdtBaseUnits: '3500000' }));
  app.get('/api/rc2/tron/history', (_req, res) => res.json({
    account: { available: true, items: [] }, trc20: { available: false, items: [] },
  }));
  app.get('/api/rc2/tron/authority', (_req, res) => res.json({
    permissions: [{ id: 0, name: 'owner', threshold: 1, keys: [{ address, weight: 1 }] }],
  }));
  app.delete('/api/rc2/tron/pair', (_req, res) => {
    closed = true;
    connected = false;
    res.json({ closed });
  });
  app.use('/workflow', express.static(fileURLToPath(new URL('../web/v25/', import.meta.url))));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  diag.watchServer(server, 'rc2-http');
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  diag.phase('browser-launch');
  const browser = await chromium.launch({ headless: true, channel: process.platform === 'win32' ? 'chrome' : undefined });
  t.after(() => browser.close());
  diag.watchBrowser(browser);
  const page = await browser.newPage();
  diag.watchPage(page, 'page');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  diag.phase('initial-goto');
  diag.navStart('initial-goto');
  await page.goto('http://127.0.0.1:' + server.address().port + '/workflow/tron-wallet.html');
  await expect(page.locator('#network')).toHaveValue('Mainnet');
  diag.phase('reown-unavailable');
  await page.locator('#reown-connect').click();
  await expect(page.locator('#reown-status')).toContainText('项目配置不可用');
  assert.equal(pairCount, 0);
  await page.locator('#imtoken-browser').click();
  await expect(page.locator('#imtoken-status')).toContainText('imToken 内置浏览器');
  diag.phase('imtoken-bundle-and-injected-page');
  const bundle = await page.request.get(new URL('./vendor/imtoken-adapter.bundle.mjs', page.url()).href);
  assert.equal(bundle.ok(), true);
  const injected = await browser.newPage();
  diag.watchPage(injected, 'injected');
  await injected.addInitScript(account => {
    window.imToken = {};
    window.tronWeb = {ready: true, defaultAddress: {base58: account}};
  }, address);
  await injected.goto(page.url());
  await injected.locator('#imtoken-browser').click();
  await expect(injected.locator('#imtoken-status')).toContainText(address);
  assert.equal(pairCount, 0);
  await injected.close();
  await expect(page.locator('[name=wallet]').first()).toBeChecked();
  diag.phase('connect-and-render-wallet');
  await page.locator('#connect').click();
  await expect(page.getByRole('heading', { name: '桌面嵌入式钱包' })).toBeVisible();
  await expect(page.locator('#account')).toContainText(address);
  await expect(page.locator('#usdt')).toHaveText('3.5');
  await expect(page.locator('#trx')).toHaveText('2.000001');
  await expect(page.locator('#authorities')).toContainText('阈值 1');
  await expect(page.locator('#session-approval')).toContainText('方法 无');
  await expect(page.locator('#connection-evidence')).toContainText('会话已连接');
  await expect(page.locator('#prepare')).toBeDisabled();
  await expect(page.locator('#workflow')).toBeDisabled();
  diag.phase('rate-limited-refresh');
  limited = true;
  await page.locator('#refresh').click();
  await expect(page.locator('#trx')).toContainText('限流');
  await expect(page.locator('#session-approval')).toContainText('事件 无');
  diag.phase('reload-restore');
  await page.reload();
  await expect(page.locator('#wallet')).toBeVisible();
  assert.equal(pairCount, 1);
  diag.phase('disconnect');
  await page.locator('#disconnect').click();
  await expect(page.locator('#guide')).toBeVisible();
  assert.equal(closed, true);
  assert.deepEqual(errors, []);
}));
