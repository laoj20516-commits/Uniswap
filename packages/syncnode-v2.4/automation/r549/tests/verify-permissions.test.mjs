import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { verifyPermissions, createReadOnlyFetch } from '../verify-permissions.mjs';
import { NILE_GENESIS } from '../../../../sync-node-nile-orchestrator/src/constants.mjs';
import { BUSINESS_OPERATIONS } from '../../../../sync-node-tron/scripts/native-permission-core.mjs';

const require = createRequire(new URL('../../../../sync-node-tron/package.json', import.meta.url));
const { TronWeb } = require('tronweb');
const owner = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const signer = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi';
const ownerHex = TronWeb.address.toHex(owner).toLowerCase();
const signerHex = TronWeb.address.toHex(signer).toLowerCase();
const config = { owner, signer };
function fixture() {
  return {
    address: ownerHex,
    owner_permission: { permission_name: 'owner', threshold: 1, keys: [{ address: ownerHex, weight: 1 }] },
    active_permission: [
      { type: 2, id: 2, permission_name: 'active', threshold: 1, operations: BUSINESS_OPERATIONS, keys: [{ address: ownerHex, weight: 1 }] },
      { type: 2, id: 3, permission_name: 'business', threshold: 1, operations: BUSINESS_OPERATIONS, keys: [{ address: signerHex, weight: 1 }] },
    ],
  };
}
function node(account = fixture(), genesis = NILE_GENESIS) {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    const data = url.endsWith('/wallet/getblockbynum') ? { blockID: genesis } : account;
    return new Response(JSON.stringify(data), { status: 200 });
  };
  return { fetchImpl, calls };
}
test('matching explicit permissions produce structured read-only evidence', async () => {
  const rpc = node();
  const result = await verifyPermissions(config, rpc);
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.permissionId, 3);
  assert.equal(result.permissions.owner.keys[0].hex41, ownerHex);
  assert.deepEqual(result.permissions.actives[1].contractTypes, [31]);
  assert.equal(result.broadcastEnabled, false);
  assert.equal(result.PRODUCTION_E2E_SUCCESS, false);
  assert.ok(Date.parse(result.completedAt) >= Date.parse(result.startedAt));
  assert.deepEqual(rpc.calls.map(c => new URL(c.url).pathname), ['/wallet/getblockbynum', '/wallet/getaccount']);
  for (const { opts } of rpc.calls) { assert.equal(opts.method, 'POST'); assert.equal(opts.redirect, 'error'); }
});
for (const [label, mutate, failedCheck] of [
  ['wrong Signer S', a => { a.active_permission[1].keys[0].address = ownerHex; }, 'active3Matches'],
  ['extra operation', a => { a.active_permission[1].operations = 'ff'.repeat(32); }, 'active3Matches'],
  ['wrong threshold', a => { a.active_permission[1].threshold = 2; a.active_permission[1].keys[0].weight = 2; }, 'active3Matches'],
  ['wrong weight', a => { a.active_permission[1].keys[0].weight = 2; }, 'active3Matches'],
  ['missing Active #3', a => { a.active_permission.pop(); }, 'active3Present'],
  ['wrong Owner', a => { a.owner_permission.keys[0].address = signerHex; }, 'owner'],
  ['Signer S in another Active', a => { a.active_permission[0].keys[0].address = signerHex; }, 'signerHasNoOtherAuthority'],
  ['wrong permission name', a => { a.active_permission[1].permission_name = 'other'; }, 'active3Matches'],
]) test(`reject ${label}`, async () => {
  const account = fixture(); mutate(account);
  const result = await verifyPermissions(config, node(account));
  assert.equal(result.ok, false);
  assert.equal(result.checks[failedCheck], false);
});
for (const [label, mutate, code] of [
  ['wrong account response', a => { a.address = signerHex; }, 'INVALID_ACCOUNT'],
  ['missing Owner', a => { delete a.owner_permission; }, 'INVALID_PERMISSIONS'],
  ['duplicate keys', a => { a.active_permission[1].keys.push(a.active_permission[1].keys[0]); }, 'INVALID_PERMISSIONS'],
  ['duplicate id', a => { a.active_permission[0].id = 3; }, 'INVALID_PERMISSIONS'],
  ['malformed operations', a => { a.active_permission[1].operations = 'ff'; }, 'INVALID_PERMISSIONS'],
  ['unsafe weight', a => { a.active_permission[1].keys[0].weight = '9007199254740993'; }, 'INVALID_PERMISSIONS'],
]) test(`fail closed on ${label}`, async () => {
  const a = fixture(); mutate(a);
  const result = await verifyPermissions(config, node(a));
  assert.equal(result.ok, false);
  assert.equal(result.errors.at(-1).code, code);
});
test('wrong network stops before reading account', async () => {
  const rpc = node(fixture(), '0'.repeat(64));
  const result = await verifyPermissions(config, rpc);
  assert.equal(result.errors[0].code, 'WRONG_NETWORK');
  assert.equal(rpc.calls.length, 1);
});
for (const [label, fetchImpl] of [
  ['transport', async () => { throw Error('https://private:secret@node/?api_key=secret'); }],
  ['HTTP', async () => new Response('secret', { status: 500 })],
  ['invalid JSON', async () => new Response('secret', { status: 200 })],
  ['node error', async () => Response.json({ Error: 'secret' })],
]) test(`redacts ${label} failures`, async () => {
  const result = await verifyPermissions(config, { fetchImpl });
  assert.equal(result.errors[0].code, 'NODE_REQUEST_FAILED');
  assert.equal(JSON.stringify(result).includes('secret'), false);
});
test('account request failure is recorded after successful network proof', async () => {
  const rpc = node();
  const result = await verifyPermissions(config, { fetchImpl: async (url, opts) => {
    if (url.endsWith('/getaccount')) throw Error('secret');
    return rpc.fetchImpl(url, opts);
  } });
  assert.equal(result.checks.nileGenesis, true);
  assert.equal(result.errors[0].code, 'NODE_REQUEST_FAILED');
});
test('deadline includes stalled JSON body', async () => {
  const result = await verifyPermissions({ ...config, timeoutMs: 15 }, {
    fetchImpl: async () => ({ ok: true, json: () => new Promise(() => {}) }),
  });
  assert.equal(result.errors[0].code, 'NODE_TIMEOUT');
});
test('missing identity never falls back to historical wallet or accesses node', async () => {
  const rpc = node();
  const result = await verifyPermissions({}, rpc);
  assert.equal(result.errors[0].code, 'INVALID_CONFIG');
  assert.equal(rpc.calls.length, 0);
});
test('node URLs containing credentials, query tokens, paths or non-HTTPS are rejected without disclosure', async () => {
  for (const fullHost of ['https://user:secret@node/', 'https://node/?secret', 'https://node/secret', 'http://node/']) {
    const rpc = node();
    const result = await verifyPermissions({ ...config, fullHost }, rpc);
    assert.equal(result.errors[0].code, 'INVALID_NODE');
    assert.equal(rpc.calls.length, 0);
    assert.equal(JSON.stringify(result).includes('secret'), false);
  }
});
test('runtime request whitelist rejects build/sign/broadcast routes and arbitrary bodies', async () => {
  let calls = 0;
  const read = createReadOnlyFetch({ fullHost: 'https://nile.trongrid.io', ownerHex,
    fetchImpl: async () => { calls++; throw Error('must not reach network'); } });
  for (const route of ['createtransaction', 'accountpermissionupdate', 'triggersmartcontract', 'gettransactionsign', 'broadcasttransaction', 'broadcasthex']) {
    await assert.rejects(read(`https://nile.trongrid.io/wallet/${route}`, { method: 'POST', body: '{}' }), { code: 'READ_ONLY_VIOLATION' });
  }
  await assert.rejects(read('https://nile.trongrid.io/wallet/getaccount', { method: 'POST', body: JSON.stringify({ address: signerHex, visible: false }) }), { code: 'READ_ONLY_VIOLATION' });
  assert.equal(calls, 0);
});
test('entrypoint ignores all broadcast arms and prints only JSON with nonzero failure exit', () => {
  const env = { ...process.env, DEVICE_APPROVAL_OWNER: '', R545_OWNER_BASE58: '', SYNCNODE_SIGNER_BASE58: '',
    SYNCNODE_R548_BROADCAST: '1', V25_ALLOW_BROADCAST: 'true', SIGNER_PRIVATE_KEY: 'secret' };
  const result = spawnSync(process.execPath, [new URL('../../../scripts/r549-verify-permissions.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')], { env, encoding: 'utf8' });
  assert.equal(result.status, 1);
  const evidence = JSON.parse(result.stdout);
  assert.equal(evidence.broadcastEnabled, false);
  assert.equal(evidence.readOnly, true);
  assert.equal(result.stdout.includes('secret'), false);
});
test('R5.49 source cannot invoke transaction or workflow capabilities', async () => {
  for (const relative of ['../verify-permissions.mjs', '../../../scripts/r549-verify-permissions.mjs']) {
    const source = await readFile(new URL(relative, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /\b(?:sign|send|broadcast|executeApprovedUsdt|buildUnsignedPermissionUpdate|createTronAdapters|createNileR548Hooks)\s*\(/);
    assert.doesNotMatch(source, /new\s+TronWeb|transactionBuilder|\.trx\./);
  }
});
