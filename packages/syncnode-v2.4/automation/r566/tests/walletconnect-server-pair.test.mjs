import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createWalletConnectPairService,
  extractTronAddressFromSession,
  normalizeTronWcSignature,
} from '../walletconnect-server-pair.mjs';

const NILE_OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const SAMPLE_URI =
  'wc:a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4@2?relay-protocol=irn&symKey=0123456789abcdef0123456789abcdef';

describe('r566 walletconnect-server-pair', () => {
  it('should extract Base58 address from tron caip-10 accounts', () => {
    assert.equal(
      extractTronAddressFromSession({
        namespaces: { tron: { accounts: [`tron:0xcd8690dc:${NILE_OWNER}`] } },
      }),
      NILE_OWNER,
    );
  });

  it('should return null when tron accounts are missing', () => {
    assert.equal(extractTronAddressFromSession({}), null);
    assert.equal(extractTronAddressFromSession({ namespaces: { eip155: { accounts: [] } } }), null);
    assert.equal(extractTronAddressFromSession({ namespaces: { tron: { accounts: ['bad'] } } }), null);
  });

  it('should normalize TronLink WalletConnect signature payloads', () => {
    assert.equal(normalizeTronWcSignature('0xabc'), '0xabc');
    assert.equal(normalizeTronWcSignature({ signature: '0xdef' }), '0xdef');
    assert.equal(normalizeTronWcSignature({ result: '0x123' }), '0x123');
    assert.equal(normalizeTronWcSignature({}), null);
  });

  it('should expose active pairing URI then clear after close', async () => {
    const approval = new Promise(() => { /* pending until timeout */ });
    const svc = createWalletConnectPairService({
      origin: 'https://localhost:8785',
      env: { SYNCNODE_WALLETCONNECT_PROJECT_ID: '398a2bac5ff40183817ea231d03b79ca' },
      connectTimeoutMs: 30,
      connect: async () => ({
        uri: SAMPLE_URI,
        approval: () => approval,
      }),
    });
    assert.equal(svc.getActivePair(), null);

    const created = await svc.createPair();
    assert.equal(created.uri, SAMPLE_URI);
    const active = svc.getActivePair();
    assert.ok(active);
    assert.equal(active.status, 'pairing');
    const pub = svc.publicStatus(active);
    assert.equal(pub.uri, SAMPLE_URI);
    assert.equal(pub.pairId, created.pairId);

    await svc.closePair(created.pairId);
    assert.equal(svc.getActivePair(), null);
    await new Promise((r) => setTimeout(r, 50));
  });

  it('should expose connected session after phone approval even when pairing is no longer active', async () => {
    let resolveApproval;
    const approval = new Promise((resolve) => { resolveApproval = resolve; });
    const svc = createWalletConnectPairService({
      origin: 'https://localhost:8785',
      env: { SYNCNODE_WALLETCONNECT_PROJECT_ID: '398a2bac5ff40183817ea231d03b79ca' },
      connectTimeoutMs: 5_000,
      connect: async () => ({
        uri: SAMPLE_URI,
        approval: () => approval,
      }),
    });
    const created = await svc.createPair();
    resolveApproval({ expiry: Math.floor(Date.now() / 1000) + 3600,
      namespaces: { tron: { accounts: [`tron:0xcd8690dc:${NILE_OWNER}`] } },
    });
    await svc.waitUntilConnected(created.pairId, { timeoutMs: 2_000 });
    assert.equal(svc.getActivePair(), null);
    const session = svc.getSessionPair();
    assert.ok(session);
    assert.equal(session.status, 'connected');
    assert.equal(session.address, NILE_OWNER);
    await svc.closePair(created.pairId);
  });
});

it('uses the approved Nile account, ignoring a mainnet account earlier in the namespace', () => {
  const mainnet = 'tron:0x2b6653dc:' + NILE_OWNER;
  const nile = 'tron:0xcd8690dc:' + NILE_OWNER;
  assert.equal(extractTronAddressFromSession({ namespaces: { tron: { accounts: [mainnet] } } }), null);
  assert.equal(extractTronAddressFromSession({ namespaces: {
    tron: { accounts: [mainnet] },
    'tron:0xcd8690dc': { accounts: [nile] },
  } }), NILE_OWNER);
});

it('uses flat parameters for wallets declaring tron_method_version v1', async () => {
  let request;
  const svc = createWalletConnectPairService({
    origin: 'https://localhost:8785',
    connectTimeoutMs: 500,
    connect: async () => ({
      uri: SAMPLE_URI,
      client: { request: async (value) => { request = value; return { result: 'fixture' }; } },
      approval: async () => ({
        topic: 'fixture', expiry: Math.floor(Date.now() / 1000) + 3600,
        sessionProperties: { tron_method_version: 'v1' },
        namespaces: { tron: { accounts: ['tron:0xcd8690dc:' + NILE_OWNER], methods: ['tron_signTransaction'] } },
      }),
    }),
  });
  const { pairId } = await svc.createPair();
  await svc.waitUntilConnected(pairId);
  const transaction = { txID: 'ab'.repeat(32) };
  assert.deepEqual(svc.publicStatus(svc.getPair(pairId)).permissions, {
    readAddress: true, requestMessageSignature: false, requestTransactionSignature: true,
  });
  await assert.rejects(() => svc.signMessage(pairId,'fixture'), {code:'WALLETCONNECT_METHOD_NOT_APPROVED'});
  assert.equal(request,undefined);
  await svc.signTransaction(pairId, transaction);
  assert.deepEqual(request.request.params, { address: NILE_OWNER, transaction });
});

it('keeps the same QR for concurrent requests and accepts approval after 90 seconds', async () => {
  let now = Date.now();
  let connections = 0;
  let approve;
  const approval = new Promise(resolve => { approve = resolve; });
  const svc = createWalletConnectPairService({
    origin: 'https://localhost:8785',
    now: () => now,
    connect: async () => {
      connections++;
      return { uri: SAMPLE_URI, approval };
    },
  });
  const [first, second] = await Promise.all([svc.createPair(), svc.createPair()]);
  assert.equal(first.pairId, second.pairId);
  assert.equal(connections, 1);
  now += 95_000;
  assert.equal((await svc.createPair()).pairId, first.pairId);
  approve({ expiry: Math.floor(now / 1000) + 3600, namespaces: { tron: { accounts: ['tron:0xcd8690dc:' + NILE_OWNER] } } });
  await svc.getPair(first.pairId).approvalPromise;
  assert.equal(svc.getSessionPair().address, NILE_OWNER);
  await svc.closePair(first.pairId);
});
