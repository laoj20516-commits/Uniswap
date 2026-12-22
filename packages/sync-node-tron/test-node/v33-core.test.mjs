import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { BUSINESS_OPERATIONS, operationsBitmap, usdtTransferCalldata } from '../scripts/native-permission-core.mjs';
import { DEFAULT_ACTIVE_OPERATIONS } from '../scripts/native-account-core.mjs';
import {
  ACTION,
  REASON,
  UINT256_MAX,
  UNPAUSE_ARGS,
  VAULT_ABI,
  batchPayloadHash,
  buildSettlementBatch,
  cancelActionHash,
  checkCollectTx,
  checkRouteBTransferTx,
  collectCalldata,
  deploymentDomainOf,
  governanceActionHash,
  newBusinessId,
  normalizeHex41,
  parseUnits,
  planCollection,
  policyActionArgs,
  rotateOwnerArgs,
  verifyAccountPermissionAuthorization,
  verifyAllowanceAuthorization,
} from '../scripts/v33-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('../scripts/tron-address.cjs');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const KEYS = ['11', '22', '33', '44'].map((b) => new ethers.SigningKey('0x' + b.repeat(32)));
const hex41Of = (key) => '41' + ethers.computeAddress(key).slice(2).toLowerCase();
const [V, OPERATOR, K, OUTSIDER] = KEYS.map(hex41Of);
const TOKEN = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
const VAULT = '41' + 'c0'.repeat(20);
const NOW = 1_790_000_000_000;
const WINDOW = 10 * 60 * 1000;
const FEE_LIMIT = 100_000_000;
const COLLECTION_ID = '0x' + 'ab'.repeat(32);

const show = (value) => JSON.stringify(value, (_, v) => (typeof v === 'bigint' ? `${v}n` : v));
const evm20 = (n) => '0x' + n.toString(16).padStart(40, '0');
const hexWord = (n) => n.toString(16).padStart(16, '0');
const envelope = (rawHex, extra = {}) => ({ txID: ethers.sha256('0x' + rawHex).slice(2), raw_data_hex: rawHex, visible: false, ...extra });

// ------------------------------------------------------------------ amounts, addresses, ids

test('should parse only canonical uint256 decimal strings when reading amounts', () => {
  assert.equal(parseUnits('0'), 0n);
  assert.equal(parseUnits('1500000'), 1_500_000n);
  assert.equal(parseUnits(UINT256_MAX.toString()), UINT256_MAX);
  for (const bad of [1, 1n, '01', '-1', '+1', '1.0', '1e3', ' 1', '1 ', '', '0x10', (UINT256_MAX + 1n).toString(), null, undefined]) {
    assert.equal(parseUnits(bad), null, String(bad));
  }
});

test('should treat every TRON address form alike and reject zero or malformed addresses', () => {
  const a = normalizeTronAddress(V);
  for (const form of [a.base58, a.hex41, '0x' + a.hex41, a.evm, a.evm.toUpperCase().replace('0X', '0x')]) assert.equal(normalizeHex41(form), V, form);
  assert.equal(normalizeHex41('41' + '0'.repeat(40)), null);
  assert.equal(normalizeHex41(a.base58.slice(0, -1) + (a.base58.endsWith('a') ? 'b' : 'a')), null);
  assert.equal(normalizeHex41(''), null);
  assert.equal(normalizeHex41(undefined), null);
});

test('should create distinct random lowercase bytes32 business ids and refuse an all-zero source', () => {
  const a = newBusinessId();
  const b = newBusinessId();
  assert.match(a, /^0x[0-9a-f]{64}$/);
  assert.notEqual(a, b);
  assert.throws(() => newBusinessId(() => Buffer.alloc(32)), /zero/);
});

// ------------------------------------------------------------------ hashes (golden vectors shared with SyncNodeMultiSigVault.t.sol)

const GOLDEN = {
  deploymentDomain: ethers.id('nile:test-fingerprint'),
  vault: evm20(0xcc),
  token: evm20(0xaa),
};

