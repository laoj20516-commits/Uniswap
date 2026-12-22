import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { Wallet, SigningKey, computeAddress } from 'ethers';
import {
  buildPermission3FixtureTx,
  probeSignerS,
  recoverSignerHex41FromDigest,
  toBase58,
  toHex41,
} from '../probe-signer.mjs';

const require = createRequire(new URL('../../../../sync-node-tron/package.json', import.meta.url));
const { TronWeb } = require('tronweb');

function mockSignerFromPrivateKey(privateKeyHex) {
  const key = privateKeyHex.replace(/^0x/i, '').toLowerCase();
  const sk = new SigningKey('0x' + key);
  const hex41 = ('41' + computeAddress(sk.publicKey).slice(2)).toLowerCase();
  const base58 = TronWeb.address.fromHex(hex41);
  return {
    address: hex41,
    base58,
    engine: 'ethers',
    async signDigest(txID) {
      return sk.sign('0x' + txID).serialized.slice(2).toLowerCase();
    },
    async signTransaction(tx) {
      const signature = await this.signDigest(tx.txID);
      return { ...structuredClone(tx), signature: [signature] };
    },
  };
}

function randomMock() {
  return mockSignerFromPrivateKey(Wallet.createRandom().privateKey);
}

test('fixture tx pins Permission_id 3 and TriggerSmartContract', () => {
  const owner = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
  const tx = buildPermission3FixtureTx({ ownerBase58: owner, digest: 'ab'.repeat(32) });
  assert.equal(tx.txID, 'ab'.repeat(32));
  assert.equal(tx.raw_data.contract[0].Permission_id, 3);
  assert.equal(tx.raw_data.contract[0].type, 'TriggerSmartContract');
  assert.equal(tx.raw_data.contract[0].parameter.value.owner_address, toHex41(owner));
});

test('digest signature recovers to Signer S', async () => {
  const mock = randomMock();
  const dig = 'cd'.repeat(32);
  const sig = await mock.signDigest(dig);
  assert.equal(recoverSignerHex41FromDigest(dig, sig), mock.address);
});

test('probeSignerS succeeds with injected signer (no network, no broadcast)', async () => {
  const mock = randomMock();
  const owner = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
  const result = await probeSignerS({
    owner,
    signer: mock.base58,
    material: {
      expectedBase58: mock.base58,
      expectedHex41: mock.address,
      signerDir: null,
      keyFile: null,
    },
    loadSigner: () => mock,
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.phase, 'R5.49_STEP_2');
  assert.equal(result.broadcastEnabled, false);
  assert.equal(result.broadcastAttempted, false);
  assert.equal(result.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(result.signedPermissionId, 3);
  assert.equal(result.recoveredSigner.hex41, mock.address);
  assert.equal(result.checks.digestRecoversToSignerS, true);
  assert.equal(result.checks.txSignatureRecoversToSignerS, true);
  assert.equal(result.checks.noBroadcast, true);
});

test('reject when loaded signer address does not match expected S', async () => {
  const mock = randomMock();
  const other = randomMock();
  const result = await probeSignerS({
    owner: 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd',
    signer: other.base58,
    material: {
      expectedBase58: other.base58,
      expectedHex41: other.address,
      signerDir: null,
      keyFile: null,
    },
    loadSigner: () => mock,
  });
  assert.equal(result.ok, false);
  assert.equal(result.errors.at(-1).code, 'SIGNER_ADDRESS_MISMATCH');
});

test('reject missing owner/signer config', async () => {
  const result = await probeSignerS({ owner: null, signer: null });
  assert.equal(result.ok, false);
  assert.equal(result.errors.at(-1).code, 'INVALID_CONFIG');
});

test('reject when fixture builder omits Permission_id 3', async () => {
  const mock = randomMock();
  const result = await probeSignerS({
    owner: 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd',
    signer: mock.base58,
    material: {
      expectedBase58: mock.base58,
      expectedHex41: mock.address,
      signerDir: null,
      keyFile: null,
    },
    loadSigner: () => mock,
    buildTx: ({ ownerBase58 }) => {
      const tx = buildPermission3FixtureTx({ ownerBase58 });
      delete tx.raw_data.contract[0].Permission_id;
      return tx;
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.errors.at(-1).code, 'PERMISSION_ID_MISSING');
});

test('R5.49 probe source must not call broadcast APIs', async () => {
  const src = await readFile(new URL('../probe-signer.mjs', import.meta.url), 'utf8');
  for (const bad of [
    'sendrawtransaction',
    'broadcastTransaction',
    'sendRawTransaction',
    'executeApprovedUsdt',
    'wallet/broadcast',
  ]) {
    assert.equal(src.toLowerCase().includes(bad.toLowerCase()), false, bad);
  }
});

test('toBase58 / toHex41 round-trip for wallet A', () => {
  const a = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
  assert.equal(toBase58(toHex41(a)), a);
});
