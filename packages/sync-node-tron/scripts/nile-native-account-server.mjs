// Local Nile page for keeping the original address. The address signs one AccountPermissionUpdate that turns its
// owner and active permissions into the configured weighted threshold of K1 keys (active: TriggerSmartContract
// only); afterwards its USDT authorization to a node runs as Permit2 on-chain calls, each one transaction from the
// address under active permission 2, co-signed by the keys in TronLink (trx.multiSign) until the chain's own
// getsignweight reports enough weight. Grant: [USDT.approve(Permit2, 0)] USDT.approve(Permit2, amount)
// Permit2.approve(USDT, node, amount, expiration); revoke: USDT.approve(Permit2, 0) / Permit2.lockdown.
//
// The server holds no key. Every term of a plan is fixed under a plan hash; each step is built from the plan,
// checked before anyone signs, the state before it must be the planned one, the txID is recorded before the one
// broadcast, an unknown outcome is resolved from the chain, and a confirmed step is checked from the transaction,
// its signatures and the resulting allowances. Broadcasting needs --enable-broadcast.
//
//   node scripts/nile-native-account-server.mjs [--config nile-native-account.local.json] [--port 8796] [--enable-broadcast]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { NILE, SIGNING_WINDOW_MS, appendsOneSignature } from './gov-core.mjs';
import { TRANSFER_TOKENS } from './msig-core.mjs';
import { PERMIT2_ALLOWANCE_ABI, WALLET_EXECUTE_ABI } from './wallet-execute-core.mjs';
import {
  ACTION_GRANT,
  ACTION_REVOKE,
  ACTIVE_PERMISSION_ID,
  PERMIT2_LOCKDOWN_ABI,
  accountPermissionProblems,
  buildGrantSteps,
  buildRevokeSteps,
  checkDefaultPermissionUpdateTx,
  checkPermissionUpdateTx,
  checkStepTx,
  computeNativePlanHash,
  defaultPermissionBody,
  expectedState,
  isDefaultPermission,
  nativeLayout,
  nativePermissionBody,
  recoverTxSigner,
  stateMismatches,
  tallySignatures,
} from './native-account-core.mjs';
import { NILE_HOST, createChain, readEnvValue, root, toEvm } from './chain.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
let port = 8796;
let broadcastEnabled = false;
let configPath = path.join(root, 'nile-native-account.local.json');
try {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--enable-broadcast') broadcastEnabled = true;
    else if (argv[i] === '--port' && argv[i + 1]) port = Number(argv[(i += 1)]);
    else if (argv[i] === '--config' && argv[i + 1]) configPath = path.resolve(root, argv[(i += 1)]);
    else throw Error('Unknown argument ' + argv[i]);
  }
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('--port must be 1024-65535');
  if (!fs.existsSync(configPath)) throw Error(`Missing ${path.basename(configPath)}; copy nile-native-account.example.json and fill in addresses only`);
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}

const HOST = '127.0.0.1';
const ORIGIN = `http://${HOST}:${port}`;
const FEE_LIMIT = 100_000_000;
const AMOUNT = 1_000_000n;
const PERMIT2_EXPIRATION_SECONDS = 24 * 60 * 60;
const BANDWIDTH_RESERVE_SUN = 2_000_000n;
const ENV_FILE = path.resolve(root, '..', 'tron-policy', '.env');
const LOG_FILE = path.join(root, 'cache', 'nile-native-account-log.jsonl');

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const address = (value, label) => {
  const a = normalizeTronAddress(String(value ?? '').trim());
  if (!a || /^410{40}$/.test(a.hex41)) throw Error(`${label} is not a TRON address`);
  return a;
};
let layout;
let accountAddr;
try {
  const raw = readJson(configPath);
  if (raw.network !== 'nile') throw Error('config.network must be "nile"');
  const allowed = new Set(['network', 'account', 'keys', 'threshold']);
  for (const k of Object.keys(raw)) if (!allowed.has(k)) throw Error(`unexpected config field "${k}"; the config holds addresses, weights and the threshold only`);
  accountAddr = address(raw.account, 'account');
  layout = nativeLayout({ accountHex41: accountAddr.hex41, keys: (raw.keys ?? []).map((k, i) => ({ hex41: address(k?.address, `keys[${i}].address`).hex41, weight: k?.weight })), threshold: raw.threshold });
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}
const STATE_FILE = path.join(root, 'cache', `nile-native-account-state.${accountAddr.base58}.json`);