test('should reproduce the vault contract hashes byte for byte (golden vectors from the Foundry suite)', () => {
  const batch = batchPayloadHash({
    ...GOLDEN,
    epoch: 3,
    batchId: ethers.id('batch-1'),
    recipients: [evm20(0x1001), evm20(0x1002), evm20(0x1001)],
    amounts: [1n, 2n, 3n],
    validUntil: 1_900_000_000,
  });
  const policy = governanceActionHash({
    ...GOLDEN,
    epoch: 0,
    actionType: ACTION.SET_COLLECTION_POLICY,
    args: policyActionArgs({ source: evm20(0x7777), operator: evm20(0x0be7), maxPerCall: 100n, cumulativeCap: 250n, validUntil: 1_900_000_000, enabled: true }),
    actionNonce: 5,
    actionDeadline: 1_800_000_000,
  });
  const rotate = governanceActionHash({ ...GOLDEN, epoch: 0, actionType: ACTION.ROTATE_OWNER, args: rotateOwnerArgs({ index: 2, replacement: evm20(0xd004) }), actionNonce: 6, actionDeadline: 1_800_000_000 });
  const unpause = governanceActionHash({ ...GOLDEN, epoch: 0, actionType: ACTION.UNPAUSE, args: UNPAUSE_ARGS, actionNonce: 7, actionDeadline: 1_800_000_000 });

  assert.equal(batch, '0x3ad02ba9e8396998ce7930048d6a9244b136b117bf12111d0c67b1a9681a592c');
  assert.equal(policy, '0x8d92f698222d09b6166d69460496346814be88862aac02900f2cbd009971b91c');
  assert.equal(rotate, '0x3fb0486e5ff9d1090850bd94e2feb90947d378a17467c63dd25de83c19cf9d15');
  assert.equal(unpause, '0x1706a2a66f85b5c83a5d89c202613c00e2698781e765e5e4b0f77e23980fc47e');
});

test('should bind batch and cancel hashes to domain, vault, epoch and item order', () => {
  const base = { ...GOLDEN, epoch: 0, batchId: ethers.id('b'), recipients: [V, K], amounts: [1n, 2n], validUntil: 1_900_000_000 };
  const h = batchPayloadHash(base);
  const variants = [
    { deploymentDomain: ethers.id('mainnet') },
    { vault: evm20(0xcd) },
    { epoch: 1 },
    { recipients: [K, V], amounts: [2n, 1n] },
    { validUntil: 1_900_000_001 },
  ];
  for (const v of variants) assert.notEqual(batchPayloadHash({ ...base, ...v }), h, show(v));
  assert.equal(batchPayloadHash({ ...base, recipients: [normalizeTronAddress(V).base58, '0x' + K.slice(2)] }), h, 'address forms do not change the hash');

  const cancel = cancelActionHash({ ...GOLDEN, epoch: 0, batchId: base.batchId, payloadHash: h, validUntil: base.validUntil });
  assert.notEqual(cancel, h, 'cancel and payment use different domains');
  assert.throws(() => batchPayloadHash({ ...base, batchId: ethers.ZeroHash }), /batchId/);
  assert.throws(() => batchPayloadHash({ ...base, batchId: ethers.id('b').toUpperCase().replace('0X', '0x') }), /batchId/);
  assert.throws(() => batchPayloadHash({ ...base, amounts: [1n] }), /mismatch/);
  assert.throws(() => batchPayloadHash({ ...base, amounts: [1n, -2n] }), /uint256/);
});

test('should derive the deployment domain from network, genesis and checkpoint only', () => {
  const fp = { network: 'nile', genesisBlockId: '00'.repeat(32), checkpointHeight: 100, checkpointBlockId: '11'.repeat(32) };
  const d = deploymentDomainOf(fp);
  assert.equal(deploymentDomainOf({ ...fp, genesisBlockId: '0x' + fp.genesisBlockId }), d);
  assert.notEqual(deploymentDomainOf({ ...fp, network: 'mainnet' }), d);
  assert.notEqual(deploymentDomainOf({ ...fp, checkpointHeight: 101 }), d);
  assert.throws(() => deploymentDomainOf({ ...fp, network: '' }), /network/);
  assert.throws(() => deploymentDomainOf({ ...fp, checkpointBlockId: 'zz' }), /32-byte/);
  assert.throws(() => deploymentDomainOf({ ...fp, checkpointHeight: -1 }), /checkpointHeight/);
});

test('should keep the off-chain vault ABI in step with the compiled TVM artifact', () => {
  const artifact = JSON.parse(fs.readFileSync(path.join(root, 'build-tvm', 'SyncNodeMultiSigVault.json'), 'utf8'));
  const compiled = new ethers.Interface(artifact.abi);
  const local = new ethers.Interface(VAULT_ABI);
  for (const f of local.fragments) {
    const match = f.type === 'event' ? compiled.getEvent(f.format('sighash')) : compiled.getFunction(f.format('sighash'));
    assert.ok(match, `${f.format('sighash')} missing from the artifact`);
    assert.equal(match.format('full'), f.format('full'), f.format('sighash'));
  }
});

