import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {
  createTronlinkCoreSignPort,
  isTronlinkCoreSignEnabled,
  normalizePrivateKeyHex,
} from '../scripts/tronlink-core/sign-port.mjs';
import {createAgentSigning} from '../scripts/local-wallet-agent-signing.mjs';
import {deriveOwnerHex41} from '../scripts/local-wallet-keyfile.mjs';
import {
  assertLedgerProductGate,
  assertEvmProductGate,
  isLedgerSigningEnabled,
  isEvmWalletEnabled,
} from '../scripts/tronlink-core/product-gates.mjs';

const require = createRequire(import.meta.url);
const {ethers} = require('ethers');
const {utils} = require('tronweb');

const KEY = '11'.repeat(32);
const OWNER = deriveOwnerHex41(KEY);
const AGENT_TOKEN = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
const B = '41' + '22'.repeat(20);
const NOW = 1700000000000;

function tx() {
  const iface = new ethers.Interface(['function transfer(address,uint256) returns(bool)']);
  const t = {
    visible: false,
    raw_data: {
      contract: [
        {
          parameter: {
            value: {
              owner_address: OWNER,
              contract_address: AGENT_TOKEN,
              data: iface.encodeFunctionData('transfer', ['0x' + B.slice(2), 1000000n]).slice(2),
            },
            type_url: 'type.googleapis.com/protocol.TriggerSmartContract',
          },
          type: 'TriggerSmartContract',
        },
      ],
      ref_block_bytes: '0001',
      ref_block_hash: '11'.repeat(8),
      expiration: NOW + 120000,
      timestamp: NOW,
      fee_limit: 100000000,
    },
  };
  const pb = utils.transaction.txJsonToPb(t);
  t.raw_data_hex = utils.transaction.txPbToRawDataHex(pb).toLowerCase();
  t.txID = ethers.sha256('0x' + t.raw_data_hex).slice(2);
  return t;
}

const chain = {
  assertChain: async () => 3448148188,
  getAccount: async () => ({
    address: OWNER,
    owner_permission: {threshold: 1, keys: [{address: OWNER, weight: 1}]},
    active_permission: [{id: 2, threshold: 1, keys: [{address: OWNER, weight: 1}]}],
  }),
  http: async (endpoint) =>
    endpoint === 'wallet/getnowblock'
      ? {block_header: {raw_data: {number: 1}}}
      : {blockID: '00'.repeat(8) + '11'.repeat(8) + '00'.repeat(16)},
};

test('normalizePrivateKeyHex rejects bad keys', () => {
  assert.throws(() => normalizePrivateKeyHex('abc'), /64 hex/);
  assert.equal(normalizePrivateKeyHex('0x' + KEY), KEY);
});

test('SignPort signs transaction via TronWallet and matches digest path', async () => {
  const port = createTronlinkCoreSignPort();
  const t = tx();
  const signed = await port.signTransaction(t, KEY);
  assert.equal(signed.txID, t.txID);
  assert.equal(signed.signature.length, 1);
  assert.equal(port.signDigest(t.txID, KEY), String(signed.signature[0]).toLowerCase());
  assert.equal(typeof port.getAddress(KEY), 'string');
});

test('agent signing uses SignPort after policy checks', async () => {
  const port = createTronlinkCoreSignPort();
  const policy = createAgentSigning({chain, now: () => NOW, signPort: port});
  const t = tx();
  await policy.check(t, OWNER);
  const out = await policy.sign(t, Buffer.from(KEY, 'hex'));
  assert.equal(out.txID, t.txID);
  assert.equal(out.signature.length, 1);
});

test('P2 Ledger/EVM gates stay closed by default', () => {
  assert.equal(isLedgerSigningEnabled({}), false);
  assert.equal(isEvmWalletEnabled({}), false);
  assert.throws(() => assertLedgerProductGate({}), {code: 'PRODUCT_GATE_LEDGER'});
  assert.throws(() => assertEvmProductGate({}), {code: 'PRODUCT_GATE_EVM'});
});

test('core sign flag defaults on', () => {
  assert.equal(isTronlinkCoreSignEnabled({}), true);
  assert.equal(isTronlinkCoreSignEnabled({SYNCNODE_TRONLINK_CORE_SIGN: '0'}), false);
});