const accountsManifest = path.join(root, 'nile-sync-manifest.local.json');
if (!fs.existsSync(accountsManifest)) throw Error('Missing nile-sync-manifest.local.json');
const syncManifest = readJson(accountsManifest);
if (syncManifest.chainId !== NILE.chainId) throw Error('nile-sync-manifest.local.json is not for Nile');
const usdt = TRANSFER_TOKENS.nile.find((t) => t.symbol === 'USDT');
const permit2 = normalizeTronAddress(syncManifest.hex41.permit2);
const node = normalizeTronAddress(syncManifest.hex41.spender);
const ERC20 = new ethers.Interface(WALLET_EXECUTE_ABI);
const BALANCE = new ethers.Interface(['function balanceOf(address) view returns (uint256)']);
const P2 = new ethers.Interface(PERMIT2_ALLOWANCE_ABI);
const LOCKDOWN = new ethers.Interface(PERMIT2_LOCKDOWN_ABI);
const VERSION = new ethers.Interface(['function version() view returns (string)']);
const STEP_CALL = {
  ERC20_APPROVE_ZERO: [ERC20, 'approve'],
  ERC20_APPROVE_PERMIT2: [ERC20, 'approve'],
  PERMIT2_APPROVE: [P2, 'approve'],
  PERMIT2_LOCKDOWN: [LOCKDOWN, 'lockdown'],
};

const apiKey = readEnvValue(ENV_FILE, 'TRONGRID_API_KEY');
const permit2Errors = new ethers.Interface(readJson(path.join(root, 'test', 'fixtures', 'Permit2.evm.json')).abi.filter((f) => f.type === 'error'));
const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers: apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {}, errors: permit2Errors });
for (let attempt = 1; ; attempt += 1) {
  try {
    await chain.assertChain();
    if (!(await chain.runtimeHash(permit2.hex41))) throw Error(`Permit2 ${permit2.base58} has no code`);
    break;
  } catch (e) {
    if (attempt === 5 || /chain id|no code/.test(e?.message ?? '')) {
      console.error('REFUSED: cannot confirm the Nile chain id and Permit2: ' + (e?.message ?? String(e)));
      process.exit(2);
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}

const json = (v) => JSON.stringify(v, (k, x) => (typeof x === 'bigint' ? x.toString() : x), 2);
let store = fs.existsSync(STATE_FILE) ? readJson(STATE_FILE) : { version: 1, chainId: NILE.chainId, accountHex41: layout.accountHex41, permission: null, plan: null, pending: null, history: [] };
if (store.chainId !== NILE.chainId || store.accountHex41 !== layout.accountHex41) throw Error(`${path.basename(STATE_FILE)} belongs to another chain or account`);
const save = () => {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, json(store) + '\n');
};
const log = (entry) => {
  fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  fs.appendFileSync(LOG_FILE, JSON.stringify({ at: new Date().toISOString(), account: accountAddr.base58, ...entry }) + '\n');
};
const base58 = (hex41) => normalizeTronAddress(hex41).base58;
const trxText = (sun) => `${ethers.formatUnits(BigInt(sun), 6)} TRX`;
const usdtText = (units) => `${ethers.formatUnits(BigInt(units), usdt.decimals)} USDT`;
const nowSeconds = async () => Math.floor((await chain.latestBlock()).timestampMs / 1000);
const fee = async (key) => BigInt((await chain.chainParameter(key)) ?? 0);

async function permissionState() {
  const acc = await chain.getAccount(layout.accountHex41);
  const balanceSun = BigInt(acc?.balance ?? 0);
  if (!acc?.address) return { status: 'missing', problems: ['the address is not activated on Nile'], balanceSun };
  if (isDefaultPermission(acc, layout.accountHex41)) return { status: 'default', problems: [], balanceSun };
  const problems = accountPermissionProblems(acc, layout);
  return { status: problems.length ? 'unexpected' : 'converted', problems, balanceSun };
}

async function allowanceState() {
  const erc20Allowance = BigInt(await chain.view(usdt.hex41, ERC20, 'allowance', [toEvm(layout.accountHex41), toEvm(permit2.hex41)]));
  const [amount, expiration, nonce] = await chain.view(permit2.hex41, P2, 'allowance', [toEvm(layout.accountHex41), toEvm(usdt.hex41), toEvm(node.hex41)]);
  return { erc20Allowance, permit2Amount: BigInt(amount), permit2Expiration: BigInt(expiration), permit2Nonce: BigInt(nonce) };
}

const stringState = (s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, String(v)]));
const STEP_TEXT = {
  ERC20_APPROVE_ZERO: () => 'USDT.approve(Permit2, 0)',
  ERC20_APPROVE_PERMIT2: (t) => `USDT.approve(Permit2, ${usdtText(t.amount)})`,
  PERMIT2_APPROVE: (t) => `Permit2.approve(USDT, 节点 ${node.base58}, ${usdtText(t.amount)}, 到期 ${new Date(Number(t.expiration) * 1000).toISOString()})`,
  PERMIT2_LOCKDOWN: () => `Permit2.lockdown([(USDT, 节点 ${node.base58})])：Permit2 额度归零`,
};
const describeState = (s) => ({
  'allowance(原地址, Permit2)': usdtText(s.erc20Allowance),
  'Permit2.allowance(原地址, USDT, 节点)': { amount: usdtText(s.permit2Amount), expiration: Number(s.permit2Expiration) ? new Date(Number(s.permit2Expiration) * 1000).toISOString() : '0', nonce: String(s.permit2Nonce) },
});