// ------------------------------------------------------------------ settlement batch body

test('should build a settlement batch in item order and reject items the vault would refuse', () => {
  const items = [
    { payableId: 'p1', recipient: normalizeTronAddress(K).base58, amountUnits: '100' },
    { payableId: 'p2', recipient: OUTSIDER, amountUnits: '200' },
    { payableId: 'p3', recipient: K, amountUnits: '300' },
  ];
  const b = buildSettlementBatch({ items, vaultHex41: VAULT, tokenHex41: TOKEN, maxItems: 5, maxTotal: 600n });
  assert.deepEqual(b.recipientsHex41, [K, OUTSIDER, K]);
  assert.deepEqual(b.amounts, [100n, 200n, 300n]);
  assert.equal(b.total, 600n);

  const build = (patch, opts = {}) => () => buildSettlementBatch({ items: patch, vaultHex41: VAULT, tokenHex41: TOKEN, maxItems: 5, maxTotal: 600n, ...opts });
  assert.throws(build([{ ...items[0], recipient: VAULT }]), /recipient/);
  assert.throws(build([{ ...items[0], recipient: TOKEN }]), /recipient/);
  assert.throws(build([{ ...items[0], amountUnits: '0' }]), /amountUnits/);
  assert.throws(build([{ ...items[0], amountUnits: 100 }]), /amountUnits/);
  assert.throws(build([items[0], { ...items[1], payableId: 'p1' }]), /payableId/);
  assert.throws(build(items, { maxTotal: 599n }), /exceeds/);
  assert.throws(build(items, { maxItems: 2 }), /1\.\.2/);
  assert.throws(build([]), /1\.\.5/);
});

// ------------------------------------------------------------------ authorization: route A

const consentFor = (mode, patch = {}) => ({
  expiresAtMs: NOW + 30 * 86_400_000,
  revokedAtMs: null,
  scope: { network: 'nile', mode, source: V, token: TOKEN, vault: VAULT, maxPerCallUnits: '1000', cumulativeCapUnits: '5000' },
  ...patch,
});
const planA = (patch = {}) => ({ network: 'nile', mode: 'allowance', source: V, token: TOKEN, vault: VAULT, operator: OPERATOR, amountUnits: '500', ...patch });
const observedA = (patch = {}, policyPatch = {}) => ({
  blockId: 'aa'.repeat(32),
  allowance: 10_000n,
  balance: 10_000n,
  policy: { operator: OPERATOR, maxPerCall: 1000n, cumulativeCap: 5000n, used: 0n, validUntil: BigInt((NOW + 86_400_000) / 1000), enabled: true, ...policyPatch },
  ...patch,
});
const verifyA = ({ plan = planA(), consent = consentFor('allowance'), observed = observedA(), nowMs = NOW } = {}) =>
  verifyAllowanceAuthorization({ plan, consent, observed, nowMs });

test('should allow route A collection when allowance, vault policy and consent all cover the amount', () => {
  const r = verifyA();
  assert.equal(r.allowed, true);
  assert.equal(r.reasonCode, REASON.OK);
  assert.equal(r.allowanceUnits, '10000');
  assert.equal(r.observedBlockId, 'aa'.repeat(32));
  const viaBase58 = verifyA({ plan: planA({ source: normalizeTronAddress(V).base58, vault: '0x' + VAULT.slice(2) }) });
  assert.deepEqual(viaBase58, r, 'address forms do not change the decision');
});

