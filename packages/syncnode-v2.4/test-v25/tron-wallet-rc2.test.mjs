import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import express from 'express';
import { createWalletConnectPairService, extractTronAddressFromSession } from '../automation/r566/walletconnect-server-pair.mjs';
import { mountTronWalletRc2 } from '../server/tron-wallet-rc2.mjs';
import { networks, parseTransferAmount } from '../server/tron-wallet-chain.mjs';

const owner = 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf';
const recipient = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const uri = 'wc:66687aadf862bd776c8fc18b8e9f8e20089714856ee233b3902a591d0d5f2925@2?relay-protocol=irn&symKey=0000000000000000000000000000000000000000000000000000000000000000';
const txid = 'c'.repeat(64);

test('RC2 accepts only the chosen TRON chain and exact decimal amounts', () => {
  const session = { namespaces: { [networks.Mainnet.caip2]: { accounts: [networks.Mainnet.caip2 + ':' + owner] } } };
  assert.equal(extractTronAddressFromSession(session, networks.Mainnet.caip2), owner);
  assert.equal(extractTronAddressFromSession(session, networks.Nile.caip2), null);
  assert.equal(parseTransferAmount('0.000001', 'USDT'), '1');
  assert.equal(parseTransferAmount('500.250000', 'TRX'), '500250000');
  for (const value of ['0', '0.0000001', '1e3', '-2', ' 1', '0001']) {
    assert.throws(() => parseTransferAmount(value, 'TRX'));
  }
});

test('private WalletConnect proposals do not share a pairing capability and ignore a cross-chain approval', async () => {
  const adapter = createWalletConnectPairService({
    privatePairs: true,
    caip2: networks.Mainnet.caip2,
    publicOnly: true,
    connect: async ({optionalNamespaces}) => {
      assert.deepEqual(optionalNamespaces.tron.chains, [networks.Mainnet.caip2]);
      assert.deepEqual(optionalNamespaces.tron.methods, []);
      return {
        uri,
        approval: async () => ({ expiry: Math.floor(Date.now() / 1000) + 3600, namespaces: { tron: { accounts: [networks.Nile.caip2 + ':' + owner] } } }),
      };
    },
  });
  const [first, second] = await Promise.all([adapter.createPair(), adapter.createPair()]);
  assert.notEqual(first.pairId, second.pairId);
  await assert.rejects(adapter.getPair(first.pairId).approvalPromise, /未批准/);
  assert.equal(adapter.publicStatus(adapter.getPair(second.pairId)).status, 'failed');
});