function requirePlanIntact() {
  const plan = store.plan;
  if (!plan || plan.status !== 'OPEN') throw Error('no open plan');
  if (computeNativePlanHash(ethers, plan.terms) !== plan.planHash) throw Error('stored plan no longer matches its plan hash');
  return plan;
}

/** Clears a finished or provably dead pending transaction; throws while one is still being signed or in flight. */
async function settlePending() {
  const p = store.pending;
  if (!p) return;
  if (p.broadcast) {
    const s = await chain.chainStatus(p.tx.txID);
    if (s.status === 'SUCCESS' || s.status === 'FAILED') return finalize(p, s);
    if (s.status === 'PENDING') throw Error(`${p.label} ${p.tx.txID} is not in a block yet; wait and check the chain`);
    if (Date.now() <= Number(p.tx.raw_data.expiration) + 60_000) throw Error(`${p.label} ${p.tx.txID} was sent but is not visible yet; check the chain, do not resend`);
    archive(p, 'EXPIRED_NOT_FOUND');
  } else if (Date.now() > Number(p.tx.raw_data.expiration)) {
    archive(p, 'EXPIRED_UNSENT');
  } else {
    throw Error(`${p.label} (${p.tx.txID}) is still being signed; finish or discard it first`);
  }
}

function archive(p, outcome, extra = {}) {
  store.history.push({ kind: p.kind, label: p.label, planId: p.planId ?? null, index: p.index ?? null, txID: p.tx.txID, approved: p.approved, outcome, ...extra, settledAt: new Date().toISOString() });
  store.pending = null;
  save();
  log({ stage: 'settled', label: p.label, txID: p.tx.txID, outcome });
}

async function confirmedTx(txID) {
  return chain.http('wallet/gettransactionbyid', { value: txID });
}

/** Evidence for a confirmed permission update: the built transaction, signed by the address alone, and the resulting layout. */
async function permissionEvidence(p) {
  const out = [];
  const add = (name, pass, detail = null) => out.push({ name, pass, detail });
  const tx = await confirmedTx(p.tx.txID);
  add('confirmed transaction is the checked permission update (same raw_data_hex)', tx?.raw_data_hex === p.builtRawHex);
  const sigs = Array.isArray(tx?.signature) ? tx.signature : [];
  const who = sigs.length === 1 ? recoverTxSigner(ethers, p.tx.txID, sigs[0]) : null;
  add('only signature recovers to the address itself', who === layout.accountHex41, who ? base58(who) : `${sigs.length} signatures`);
  const acc = await chain.getAccount(layout.accountHex41);
  const problems = accountPermissionProblems(acc, layout);
  add('getaccount: owner and active = layout, active TriggerSmartContract only', problems.length === 0, problems.join('; ') || null);
  return out;
}

/** Evidence for a confirmed restore to default: same raw hex, current layout keys reach the threshold, getaccount is default. */
async function restoreEvidence(p) {
  const out = [];
  const add = (name, pass, detail = null) => out.push({ name, pass, detail });
  const tx = await confirmedTx(p.tx.txID);
  add('confirmed transaction is the checked restore (same raw_data_hex)', tx?.raw_data_hex === p.builtRawHex);
  const tally = tallySignatures(ethers, tx, layout);
  add(`signatures from distinct layout keys reach the threshold (${tally.weight}/${layout.threshold})`, tally.enough, tally.signers.map(base58).join(', ') + (tally.problems.length ? ' — ' + tally.problems.join('; ') : ''));
  const first = p.weightLog?.[0];
  add('after the first signature alone the chain reported NOT_ENOUGH_PERMISSION', first?.code === 'NOT_ENOUGH_PERMISSION', first ? `${base58(first.signer)}: ${first.current}/${first.threshold}` : null);
  const acc = await chain.getAccount(layout.accountHex41);
  add('getaccount: owner is the default single key (the address itself, threshold 1)', isDefaultPermission(acc, layout.accountHex41));
  return out;
}