test('should stop route A with a deterministic reason for every missing or exceeded authorization', () => {
  const cases = [
    [{ consent: null }, REASON.AUTH_REQUIRED],
    [{ consent: consentFor('allowance', { revokedAtMs: NOW - 1 }) }, REASON.CONSENT_REVOKED],
    [{ consent: consentFor('allowance', { expiresAtMs: NOW }) }, REASON.CONSENT_EXPIRED],
    [{ consent: consentFor('account_permission') }, REASON.CONSENT_SCOPE_MISMATCH],
    [{ plan: planA({ vault: OUTSIDER }) }, REASON.CONSENT_SCOPE_MISMATCH],
    [{ plan: planA({ network: 'mainnet' }) }, REASON.CONSENT_SCOPE_MISMATCH],
    [{ plan: planA({ amountUnits: '1001' }) }, REASON.POLICY_EXCEEDED],
    [{ observed: observedA({}, { enabled: false }) }, REASON.POLICY_DISABLED],
    [{ observed: { blockId: 'aa'.repeat(32) } }, REASON.POLICY_DISABLED],
    [{ observed: observedA({}, { operator: OUTSIDER }) }, REASON.OPERATOR_MISMATCH],
    [{ observed: observedA({}, { validUntil: BigInt(NOW / 1000) - 1n }) }, REASON.POLICY_EXPIRED],
    [{ observed: observedA({}, { used: 4600n }) }, REASON.POLICY_EXCEEDED],
    [{ observed: observedA({}, { cumulativeCap: 6000n }) }, REASON.CONSENT_SCOPE_MISMATCH],
    [{ observed: observedA({}, { validUntil: BigInt((NOW + 31 * 86_400_000) / 1000) }) }, REASON.CONSENT_SCOPE_MISMATCH],
    [{ observed: observedA({ allowance: 499n }) }, REASON.ALLOWANCE_LOW],
    [{ observed: observedA({ allowance: 0n }) }, REASON.ALLOWANCE_LOW],
    [{ observed: observedA({ balance: 499n }) }, REASON.BALANCE_LOW],
    [{ plan: planA({ amountUnits: '1.5' }) }, REASON.INVALID_INPUT],
    [{ plan: planA({ amountUnits: '0' }) }, REASON.INVALID_INPUT],
    [{ plan: planA({ operator: '' }) }, REASON.INVALID_INPUT],
    [{ plan: planA({ mode: 'account_permission' }) }, REASON.INVALID_INPUT],
    [{ observed: observedA({ allowance: 10 }) }, REASON.INVALID_INPUT],
    [{ nowMs: NOW + 0.5 }, REASON.INVALID_INPUT],
  ];
  for (const [input, reason] of cases) {
    const r = verifyA(input);
    assert.equal(r.allowed, false, show(input));
    assert.equal(r.reasonCode, reason, show(input));
  }
});

test('should accept the exact cumulative boundary on route A and refuse one unit beyond it', () => {
  assert.equal(verifyA({ observed: observedA({}, { used: 4500n }) }).allowed, true);
  assert.equal(verifyA({ observed: observedA({}, { used: 4501n }) }).reasonCode, REASON.POLICY_EXCEEDED);
});

// ------------------------------------------------------------------ authorization: route B

const accountB = ({ actives, owner } = {}) => ({
  address: V,
  owner_permission: owner ?? { permission_name: 'owner', threshold: 1, keys: [{ address: V, weight: 1 }] },
  active_permission: actives ?? [
    { type: 'Active', id: 2, permission_name: 'active', threshold: 1, operations: DEFAULT_ACTIVE_OPERATIONS, keys: [{ address: V, weight: 1 }] },
    { type: 'Active', id: 3, permission_name: 'collect', threshold: 1, operations: BUSINESS_OPERATIONS, keys: [{ address: K, weight: 1 }] },
  ],
});
const planB = (patch = {}) => ({ network: 'nile', mode: 'account_permission', source: V, token: TOKEN, vault: VAULT, permissionId: 3, amountUnits: '500', ...patch });
const verifyB = ({ plan = planB(), consent = consentFor('account_permission'), account = accountB(), balance = 10_000n, signers = [K] } = {}) =>
  verifyAccountPermissionAuthorization({ plan, consent, observed: { blockId: 'bb'.repeat(32), account, balance }, signers, nowMs: NOW });

test('should allow route B only as an off-chain-bounded authorization and pin the permission hash', () => {
  const r = verifyB();
  assert.equal(r.allowed, true);
  assert.equal(r.boundedOnChain, false, 'an active permission cannot bound token, destination or amount on chain');
  assert.match(r.permissionHash, /^0x[0-9a-f]{64}$/);
  assert.equal(verifyB({ consent: consentFor('account_permission', { permissionHash: r.permissionHash }) }).allowed, true);
});

