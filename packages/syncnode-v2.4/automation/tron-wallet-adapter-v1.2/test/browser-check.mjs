import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {TronWeb, utils} from 'tronweb';
import {networks} from '../src/read-only.mjs';

function transferFixture(owner, recipient, amount) {
  const {txJsonToPb, txPbToTxID, txPbToRawDataHex} = utils.transaction;
  const raw_data = {contract: [{parameter: {value: {amount, owner_address: TronWeb.address.toHex(owner), to_address: TronWeb.address.toHex(recipient)},
    type_url: 'type.googleapis.com/protocol.TransferContract'}, type: 'TransferContract'}],
  ref_block_bytes: '0a0b', ref_block_hash: '0102030405060708', expiration: Date.now() + 60_000, timestamp: Date.now()};
  const pb = txJsonToPb({raw_data});
  return {visible: false, txID: txPbToTxID(pb).replace(/^0x/, ''), raw_data, raw_data_hex: txPbToRawDataHex(pb).toLowerCase()};
}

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
  const recipient = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
  const otherTx = transferFixture(address, 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7', 500_000);
  const latestBlock = {blockID: '0000000004a1b2c3' + 'ab'.repeat(24), block_header: {raw_data: {number: 77706947, timestamp: Date.now()}}};
  const signature = 'cd'.repeat(65);
  await page.addInitScript(({address, blockID, signature, otherTx}) => {
    window.__signMode = 'approve';
    window.__signCalls = 0;
    window.tronLink = {ready: true, tronWeb: {defaultAddress: {base58: address}, trx: {
      getBlockByNumber: async () => ({blockID}),
      sign: async tx => {
        window.__signCalls++;
        window.__lastSignRequest = JSON.parse(JSON.stringify(tx));
        if (window.__signMode === 'reject') throw Object.assign(new Error('Confirmation declined by user'), {code: 4001});
        if (window.__signMode === 'tamper') return {...otherTx, signature: [signature]};
        return {...tx, signature: [signature]};
      },
    }}, request: async () => ({code: 200})};
  }, {address, blockID, signature, otherTx});
  const broadcasts = [];
  await page.route('https://api.trongrid.io/**', async route => {
    const endpoint = new URL(route.request().url()).pathname;
    requests.push(endpoint);
    if (endpoint.endsWith('/getblockbynum')) return route.fulfill({json: {blockID}});
    if (endpoint.endsWith('/getaccount')) return route.fulfill({json: {address: '41' + '0'.repeat(40), balance: 1250000}});
    if (endpoint.endsWith('/wallet/getblock')) return route.fulfill({json: latestBlock});
    if (endpoint.endsWith('/broadcasttransaction')) {
      const body = route.request().postDataJSON();
      broadcasts.push(body);
      return route.fulfill({json: {result: true, txid: body.txID}});
    }
    if (endpoint.endsWith('/gettransactioninfobyid')) return route.fulfill({json: {id: route.request().postDataJSON().value, blockNumber: 123}});
    return route.abort();
  });
  await page.goto(origin);
  await page.getByRole('heading', {name: 'TRON 钱包'}).waitFor();
  assert.equal(await page.locator('.directory li b').first().textContent(), 'TronLink');
  await page.getByTestId('wallet-select-button').click();
  await page.getByRole('button', {name: /TronLink/}).click();
  const connect = page.getByRole('button', {name: /^Connect/i});
  if (await connect.isVisible()) await connect.click();
  await page.getByText('1.25 TRX', {exact: true}).waitFor();
  assert.ok(requests.some(item => item.endsWith('/getblockbynum')));
  assert.ok(requests.some(item => item.endsWith('/getaccount')));

  const send = page.getByRole('button', {name: '在钱包中签名并发送'});
  await page.getByLabel('收款地址').fill(recipient);
  await page.getByLabel('金额（TRX）').fill('2');
  await page.getByText('金额超过当前可用 TRX 余额。', {exact: true}).waitFor();
  assert.equal(await send.isDisabled(), true);
  await page.getByLabel('金额（TRX）').fill('0.5');
  assert.equal(await send.isDisabled(), true, 'Mainnet requires the real-funds acknowledgement');
  const acknowledge = page.getByLabel(/Mainnet 真实资金/);
  await acknowledge.check();

  const form = page.getByRole('form', {name: 'TRX 转账'});
  const failure = async expected => {
    try {
      await form.getByRole('alert').waitFor({timeout: 15_000});
    } catch (error) {
      throw Error('No transfer alert; form shows: ' + (await form.innerText()).replace(/\s+/g, ' '), {cause: error});
    }
    assert.equal(await form.getByRole('alert').innerText(), expected);
  };
  await page.evaluate(() => { window.__signMode = 'reject'; });
  await send.click();
  await failure('持有人拒绝了签名请求，交易未发送。');
  await page.evaluate(() => { window.__signMode = 'tamper'; });
  await send.click();
  await page.getByText('请在钱包中核对收款地址和金额后确认签名…').or(form.getByRole('alert').filter({hasNotText: '拒绝'})).first().waitFor();
  await failure('钱包返回的交易与待签交易不一致，交易未发送。');
  assert.deepEqual(broadcasts, [], 'rejected or tampered signatures must never reach the node');

  await page.evaluate(() => { window.__signMode = 'approve'; });
  await send.click();
  await page.getByText(/交易已上链（区块 123）/).waitFor({timeout: 15_000});
  assert.equal(await page.evaluate(() => window.__signCalls), 3);
  const signRequest = await page.evaluate(() => window.__lastSignRequest);
  assert.equal(utils.transaction.txCheck(signRequest), true, 'the wallet is asked to sign a self-consistent transaction');
  const transfer = signRequest.raw_data.contract[0];
  assert.equal(transfer.type, 'TransferContract');
  assert.deepEqual(transfer.parameter.value, {amount: 500_000, owner_address: TronWeb.address.toHex(address).toLowerCase(),
    to_address: TronWeb.address.toHex(recipient).toLowerCase()});
  assert.deepEqual(broadcasts, [{...signRequest, signature: [signature]}]);
  assert.equal(await page.locator(`a[href="https://tronscan.org/#/transaction/${signRequest.txID}"]`).count(), 1);
  assert.equal(await acknowledge.isChecked(), false, 'acknowledgement resets after a send');

  await page.getByTestId('wallet-action-button').getByRole('button').click();
  await page.getByRole('menuitem', {name: 'Disconnect'}).click();
  await page.getByText('请选择并连接 TRON 钱包。', {exact: true}).waitFor();
  assert.equal(await page.getByText(address, {exact: true}).count(), 0);
  assert.equal(await page.getByText('1.25 TRX', {exact: true}).count(), 0);
  await page.getByLabel('查询网络').selectOption('Nile');
  assert.equal(await page.getByText('1.25 TRX', {exact: true}).count(), 0);
  const beforeMismatch = requests.length;
  await page.getByTestId('wallet-select-button').click();
  await page.getByRole('button', {name: /TronLink/}).click();
  if (await connect.isVisible()) await connect.click();
  await page.getByText('钱包网络与所选网络不一致。', {exact: true}).waitFor();
  assert.equal(requests.length, beforeMismatch);
  assert.deepEqual(errors, []);
  const rejected = await browser.newPage();
  const rejectionRpc = [];
  await rejected.addInitScript(() => {
    window.tronLink = {ready: false, tronWeb: {defaultAddress: {base58: false}},
      request: async () => ({code: 4001})};
  });
  await rejected.route('https://*.trongrid.io/**', route => {
    rejectionRpc.push(route.request().url());
    return route.abort();
  });
  await rejected.goto(origin);
  await rejected.getByTestId('wallet-select-button').click();
  await rejected.getByRole('button', {name: /TronLink/}).click();
  await rejected.getByRole('button', {name: /^Connect/i}).click();
  await rejected.getByRole('alert').filter({hasText: '持有人拒绝了连接请求。'}).waitFor();
  assert.deepEqual(rejectionRpc, []);
  for (const route of ['/api/sign', '/api/permissions', '/api/broadcast']) {
    assert.equal((await fetch(origin + route, {method: 'POST'})).status, 405);
    assert.equal((await fetch(origin + route)).status, 404);
  }
  console.log('TronLink first, approved and rejected connection, wallet-signed TRX transfer (reject, tamper, approve), disconnect clearing, network isolation and server write denial passed');
} finally {
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    const stopped = once(server, 'exit');
    server.kill();
    await stopped;
  }
}