/** Evidence for a confirmed step: the planned transaction, distinct key signatures reaching the threshold, the planned state after it. */
async function stepEvidence(p, plan) {
  const out = [];
  const add = (name, pass, detail = null) => out.push({ name, pass, detail });
  const t = plan.terms;
  const step = t.steps[p.index];
  const tx = await confirmedTx(p.tx.txID);
  add('confirmed transaction is the checked step (same raw_data_hex)', tx?.raw_data_hex === p.builtRawHex);
  const problems = checkStepTx(ethers, tx, { accountHex41: layout.accountHex41, step, feeLimit: FEE_LIMIT, nowMs: null });
  add(`from the address under active permission ${ACTIVE_PERMISSION_ID} to the step target with the planned calldata, no TRX`, problems.length === 0, problems.join('; ') || null);
  const tally = tallySignatures(ethers, tx, layout);
  add(`signatures from distinct keys reach the threshold (${tally.weight}/${layout.threshold})`, tally.enough, tally.signers.map(base58).join(', ') + (tally.problems.length ? ' — ' + tally.problems.join('; ') : ''));
  const first = p.weightLog?.[0];
  add('after the first signature alone the chain reported NOT_ENOUGH_PERMISSION', first?.code === 'NOT_ENOUGH_PERMISSION', first ? `${base58(first.signer)}: ${first.current}/${first.threshold}` : null);
  add('plan hash recomputed from stored terms', computeNativePlanHash(ethers, t) === plan.planHash);
  const after = await allowanceState();
  const mismatches = stateMismatches(after, expectedState(t, p.index + 1));
  add('allowances after the step = the planned state', mismatches.length === 0, mismatches.length ? mismatches.join(', ') : JSON.stringify(describeState(after)));
  const perm = await permissionState();
  add('address permissions still = layout', perm.status === 'converted', perm.problems.join('; ') || null);
  return out;
}

async function finalize(p, s) {
  const result = { status: s.status, blockNumber: s.blockNumber, energy: s.energy, feeSun: s.feeSun, revert: s.revert ?? null };
  if (p.kind === 'permission' || p.kind === 'permission-restore') {
    const evidence = s.status === 'SUCCESS' ? (p.kind === 'permission-restore' ? await restoreEvidence(p) : await permissionEvidence(p)) : null;
    store.permission = { txID: p.tx.txID, kind: p.kind, ...result, evidence };
    archive(p, s.status, { ...result, evidence });
    return;
  }
  const plan = store.plan;
  if (!plan || plan.terms.planId !== p.planId) {
    archive(p, s.status, result);
    return;
  }
  const evidence = s.status === 'SUCCESS' ? await stepEvidence(p, plan) : null;
  plan.done.push({ index: p.index, kind: plan.terms.steps[p.index].kind, txID: p.tx.txID, approved: p.approved, ...result, evidence });
  if (s.status !== 'SUCCESS') plan.status = 'FAILED';
  else if (evidence.some((e) => !e.pass)) plan.status = 'STOPPED';
  else if (plan.done.length === plan.terms.steps.length) plan.status = 'DONE';
  archive(p, s.status, { ...result, evidence });
}

async function buildPermission() {
  await chain.assertChain();
  await settlePending();
  if (store.plan?.status === 'OPEN') throw Error('an authorization plan is open; finish or abandon it first');
  const perm = await permissionState();
  if (perm.status !== 'default') throw Error(`the address permissions are ${perm.status}${perm.problems.length ? ': ' + perm.problems.join('; ') : ''}; nothing to build`);
  const updateFee = await fee('getUpdateAccountPermissionFee');
  if (perm.balanceSun < updateFee + BANDWIDTH_RESERVE_SUN) throw Error(`${accountAddr.base58} holds ${trxText(perm.balanceSun)}; the permission update costs ${trxText(updateFee)} plus bandwidth`);
  const tx = await chain.buildPermissionUpdate(nativePermissionBody(layout), SIGNING_WINDOW_MS);
  const problems = checkPermissionUpdateTx(ethers, tx, { layout, nowMs: Date.now(), windowMs: SIGNING_WINDOW_MS });
  if (problems.length) throw Error('built permission update failed checks: ' + problems.join('; '));
  store.pending = { kind: 'permission', label: 'permission-update', tx, builtRawHex: tx.raw_data_hex, approved: [], weightLog: [], feeSun: String(updateFee), createdAt: new Date().toISOString() };
  save();
  log({ stage: 'built', label: 'permission-update', txID: tx.txID });
  return publicPending();
}