test('should refuse route B when the delegated permission is missing, too weak, too broad or changed', () => {
  const active = (patch) => accountB({
    actives: [
      { type: 'Active', id: 2, permission_name: 'active', threshold: 1, operations: DEFAULT_ACTIVE_OPERATIONS, keys: [{ address: V, weight: 1 }] },
      { type: 'Active', id: 3, permission_name: 'collect', threshold: 1, operations: BUSINESS_OPERATIONS, keys: [{ address: K, weight: 1 }], ...patch },
    ],
  });
  const cases = [
    [{ plan: planB({ permissionId: 4 }) }, REASON.PERMISSION_MISMATCH],
    [{ account: active({ operations: operationsBitmap([1]) }) }, REASON.PERMISSION_MISMATCH],
    [{ account: active({ keys: [{ address: OUTSIDER, weight: 1 }] }) }, REASON.PERMISSION_MISMATCH],
    [{ account: active({ threshold: 2 }) }, REASON.PERMISSION_MISMATCH],
    [{ account: active({ operations: operationsBitmap([31, 46]) }) }, REASON.PERMISSION_TOO_BROAD],
    [{ account: accountB({ owner: { permission_name: 'owner', threshold: 1, keys: [{ address: V, weight: 1 }, { address: K, weight: 1 }] } }) }, REASON.PERMISSION_TOO_BROAD],
    [{ consent: consentFor('account_permission', { permissionHash: '0x' + '00'.repeat(32) }) }, REASON.PERMISSION_CHANGED],
    [{ account: { ...accountB(), address: OUTSIDER } }, REASON.PERMISSION_MISMATCH],
    [{ account: null }, REASON.PERMISSION_MISMATCH],
    [{ balance: 499n }, REASON.BALANCE_LOW],
    [{ consent: null }, REASON.AUTH_REQUIRED],
    [{ plan: planB({ permissionId: 0 }) }, REASON.INVALID_INPUT],
    [{ plan: planB({ permissionId: '3' }) }, REASON.INVALID_INPUT],
    [{ signers: [K, K] }, REASON.INVALID_INPUT],
    [{ signers: [] }, REASON.INVALID_INPUT],
  ];
  for (const [input, reason] of cases) assert.equal(verifyB(input).reasonCode, reason, show(input));
});

test('should count distinct signer weights against a multi-key delegated threshold', () => {
  const twoOfTwo = accountB({
    actives: [{ type: 'Active', id: 3, permission_name: 'collect', threshold: 2, operations: BUSINESS_OPERATIONS, keys: [{ address: K, weight: 1 }, { address: OUTSIDER, weight: 1 }] }],
  });
  assert.equal(verifyB({ account: twoOfTwo, signers: [K] }).reasonCode, REASON.PERMISSION_MISMATCH);
  assert.equal(verifyB({ account: twoOfTwo, signers: [K, OUTSIDER] }).allowed, true);
});

// ------------------------------------------------------------------ collection planning

const plan = (patch = {}) => planCollection({
  mode: 'allowance',
  deposits: [{ depositId: 'd1', remaining: 300n }, { depositId: 'd2', remaining: 400n }],
  balance: 10_000n,
  otherReserved: 0n,
  maxPerCall: 10_000n,
  cumulativeCap: 10_000n,
  cumulativeUsed: 0n,
  inFlight: 0n,
  allowance: 10_000n,
  ...patch,
});

test('should plan the smallest of every limit and allocate oldest deposits first', () => {
  assert.deepEqual(plan(), { amount: 700n, allocations: [{ depositId: 'd1', amount: 300n }, { depositId: 'd2', amount: 400n }] });
  assert.equal(plan({ balance: 1_000n, otherReserved: 600n }).amount, 400n, 'balance minus other reservations');
  assert.equal(plan({ maxPerCall: 350n }).amount, 350n);
  assert.deepEqual(plan({ maxPerCall: 350n }).allocations, [{ depositId: 'd1', amount: 300n }, { depositId: 'd2', amount: 50n }]);
  assert.equal(plan({ cumulativeCap: 1_000n, cumulativeUsed: 500n, inFlight: 300n }).amount, 200n, 'in-flight reservations count against the cap');
  assert.equal(plan({ allowance: 123n }).amount, 123n);
  assert.equal(plan({ balance: 1_000_000n }).amount, 700n, 'never sweeps balance no confirmed deposit backs');
  assert.equal(plan({ mode: 'account_permission', allowance: undefined }).amount, 700n);
});

test('should return null when nothing may move or any planning input is malformed', () => {
  for (const patch of [
    { deposits: [] },
    { allowance: 0n },
    { cumulativeUsed: 10_000n },
    { cumulativeUsed: 9_000n, inFlight: 2_000n },
    { balance: 500n, otherReserved: 600n },
    { mode: 'sweep' },
    { balance: 10_000 },
    { mode: 'account_permission' },
    { mode: 'allowance', allowance: undefined },
    { deposits: [{ depositId: 'd1', remaining: 1n }, { depositId: 'd1', remaining: 2n }] },
    { deposits: [{ depositId: 'd1', remaining: 0n }] },
    { deposits: [{ depositId: '', remaining: 1n }] },
  ]) {
    assert.equal(plan(patch), null, show(patch));
  }
});

