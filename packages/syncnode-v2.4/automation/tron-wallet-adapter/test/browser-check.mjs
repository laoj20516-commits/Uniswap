import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {networks} from '../src/read-only.mjs';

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
  const page = await browser.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', error => errors.push(error.message));
  const address = 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb';
  const blockID = '0'.repeat(56) + networks.Mainnet.chain.slice(2);
  await page.addInitScript(({address, blockID}) => {
    window.tronLink = {ready: true, tronWeb: {defaultAddress: {base58: address}, trx: {
      getBlockByNumber: async () => ({blockID}),
    }}, request: async () => ({code: 200})};
  }, {address, blockID});
  await page.route('https://api.trongrid.io/**', async route => {
    const endpoint = new URL(route.request().url()).pathname;
    requests.push(endpoint);
    if (endpoint.endsWith('/getblockbynum')) return route.fulfill({json: {blockID}});
    if (endpoint.endsWith('/getaccount')) return route.fulfill({json: {address: '41' + '0'.repeat(40), balance: 1250000}});
    return route.abort();
  });
  await page.goto(origin);
  await page.getByRole('heading', {name: 'TRON 钱包'}).waitFor();
  await page.getByTestId('wallet-select-button').click();
  await page.getByRole('button', {name: /TronLink/}).click();
  const connect = page.getByRole('button', {name: /^Connect/i});
  if (await connect.isVisible()) await connect.click();
  await page.getByText('1.25 TRX', {exact: true}).waitFor();
  assert.ok(requests.some(item => item.endsWith('/getblockbynum')));
  assert.ok(requests.some(item => item.endsWith('/getaccount')));
  await page.getByTestId('wallet-action-button').getByRole('button').click();
  await page.getByRole('menuitem', {name: 'Disconnect'}).click();
  await page.getByLabel('查询网络').selectOption('Nile');
  assert.equal(await page.getByText('1.25 TRX', {exact: true}).count(), 0);
  const beforeMismatch = requests.length;
  await page.getByTestId('wallet-select-button').click();
  await page.getByRole('button', {name: /TronLink/}).click();
  if (await connect.isVisible()) await connect.click();
  await page.getByText('钱包网络与所选网络不一致。', {exact: true}).waitFor();
  assert.equal(requests.length, beforeMismatch);
  assert.deepEqual(errors, []);
  const response = await fetch(origin + '/api/sign', {method: 'POST'});
  assert.equal(response.status, 405);
  console.log('Official wallet modal, virtual TronLink, Mainnet RPC fixture, disconnect, Nile isolation and write denial passed');
} finally {
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    const stopped = once(server, 'exit');
    server.kill();
    await stopped;
  }
}