/** Restores the default single-key owner/active. Requires the current layout (2/3) under owner permission 0. */
async function buildRestore() {
  await chain.assertChain();
  await settlePending();
  if (store.plan?.status === 'OPEN') throw Error('an authorization plan is open; finish or abandon it first');
  const perm = await permissionState();
  if (perm.status !== 'converted') throw Error(`the address is not on the configured multisig layout (${perm.status}${perm.problems.length ? ': ' + perm.problems.join('; ') : ''}); nothing to restore`);
  const updateFee = await fee('getUpdateAccountPermissionFee');
  const multiSignFee = await fee('getMultiSignFee');
  const need = updateFee + multiSignFee + BANDWIDTH_RESERVE_SUN;
  if (perm.balanceSun < need) throw Error(`${accountAddr.base58} holds ${trxText(perm.balanceSun)}; restoring default costs about ${trxText(need)} (permission fee, multisig fee, bandwidth)`);
  const tx = await chain.buildPermissionUpdate(defaultPermissionBody(layout.accountHex41), SIGNING_WINDOW_MS);
  const problems = checkDefaultPermissionUpdateTx(ethers, tx, { accountHex41: layout.accountHex41, nowMs: Date.now(), windowMs: SIGNING_WINDOW_MS });
  if (problems.length) throw Error('built restore failed checks: ' + problems.join('; '));
  store.pending = {
    kind: 'permission-restore', label: 'permission-restore-default', tx, builtRawHex: tx.raw_data_hex, approved: [], weightLog: [],
    feeSun: String(updateFee + multiSignFee), createdAt: new Date().toISOString(),
  };
  save();
  log({ stage: 'built', label: 'permission-restore-default', txID: tx.txID });
  return publicPending();
}

async function newPlan(b) {
  const action = String(b?.action ?? '');
  if (action !== ACTION_GRANT && action !== ACTION_REVOKE) throw Error('action must be GRANT or REVOKE');
  await chain.assertChain();
  await settlePending();
  if (store.plan?.status === 'OPEN') throw Error('a plan is already open; finish or abandon it first');
  const perm = await permissionState();
  if (perm.status !== 'converted') throw Error(`the address is not on the configured multisig layout (${perm.status}${perm.problems.length ? ': ' + perm.problems.join('; ') : ''}); run the permission update first`);
  const initial = await allowanceState();
  const base = { tokenHex41: usdt.hex41, permit2Hex41: permit2.hex41, spenderHex41: node.hex41 };
  let amount = 0n;
  let expiration = 0n;
  let steps;
  if (action === ACTION_GRANT) {
    amount = AMOUNT;
    expiration = BigInt((await nowSeconds()) + PERMIT2_EXPIRATION_SECONDS);
    steps = buildGrantSteps(ethers, { ...base, amount, expiration, currentErc20Allowance: initial.erc20Allowance });
  } else {
    steps = buildRevokeSteps(ethers, { ...base, currentErc20Allowance: initial.erc20Allowance, permit2Amount: initial.permit2Amount });
    if (!steps.length) throw Error('nothing to revoke: allowance to Permit2 and the Permit2 amount for the node are both 0');
  }
  const terms = {
    planId: randomBytes(16).toString('hex'), chainId: NILE.chainId, action, accountHex41: layout.accountHex41, ...base,
    amount: String(amount), expiration: String(expiration), keys: layout.keys, threshold: layout.threshold, initial: stringState(initial), steps,
  };
  const planHash = computeNativePlanHash(ethers, terms);
  store.plan = { terms, planHash, status: 'OPEN', done: [], createdAt: new Date().toISOString() };
  save();
  log({ stage: 'plan', planId: terms.planId, planHash, action, steps: steps.map((s) => s.kind) });
  return publicPlan();
}

async function buildStep() {
  await chain.assertChain();
  await settlePending();
  const plan = requirePlanIntact();
  const t = plan.terms;
  const index = plan.done.length;
  if (index >= t.steps.length) throw Error('every step of this plan is done');
  const perm = await permissionState();
  if (perm.status !== 'converted') throw Error(`the address permissions changed (${perm.status}); abandon the plan`);
  const mismatches = stateMismatches(await allowanceState(), expectedState(t, index));
  if (mismatches.length) throw Error(`allowances before step ${index + 1} differ from the plan (${mismatches.join(', ')}); abandon the plan and make a new one`);
  const step = t.steps[index];
  const [iface, method] = STEP_CALL[step.kind];
  const sim = await chain.simulate(layout.accountHex41, step.targetHex41, iface, method, [...iface.decodeFunctionData(method, step.data)]);
  if (!sim.ok) throw Error(`step ${index + 1} simulation from ${accountAddr.base58} refused: ${sim.reason}`);
  const estimatedSun = BigInt(sim.energy ?? 0) * (await fee('getEnergyFee')) + (await fee('getMultiSignFee')) + BANDWIDTH_RESERVE_SUN;
  if (perm.balanceSun < estimatedSun) throw Error(`${accountAddr.base58} holds ${trxText(perm.balanceSun)}; step ${index + 1} needs about ${trxText(estimatedSun)} (Energy, multisig fee, bandwidth)`);
  const tx = await chain.buildTrigger({ ownerHex41: layout.accountHex41, targetHex41: step.targetHex41, data: step.data, feeLimit: FEE_LIMIT, permissionId: ACTIVE_PERMISSION_ID, windowMs: SIGNING_WINDOW_MS });
  const problems = checkStepTx(ethers, tx, { accountHex41: layout.accountHex41, step, feeLimit: FEE_LIMIT, nowMs: Date.now(), windowMs: SIGNING_WINDOW_MS });
  if (problems.length) throw Error('built step failed checks: ' + problems.join('; '));
  const label = `${t.action.toLowerCase()} step ${index + 1}/${t.steps.length} ${step.kind}`;
  store.pending = { kind: 'step', label, planId: t.planId, index, tx, builtRawHex: tx.raw_data_hex, approved: [], weightLog: [], simulatedEnergy: sim.energy, estimatedSun: String(estimatedSun), createdAt: new Date().toISOString() };
  save();
  log({ stage: 'built', label, txID: tx.txID, energy: sim.energy });
  return publicPending();
}