test('RC2 routes scope wallet access and transfer drafts and audit a single dry-run signature', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'syncnode-rc2-test-'));
  const auditFile = path.join(directory, 'audit.jsonl');
  const pairIdByNetwork = new Map();
  let submissions = 0;
  let signedRequests = 0;
  let workflowOwner;
  const app = express();
  app.use(express.json());
  mountTronWalletRc2(app, {
    origin: 'https://localhost:8785',
    services: {},
    auditFile,
    broadcastEnabled: true,
    env: { SYNCNODE_RC2_BROADCAST: '1' },
    createChallenge: address => { workflowOwner = address; return { id: 'login', message: 'challenge' }; },
    openSession: (id, signatures, res, pairId) => {
      assert.equal(id, 'login');
      assert.equal(pairId, pairIdByNetwork.get('Nile'));
      assert.deepEqual(signatures, ['fixture-signature']);
      res.json({ authenticated: true });
    },
    makePairs: ({ caip2 }) => {
      const records = new Map();
      return {
        async createPair() {
          const pairId = randomUUID();
          pairIdByNetwork.set(caip2 === networks.Nile.caip2 ? 'Nile' : 'Mainnet', pairId);
          const row = { pairId, status: 'connected', address: owner, permissions: { requestMessageSignature: true, requestTransactionSignature: true } };
          records.set(pairId, row);
          return { ...row, uri };
        },
        getPair: id => records.get(id),
        publicStatus: row => row,
        closePair: async id => records.delete(id),
        signMessage: async (_id, message) => { assert.equal(message, 'challenge'); return 'fixture-signature'; },
        signTransaction: async () => { signedRequests++; return { signature: ['fixture-signature'] }; },
      };
    },
    makeChain: network => ({
      health: async () => ({ chain: networks[network].caip2, mode: networks[network].mode, healthy: true }),
      assets: async address => ({ wallet: address }),
      authority: async () => {
        if (network === 'Nile') throw Object.assign(Error('malformed permissions'), {status: 502});
        return {activated: false, permissions: []};
      },
      accountInfo: async address => {
        if (network === 'Nile') throw Error('synthetic upstream failure');
        return {activated: false, address, permissions: null};
      },
      prepare: async data => { assert.equal(data.amount, '1250000'); return { txID: txid, raw_data: { expiration: Date.now() + 60_000 } }; },
      validate: async (address, unsigned) => { assert.equal(address, owner); return unsigned; },
      broadcast: async () => { submissions++; return { result: true }; },
      receipt: async () => ({ status: 'confirmed', txid, blockNumber: 12 }),
    }),
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  });
  const url = 'http://127.0.0.1:' + server.address().port + '/api/rc2/tron';
  const call = async (route, { method = 'GET', body, network = 'Nile', pair, site } = {}) => {
    const res = await fetch(url + route + '?network=' + network, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(pair ? { 'x-syncnode-wallet-pair': pair } : {}),
        ...(site ? { 'sec-fetch-site': site } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json() };
  };
  assert.equal((await call('/pair', { method: 'POST', body: { network: 'Shasta' } })).status, 400);
  const create = async network => (await call('/pair', { method: 'POST', body: { network } })).data;
  for (const [network, policy] of Object.entries(networks)) {
    const health = await call('/health', { network });
    assert.deepEqual(health.data, { chain: policy.caip2, mode: policy.mode, healthy: true });
  }
  assert.equal((await call('/health', { network: 'Shasta' })).status, 400);
  const nile = await create('Nile');
  const main = await create('Mainnet');
  assert.match(nile.qr, /^data:image\/png;base64,/);
  const pair = nile.pairId;
  assert.equal((await call('/assets')).status, 404);
  assert.equal((await call('/assets', { pair, network: 'Mainnet' })).status, 404);
  assert.equal((await call('/assets', { pair, site: 'cross-site' })).status, 403);
  assert.deepEqual((await call('/assets', { pair })).data, { wallet: owner });
  assert.equal((await call('/authority', { pair, network: 'Mainnet' })).status, 404);
  assert.equal((await call('/authority', { pair })).status, 502);
  assert.deepEqual((await call('/authority', { pair: main.pairId, network: 'Mainnet' })).data,
    {activated: false, permissions: []});
  assert.equal((await call('/account-info', { pair, network: 'Mainnet' })).status, 404);
  assert.equal((await call('/account-info', { pair })).status, 503);
  assert.deepEqual((await call('/account-info', { pair: main.pairId, network: 'Mainnet' })).data,
    {activated: false, address: owner, permissions: null});
  assert.equal((await call('/workflow-session', { method: 'POST', pair: main.pairId, network: 'Mainnet' })).status, 409);
  assert.equal((await call('/workflow-session', { method: 'POST', pair })).data.authenticated, true);
  assert.equal(workflowOwner, owner);

  const body = { recipient, amount: '1.25', asset: 'USDT' };
  assert.equal((await call('/transfer', { method: 'POST', pair: main.pairId, network: 'Mainnet', body })).status, 403);
  const { draftId } = (await call('/transfer', { method: 'POST', pair, body })).data;
  const sign = broadcast => call('/transfer/' + draftId + '/sign', { method: 'POST', pair, body: { broadcast } });
  assert.equal((await sign(true)).status, 403);
  assert.equal(signedRequests, 0);
  assert.equal(submissions, 0);
  const statuses = (await Promise.all([sign(false), sign(false)])).map(result => result.status).sort();
  assert.deepEqual(statuses, [200, 409]);
  assert.equal(signedRequests, 1);
  assert.equal(submissions, 0);
  const audit = (await readFile(auditFile, 'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(audit.filter(row => row.event === 'signature_verified').length, 1);
  assert.equal(audit.filter(row => row.event === 'broadcast_intent').length, 0);
  assert.ok(audit.every(row => !JSON.stringify(row).includes('fixture-signature')));
  await call('/pair', { method: 'DELETE', pair });
  assert.equal((await call('/assets', { pair })).status, 404);
});
