import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const {chromium} = createRequire(import.meta.url)('playwright');
const server = spawn(process.execPath, [fileURLToPath(new URL('../serve.mjs', import.meta.url))], {
  env: {...process.env, SYNCNODE_TRON_PORT: '0', SYNCNODE_TRON_BIND: '', SYNCNODE_TRON_WC_PROJECT_ID: ''},
  stdio: ['ignore', 'pipe', 'inherit'],
});
let browser;
try {
  const [line] = await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw Error('Server stopped'); })]);
  const origin = 'http://' + line.toString().trim().split(' ').at(-1);
  browser = await chromium.launch({headless: true, channel: process.platform === 'win32' ? 'chrome' : undefined});
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  const errors = [];
  const outbound = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.method() !== 'GET') outbound.push(request.postData() ?? ''); });
  await page.addInitScript(() => {
    window.__bleRequests = [];
    Object.defineProperty(navigator, 'bluetooth', {configurable: true, value: {
      getAvailability: () => Promise.resolve(true),
      requestDevice: options => {
        window.__bleRequests.push(options);
        return Promise.reject(new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError'));
      },
    }});
  });
  await page.route(/trongrid\.io/, route => route.fulfill({status: 200, contentType: 'application/json', body: '{}'}));
  await page.goto(origin + '/tron/');
  await page.getByRole('button', {name: '打开引擎'}).click();
  await page.getByRole('tab', {name: '账户'}).waitFor();

  await page.getByLabel('助记词', {exact: true}).fill(MNEMONIC);
  await page.getByText('助记词校验通过。').waitFor();
  await page.getByRole('button', {name: '派生账户'}).click();
  await page.getByText('TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH').waitFor();
  await page.getByText('0x9858EfFD232B4033E47d90003D41EC34EcaEda94').waitFor();
  assert.equal(await page.getByText(/[\da-f]{64}/).count(), 0, 'private keys must stay masked by default');

  // Stub the V2.5 endpoints the page reaches through the serve.mjs proxy.
  const gateCalls = [];
  const lanes = {owner: 'TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH', boundDeviceCount: 1, DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
    vaultConfigured: false, depositReady: false, turn: 'ACCOUNT_KEYVAULT_REQUIRED'};
  await page.route(/\/tron\/api\//, route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/tron', '');
    gateCalls.push({path, query: url.search, method: request.method(), authorization: request.headers().authorization});
    const body = {'/api/r52/status': {enabled: true, version: 'R5.2', broadcastEnabled: false}, '/api/lanes': lanes}[path];
    return route.fulfill({status: body ? 200 : 404, contentType: 'application/json', body: JSON.stringify(body ?? {})});
  });
  await page.getByRole('tab', {name: '本地转账'}).click();
  const gatePanel = page.getByRole('region', {name: '三通道门禁'});
  await gatePanel.getByText('密钥库初始化通道未就绪', {exact: false}).waitFor();
  assert.equal(await gatePanel.getByText('未放行', {exact: true}).count(), 1);
  assert.equal(await page.getByRole('button', {name: '签名并发送'}).isDisabled(), true);
  assert.equal(await gatePanel.getByRole('button', {name: /登录/}).count(), 0, 'no login step');
  assert.deepEqual(gateCalls.map(call => [call.method, call.path, call.query, call.authorization]),
    [['GET', '/api/r52/status', '', undefined], ['GET', '/api/lanes', '?owner=TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH', undefined]]);
  // The V2.5 server reports depositReady=false once the account KeyVault is configured.
  Object.assign(lanes, {vaultConfigured: true, depositReady: false, turn: 'KEYVAULT_READY'});
  await gatePanel.getByRole('button', {name: '刷新通道'}).click();
  await gatePanel.getByText('设备绑定与密钥库初始化已就绪，门禁放行。').waitFor();
  await gatePanel.getByText('已放行', {exact: true}).waitFor();
  await gatePanel.getByText('未就绪（仅显示，不参与放行）').waitFor();

  await page.getByRole('tab', {name: 'TRON 签名'}).click();
  await page.getByLabel('签名类型').selectOption('messageV2');
  await page.locator('textarea:visible').first().fill('syncnode');
  await page.getByRole('button', {name: '签名', exact: true}).click();
  const signature = (await page.locator('pre.engine-output').first().textContent()).trim();
  assert.match(signature, /^0x[\da-f]{130}$/i);
  await page.getByLabel('验证类型').selectOption('messageV2');
  await page.locator('textarea:visible').nth(1).fill('syncnode');
  await page.getByLabel('签名', {exact: true}).fill(signature);
  await page.getByRole('button', {name: '验证'}).click();
  await page.getByText('签名地址：TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH').waitFor();

  await page.getByRole('tab', {name: 'EVM 签名'}).click();
  await page.locator('textarea:visible').first().fill('syncnode');
  await page.getByRole('button', {name: '签名', exact: true}).click();
  assert.match((await page.locator('pre.engine-output').first().textContent()).trim(), /^0x[\da-f]{130}$/i);

  await page.getByRole('tab', {name: 'Ledger'}).click();
  await page.getByLabel('连接方式').selectOption('ble');
  await page.getByText('首次操作会弹出蓝牙设备选择框', {exact: false}).waitFor();
  await page.getByRole('button', {name: '读取地址'}).click();
  await page.getByText('未选择 Ledger 设备。').waitFor();
  const bleRequests = await page.evaluate(() => window.__bleRequests);
  assert.equal(bleRequests.length, 1, 'Bluetooth chooser must open once per read');
  assert.ok(JSON.stringify(bleRequests[0]).includes('13d63400-2c97'), 'chooser must filter for Ledger BLE services');
  await page.getByRole('tab', {name: '用户统计'}).click();
  await page.getByRole('button', {name: '记录资产快照'}).waitFor();

  const mnemonicWords = MNEMONIC.split(' ');
  assert.deepEqual(errors, []);
  assert.ok(outbound.every(body => !mnemonicWords.every(word => body.includes(word))), 'mnemonic must never leave the page');
  console.log('engine browser check (including the two-lane gate): pass');
} finally {
  await browser?.close();
  server.kill();
}