function currentPending(txID) {
  const p = store.pending;
  if (!p || p.tx.txID !== String(txID)) throw Error('no pending transaction with that txID');
  return p;
}

/** Accepts a wallet's copy only when it appends exactly one signature that the chain counts for the expected permission. */
async function submitSignature(b) {
  const p = currentPending(b?.txID);
  const signed = b?.signed;
  if (p.broadcast) throw Error('already broadcast; no more signatures');
  if (Date.now() > Number(p.tx.raw_data.expiration) - 10_000) throw Error('the transaction has expired; discard it and build again');
  if (!appendsOneSignature(p.tx, signed)) throw Error('the signed copy must be the same transaction with exactly one signature appended');
  const w = await chain.signWeight({ txID: signed.txID, raw_data: signed.raw_data, raw_data_hex: signed.raw_data_hex, signature: signed.signature, visible: false });
  // ENOUGH_PERMISSION is enum value 0, which protobuf JSON omits: an empty result object means "enough".
  const code = w?.result ? w.result.code ?? 'ENOUGH_PERMISSION' : 'UNKNOWN';
  if (code !== 'ENOUGH_PERMISSION' && code !== 'NOT_ENOUGH_PERMISSION') throw Error(`the chain rejected the signatures: ${code} ${w?.result?.message ?? ''}`.trim());
  const current = Number(w.current_weight ?? 0);
  const threshold = Number(w.permission?.threshold ?? 0);
  if (!(threshold > 0) || (code === 'ENOUGH_PERMISSION') !== (current >= threshold)) throw Error('inconsistent signature weight from the node');
  const approved = (w.approved_list ?? []).map((a) => String(a).toLowerCase());
  if (approved.length !== signed.signature.length || new Set(approved).size !== approved.length) throw Error('each signature must come from a different authorized key');
  if (p.kind === 'permission') {
    if (Number(w.permission?.id ?? 0) !== 0) throw Error('signature weight was not evaluated against the owner permission');
    if (!(approved.length === 1 && approved[0] === layout.accountHex41)) throw Error('only the address itself signs its permission update');
  } else if (p.kind === 'permission-restore') {
    if (Number(w.permission?.id ?? 0) !== 0) throw Error('signature weight was not evaluated against the owner permission');
    const tally = tallySignatures(ethers, signed, layout);
    if (tally.problems.length) throw Error(tally.problems.join('; '));
    if (JSON.stringify([...tally.signers].sort()) !== JSON.stringify([...approved].sort()) || tally.weight !== current || threshold !== layout.threshold) {
      throw Error('the chain and the configured layout disagree on these signatures');
    }
  } else {
    if (Number(w.permission?.id ?? -1) !== ACTIVE_PERMISSION_ID) throw Error(`signature weight was not evaluated against active permission ${ACTIVE_PERMISSION_ID}`);
    const tally = tallySignatures(ethers, signed, layout);
    if (tally.problems.length) throw Error(tally.problems.join('; '));
    if (JSON.stringify([...tally.signers].sort()) !== JSON.stringify([...approved].sort()) || tally.weight !== current || threshold !== layout.threshold) throw Error('the chain and the configured layout disagree on these signatures');
  }
  p.tx = signed;
  p.approved = approved;
  p.weight = { current, threshold, enough: code === 'ENOUGH_PERMISSION' };
  p.weightLog.push({ signer: approved.at(-1), current, threshold, code, at: new Date().toISOString() });
  save();
  log({ stage: 'signature', label: p.label, txID: p.tx.txID, signer: approved.at(-1), weight: p.weight });
  return publicPending();
}