// ------------------------------------------------------------------ pre-signing transaction checks

function collectTx({ owner = OPERATOR, vault = VAULT, amount = 500n, collectionId = COLLECTION_ID, source = V, permissionId, callValue, feeLimit = FEE_LIMIT, expiration = NOW + WINDOW, signature } = {}) {
  const data = collectCalldata({ collectionId, sourceHex41: source, amount }).slice(2);
  const value = { owner_address: owner, contract_address: vault, data };
  if (callValue !== undefined) value.call_value = callValue;
  const contract = { type: 'TriggerSmartContract', parameter: { value } };
  if (permissionId !== undefined) contract.Permission_id = permissionId;
  return envelope('0a02abcd' + owner + vault + data + hexWord(expiration), { raw_data: { contract: [contract], fee_limit: feeLimit, expiration }, ...(signature ? { signature } : {}) });
}
const COLLECT_TERMS = { operatorHex41: OPERATOR, vaultHex41: VAULT, collectionId: COLLECTION_ID, sourceHex41: V, amount: 500n, feeLimit: FEE_LIMIT, nowMs: NOW, windowMs: WINDOW };

test('should accept only the exact operator → vault.collect call before signing', () => {
  assert.deepEqual(checkCollectTx(collectTx(), COLLECT_TERMS), []);
  assert.deepEqual(checkCollectTx(collectTx(), { ...COLLECT_TERMS, nowMs: null }), [], 'confirmed-tx mode');
  const cases = [
    [collectTx({ owner: OUTSIDER }), /owner_address/],
    [collectTx({ vault: TOKEN }), /contract_address/],
    [collectTx({ amount: 501n }), /calldata/],
    [collectTx({ source: OUTSIDER }), /calldata/],
    [collectTx({ collectionId: '0x' + 'cd'.repeat(32) }), /calldata/],
    [collectTx({ permissionId: 2 }), /Permission_id/],
    [collectTx({ callValue: 1 }), /TRX/],
    [collectTx({ feeLimit: FEE_LIMIT + 1 }), /fee_limit/],
    [collectTx({ expiration: NOW + 30_000 }), /expire/],
    [collectTx({ expiration: NOW + WINDOW + 120_000 }), /signing window/],
    [collectTx({ signature: ['00'.repeat(65)] }), /already signed/],
    [{ ...collectTx(), txID: 'ff'.repeat(32) }, /txID/],
  ];
  for (const [tx, pattern] of cases) assert.match(checkCollectTx(tx, COLLECT_TERMS).join('; '), pattern);
  assert.deepEqual(checkCollectTx({ raw_data: { contract: [] } }, COLLECT_TERMS), ['not a single TriggerSmartContract transaction']);
});

function routeBTx({ owner = V, to = VAULT, amount = 500n, permissionId = 3, expiration = NOW + WINDOW } = {}) {
  const calldata = usdtTransferCalldata({ toHex41: to, amount });
  const value = { owner_address: owner, contract_address: TOKEN, data: calldata.slice(2) };
  const contract = { type: 'TriggerSmartContract', parameter: { value }, Permission_id: permissionId };
  return envelope('0a02abcd' + owner + TOKEN + calldata.slice(2) + hexWord(expiration), { raw_data: { contract: [contract], fee_limit: FEE_LIMIT, expiration } });
}
const ROUTE_B_TERMS = { sourceHex41: V, tokenHex41: TOKEN, vaultHex41: VAULT, amount: 500n, permissionId: 3, feeLimit: FEE_LIMIT, nowMs: NOW, windowMs: WINDOW };

test('should accept only V → token.transfer(C, amount) under the verified permission id for route B', () => {
  assert.deepEqual(checkRouteBTransferTx(routeBTx(), ROUTE_B_TERMS), []);
  assert.match(checkRouteBTransferTx(routeBTx({ to: OUTSIDER }), ROUTE_B_TERMS).join('; '), /calldata/);
  assert.match(checkRouteBTransferTx(routeBTx({ permissionId: 2 }), ROUTE_B_TERMS).join('; '), /Permission_id/);
  assert.match(checkRouteBTransferTx(routeBTx({ owner: OUTSIDER }), ROUTE_B_TERMS).join('; '), /owner_address/);
  assert.match(checkRouteBTransferTx(routeBTx(), { ...ROUTE_B_TERMS, permissionId: 0 }).join('; '), /not an active permission/);
});