async function broadcast(b) {
  if (!broadcastEnabled) throw Error('the server was started without --enable-broadcast; nothing is sent');
  const p = currentPending(b?.txID);
  if (p.broadcast) throw Error(`already sent at ${p.broadcast.at}; checking the chain only, never resending`);
  if (!p.weight?.enough) throw Error(`not enough signatures (${p.weight?.current ?? 0}/${p.weight?.threshold ?? layout.threshold})`);
  if (Date.now() > Number(p.tx.raw_data.expiration) - 5_000) throw Error('the transaction has expired; discard it and build again');
  await chain.assertChain();
  if (p.kind === 'step') {
    const plan = requirePlanIntact();
    const mismatches = stateMismatches(await allowanceState(), expectedState(plan.terms, p.index));
    if (mismatches.length) throw Error(`allowances changed since the step was built (${mismatches.join(', ')}); discard it`);
    const step = plan.terms.steps[p.index];
    const [iface, method] = STEP_CALL[step.kind];
    const sim = await chain.simulate(layout.accountHex41, step.targetHex41, iface, method, [...iface.decodeFunctionData(method, step.data)]);
    if (!sim.ok) throw Error(`simulation refused: ${sim.reason}`);
  }
  p.broadcast = { at: new Date().toISOString() };
  save();
  log({ stage: 'broadcast-sending', label: p.label, txID: p.tx.txID });
  const response = await chain.broadcastOnce(p.tx);
  p.broadcast.response = response;
  save();
  log({ stage: 'broadcast', label: p.label, txID: p.tx.txID, response });
  if (response.result === false) {
    if (p.kind === 'step' && store.plan?.status === 'OPEN') store.plan.status = 'STOPPED';
    archive(p, 'REFUSED', { response });
    throw Error(`the node refused the transaction (${response.code}): ${response.message}; recorded and stopped, not retried`);
  }
  return { txID: p.tx.txID, response };
}

async function receipt(txID) {
  const s = await chain.chainStatus(txID);
  if (store.pending?.tx.txID === txID && store.pending.broadcast && (s.status === 'SUCCESS' || s.status === 'FAILED')) await finalize(store.pending, s);
  return s;
}

function discard(b) {
  const p = currentPending(b?.txID);
  if (p.broadcast) throw Error('already sent; it cannot be discarded, only checked on chain');
  archive(p, 'DISCARDED');
  return { ok: true };
}

function abandonPlan() {
  if (store.pending) throw Error('a transaction is pending; discard it (or settle it on chain) first');
  const plan = store.plan;
  if (!plan || plan.status !== 'OPEN') throw Error('no open plan');
  plan.status = 'ABANDONED';
  save();
  log({ stage: 'abandoned', planId: plan.terms.planId });
  return publicPlan();
}

function publicPending() {
  const p = store.pending;
  if (!p) return null;
  return {
    kind: p.kind, label: p.label, planId: p.planId ?? null, index: p.index ?? null, tx: p.tx, approved: p.approved.map(base58),
    weight: p.weight ?? null, weightLog: (p.weightLog ?? []).map((w) => ({ ...w, signer: base58(w.signer) })), simulatedEnergy: p.simulatedEnergy ?? null,
    estimated: p.estimatedSun ? trxText(p.estimatedSun) : null, fee: p.feeSun ? trxText(p.feeSun) : null, broadcast: p.broadcast ?? null, expiration: p.tx.raw_data.expiration,
  };
}

function publicPlan() {
  const plan = store.plan;
  if (!plan) return null;
  const t = plan.terms;
  return {
    terms: t, planHash: plan.planHash, status: plan.status, createdAt: plan.createdAt,
    steps: t.steps.map((s, i) => ({ index: i, kind: s.kind, text: STEP_TEXT[s.kind](t), done: plan.done.find((d) => d.index === i) ?? null })),
    expectedFinal: describeState(expectedState(t, t.steps.length)),
  };
}

const publicLayout = () => ({ ...layout, account: accountAddr.base58, keys: layout.keys.map((k) => ({ ...k, base58: base58(k.hex41) })) });
const publicConfig = () => ({
  broadcastEnabled, origin: ORIGIN, chainId: NILE.chainId, feeLimit: FEE_LIMIT, signingWindowMs: SIGNING_WINDOW_MS, activePermissionId: ACTIVE_PERMISSION_ID,
  layout: publicLayout(), token: usdt.base58, permit2: permit2.base58, node: node.base58, hex41: { token: usdt.hex41, permit2: permit2.hex41, node: node.hex41 },
  amount: usdtText(AMOUNT), permit2ExpirationHours: PERMIT2_EXPIRATION_SECONDS / 3600,
});

async function state() {
  const block = await chain.latestBlock();
  const perm = await permissionState();
  const allowances = await allowanceState();
  return {
    chainTimeUtc: new Date(block.timestampMs).toISOString(), blockNumber: block.number, broadcastEnabled,
    account: { address: accountAddr.base58, trx: trxText(perm.balanceSun), usdt: usdtText(await chain.view(usdt.hex41, BALANCE, 'balanceOf', [toEvm(layout.accountHex41)])), permission: perm.status, problems: perm.problems },
    fees: { permissionUpdate: trxText(await fee('getUpdateAccountPermissionFee')), multiSign: trxText(await fee('getMultiSignFee')), energySun: Number(await fee('getEnergyFee')) },
    nodeVersion: await chain.view(node.hex41, VERSION, 'version').catch(() => null),
    allowances: describeState(allowances),
    permissionRecord: store.permission, plan: publicPlan(), pending: publicPending(),
  };
}

const JS = 'text/javascript; charset=utf-8';
const staticRoutes = {
  '/': [path.join(here, 'nile-native-account.html'), 'text/html; charset=utf-8'],
  '/nile-native-account.mjs': [path.join(here, 'nile-native-account.mjs'), JS],
  '/native-account-core.mjs': [path.join(here, 'native-account-core.mjs'), JS],
  '/gov-core.mjs': [path.join(here, 'gov-core.mjs'), JS],
  '/wallet-execute-core.mjs': [path.join(here, 'wallet-execute-core.mjs'), JS],
  '/vendor/ethers.umd.min.js': [path.join(root, 'node_modules', 'ethers', 'dist', 'ethers.umd.min.js'), JS],
};
const securityHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  // connect-src stays open because the TronLink-injected tronWeb issues its own node requests from this page.
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src *; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};
const sendJson = (res, status, body) => res.writeHead(status, { ...securityHeaders, 'Content-Type': 'application/json; charset=utf-8' }).end(json(body));

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(Error('Body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const TXID = /^[0-9a-f]{64}$/;
let busy = false;
const postRoutes = {
  '/build-permission': buildPermission,
  '/build-restore': buildRestore,
  '/new-plan': newPlan,
  '/build-step': buildStep,
  '/signature': (b) => {
    if (!TXID.test(b?.txID ?? '') || typeof b?.signed !== 'object') throw Error('invalid signature submission');
    return submitSignature(b);
  },
  '/broadcast': broadcast,
  '/discard': discard,
  '/abandon-plan': abandonPlan,
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', ORIGIN);
  try {
    if (req.headers.host !== `${HOST}:${port}`) return res.writeHead(421, { ...securityHeaders, 'Content-Type': 'text/plain; charset=utf-8' }).end(`Open ${ORIGIN}/`);
    if (url.pathname === '/favicon.ico') return res.writeHead(204, { 'Cache-Control': 'max-age=86400' }).end();
    if (req.method === 'POST') {
      const route = postRoutes[url.pathname];
      if (!route) return sendJson(res, 404, { error: 'Unknown route' });
      if (req.headers.origin !== ORIGIN || !String(req.headers['content-type']).startsWith('application/json')) return sendJson(res, 403, { error: 'Forbidden' });
      if (busy) return sendJson(res, 409, { error: 'another request is running' });
      busy = true;
      try {
        console.log(new Date().toISOString(), 'POST', url.pathname);
        return sendJson(res, 200, await route(JSON.parse(await readBody(req, 64 * 1024))));
      } catch (e) {
        const error = e?.message ?? String(e);
        console.log(new Date().toISOString(), 'REFUSED', url.pathname, error);
        log({ stage: 'refused', route: url.pathname, error });
        return sendJson(res, 500, { error });
      } finally {
        busy = false;
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, { Allow: 'GET, HEAD, POST' }).end();
    if (url.pathname === '/config.json') return sendJson(res, 200, publicConfig());
    if (url.pathname === '/state') return sendJson(res, 200, await state());
    if (url.pathname === '/receipt') {
      const txID = url.searchParams.get('txID') ?? '';
      if (!TXID.test(txID)) return sendJson(res, 400, { error: 'Invalid txID' });
      return sendJson(res, 200, await receipt(txID));
    }
    const route = staticRoutes[url.pathname];
    if (!route) return res.writeHead(404).end();
    res.writeHead(200, { ...securityHeaders, 'Content-Type': route[1] });
    return res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(route[0]));
  } catch (e) {
    return sendJson(res, 500, { error: e?.message ?? String(e) });
  }
});

server.listen(port, HOST, () => {
  console.log(`Nile original-address page on ${ORIGIN}/ (address ${accountAddr.base58}; ${layout.keys.length} keys, threshold ${layout.threshold}; broadcast ${broadcastEnabled ? 'ENABLED' : 'disabled'})`);
});
