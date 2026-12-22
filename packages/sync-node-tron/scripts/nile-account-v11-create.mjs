// Nile submitter for SyncAccount v1.1 plain createAccountWithWebAuthn (single primary Passkey).
// Pins Nile, the v11 factory/manifest runtime hashes, the reviewed create draft calldata keccak256,
// and the hard fee_limit. Preflight by default; --execute broadcasts at most once per recorded txID.
//
// Exactly-once rules:
//   - an exclusive lock (PID + heartbeat) is taken before the state file is read and held until exit;
//   - the txID is written through writeJsonAtomic (temp → fsync → rename) before broadcast; fsync
//     failure aborts without sending. Resolved state files are archived, never deleted;
//   - only a txID that is NOT_FOUND after its expiration may be replaced; a refused, unknown, pending or
//     not-yet-expired txID is queried only.
// If the predicted address already has code, the on-chain config is verified against the draft and nothing
// is sent. A matching config proves the account exists as reviewed, not who created it: creation provenance
// comes only from an AccountCreated log in a known transaction's receipt, and the instance manifest never
// replaces an established createTxID with "not established".
// Does not approve Permit2, does not attach TRX, and never touches nile-account-manifest.local.json
// or the legacy TF2… account.
//
//   node scripts/nile-account-v11-create.mjs            # preflight only, sends nothing
//   node scripts/nile-account-v11-create.mjs --execute  # broadcast after separate explicit auth
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { NILE } from './gov-core.mjs';
import {
  BUILD_DIR,
  createChain,
  currentBuildId,
  NILE_HOST,
  readEnvValue,
  root,
  toEvm,
} from './chain.mjs';
import {
  SIGNER_KIND_P256,
  encodePolicyTuples,
  webAuthnOriginHash,
  webAuthnPolicyInit,
  webAuthnRpIdHash,
} from './account-core.mjs';
import {
  archiveState,
  findAccountCreated,
  mergeInstanceManifest,
  provenanceFrom,
  resumeDecision,
  writeJsonAtomic,
} from './account-v11-create-core.mjs';
import { classifyTronBroadcast } from './resource-sponsor-core.mjs';
import { RELAYER_LOCK_HEARTBEAT_MS, acquireRelayerBroadcastLock } from './relayer-broadcast-lock.mjs';

const require = createRequire(import.meta.url);
const { TronWeb } = require('tronweb');
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const DRAFT_FILE = path.join(root, 'cache', 'nile-account-v11-create-draft.json');
const V11_FACTORY_MANIFEST = path.join(root, 'nile-account-v11-manifest.local.json');
const LEGACY_FACTORY_MANIFEST = path.join(root, 'nile-account-manifest.local.json');
const LEGACY_ACCOUNT_BASE58 = 'TF2GGX9SSCqmgpYyR8PSsRAKhraZQSy3Bn';
const STATE_FILE = path.join(root, 'cache', 'nile-account-v11-create-state.json');
const LOCK_DIR = path.join(root, 'cache', 'nile-account-v11-create-lock');
const INSTANCE_MANIFEST = path.join(root, 'nile-account-v11-instance.local.json');
const ENV_FILE = path.resolve(root, '..', 'tron-policy', '.env');
const FEE_LIMIT_SUN = 200_000_000;
const EXPECTED_CALLDATA_KECCAK = '0x871d1ea3950a1210ee4cdad24cf08187fa5e0b15da45888d2bc97a7760f7f913';

const argv = process.argv.slice(2);
let execute = false;
try {
  for (const a of argv) {
    if (a === '--execute') execute = true;
    else throw Error('Unknown argument ' + a);
  }
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}

const checks = [];
function check(name, pass, detail = null) {
  checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

async function waitFinal(chain, txID) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const s = await chain.chainStatus(txID);
      if (s.status === 'SUCCESS' || s.status === 'FAILED') return s;
    } catch {
      /* node busy; keep polling */
    }
    await sleep(3000);
  }
  return null;
}

async function verifyAccountConfig({ chain, ACC, AF, factory, accountHex41, draft, passkey, expectFreshNonce }) {
  const account = normalizeTronAddress(accountHex41);
  check('factory.isAccount(account)', await chain.view(factory.hex41, AF, 'isAccount', [toEvm(account.hex41)]) === true, account.base58);
  const version = String(await chain.view(account.hex41, ACC, 'version'));
  check('account.version contains v1.1', version.includes('v1.1'), version);
  const threshold = BigInt(await chain.view(account.hex41, ACC, 'threshold'));
  check('threshold = 1', threshold === 1n, String(threshold));
  const [ids, kinds, weights] = await chain.view(account.hex41, ACC, 'getSigners');
  check('exactly one signer', ids.length === 1 && kinds.length === 1 && weights.length === 1, String(ids.length));
  check('unique signer is P256 weight 1', Number(kinds[0]) === SIGNER_KIND_P256 && BigInt(weights[0]) === 1n
    && String(ids[0]).toLowerCase() === passkey.signerId.toLowerCase(), String(ids[0]));
  const [qx, qy] = await chain.view(account.hex41, ACC, 'p256Key', [passkey.signerId]);
  check('p256Key matches draft primary', String(qx).toLowerCase() === passkey.qx.toLowerCase()
    && String(qy).toLowerCase() === passkey.qy.toLowerCase());
  const [rpIdHash, originHashes] = await chain.view(account.hex41, ACC, 'webAuthnPolicy', [passkey.signerId]);
  const expectedRp = webAuthnRpIdHash(ethers, draft.policyTemplate.rpId);
  const expectedOrigins = (passkey.origins ?? [draft.policyTemplate.defaultOrigin]).map((o) => webAuthnOriginHash(ethers, o));
  check('webAuthnPolicy rpIdHash matches draft', String(rpIdHash).toLowerCase() === expectedRp);
  check('webAuthnPolicy has exactly the drafted origin hashes', originHashes.length === expectedOrigins.length
    && originHashes.every((h, i) => String(h).toLowerCase() === expectedOrigins[i].toLowerCase()),
  String(originHashes.length));
  const nonce = BigInt(await chain.view(account.hex41, ACC, 'nonce'));
  if (expectFreshNonce) check('nonce = 0 right after plain create (no first execute)', nonce === 0n, String(nonce));
  else console.log(`note  account nonce ${nonce} (informational for an account that already existed)`);
  return { account, nonce: String(nonce) };
}

async function receiptAccountCreated({ chain, AF, factory, accountHex41, txID }) {
  const info = await chain.http('wallet/gettransactioninfobyid', { value: txID });
  return findAccountCreated({ AF, logs: info?.log, factoryHex41: factory.hex41, accountEvm: toEvm(accountHex41) });
}

function writeInstanceManifest({ draft, factory, implementation, account, nonce, buildId, provenance }) {
  const prev = fs.existsSync(INSTANCE_MANIFEST) ? readJson(INSTANCE_MANIFEST) : null;
  const next = {
    kind: 'syncnode-account-v11-instance',
    network: 'nile',
    chainId: NILE.chainId,
    buildId,
    configVerified: {
      pass: true,
      scope: 'account exists at the predicted address and its on-chain config matches the reviewed draft; says nothing about who created it',
      checkedAt: new Date().toISOString(),
      salt: draft.salt,
      threshold: '1',
      passkeys: draft.passkeys,
      nonceAtCheck: nonce,
      checks,
    },
    provenance,
    reviewedSubmission: {
      method: 'createAccountWithWebAuthn',
      plainCreate: true,
      permit2Approve: false,
      callValue: 0,
      feeLimit: { sun: FEE_LIMIT_SUN, trx: FEE_LIMIT_SUN / 1e6, hard: true },
      calldataKeccak256: EXPECTED_CALLDATA_KECCAK,
      note: 'the reviewed submission this script would send; it is the creating transaction only if provenance.createdByThisScript is true',
    },
    hex41: { account: account.hex41, factory: factory.hex41, implementation: implementation.hex41 },
    base58: { account: account.base58, factory: factory.base58, implementation: implementation.base58 },
    preserve: [path.basename(LEGACY_FACTORY_MANIFEST), LEGACY_ACCOUNT_BASE58],
    writtenAt: new Date().toISOString(),
  };
  const merged = mergeInstanceManifest(prev, next);
  writeJsonAtomic(INSTANCE_MANIFEST, merged);
  return merged;
}

async function underLock({ ctx, lockAlive }) {
  const { chain, AF, ACC, factory, implementation, submitter, draft, passkey, calldata, buildId, key, headers } = ctx;
  const accountHex41 = draft.predictedAddress.hex41;
  const signers = [[SIGNER_KIND_P256, ethers.ZeroAddress, passkey.qx, passkey.qy, 1n]];
  const policies = [webAuthnPolicyInit(ethers, { signerId: passkey.signerId, rpId: passkey.rpId, origins: passkey.origins })];

  check('node is Nile', (await chain.assertChain()) === NILE.chainId, String(NILE.chainId));
  const factoryManifest = readJson(V11_FACTORY_MANIFEST);
  const factoryCodeHash = await chain.runtimeHash(factory.hex41);
  const implCodeHash = await chain.runtimeHash(implementation.hex41);
  check('factory runtime hash matches v11 manifest pin', factoryCodeHash === factoryManifest.runtimeHashes.factory, factoryCodeHash);
  check('implementation runtime hash matches v11 manifest pin', implCodeHash === factoryManifest.runtimeHashes.implementation, implCodeHash);
  check('factory.accountImplementation = manifest implementation',
    String(await chain.view(factory.hex41, AF, 'accountImplementation')).toLowerCase() === toEvm(implementation.hex41));
  const onChainPredict = String(await chain.view(
    factory.hex41, AF, 'predictAccountWithWebAuthn',
    [signers, 1n, encodePolicyTuples(policies), draft.salt],
  )).toLowerCase();
  check('on-chain predict = draft predicted address', onChainPredict === draft.predictedAddress.evm
    && ('41' + onChainPredict.slice(2)) === accountHex41, onChainPredict);

  const finishFromTx = async ({ txID, discovery, receipt, expectFreshNonce }) => {
    const { account, nonce } = await verifyAccountConfig({ chain, ACC, AF, factory, accountHex41, draft, passkey, expectFreshNonce });
    const created = await receiptAccountCreated({ chain, AF, factory, accountHex41, txID });
    const provenance = provenanceFrom({ discovery, txID, created, submitterHex41: submitter.hex41, observedAt: new Date().toISOString() });
    if (receipt) Object.assign(provenance, { blockNumber: receipt.blockNumber, energy: receipt.energy, feeSun: receipt.feeSun });
    const merged = writeInstanceManifest({ draft, factory, implementation, account, nonce, buildId, provenance });
    if (fs.existsSync(STATE_FILE)) archiveState(STATE_FILE, 'resolved');
    console.log(`\nCreate tx ${txID} SUCCESS; config verified. Manifest: ${path.basename(INSTANCE_MANIFEST)}`);
    console.log(`  account              ${account.base58}`);
    console.log(`  createdByThisScript  ${merged.provenance.createdByThisScript}`);
    console.log(`  createTxID           ${merged.provenance.createTxID ?? '(not established; no AccountCreated in this receipt)'}`);
  };

  let state = fs.existsSync(STATE_FILE) ? readJson(STATE_FILE) : null;
  if (state) {
    check('recorded state is for this build, submitter, calldata, factory, account',
      state.buildId === buildId
      && state.submitterHex41 === submitter.hex41
      && state.calldataKeccak256 === EXPECTED_CALLDATA_KECCAK
      && state.factoryHex41 === factory.hex41
      && state.accountHex41 === accountHex41,
      `${state.buildId} / ${state.txID}`);
    const s = await chain.chainStatus(state.txID);
    const decision = resumeDecision({ state, status: s.status, nowMs: Date.now() });
    console.log(`note  ${path.relative(root, STATE_FILE)}: ${decision.reason}`);
    if (decision.action === 'failed') throw Error(`${decision.reason} (${s.revert ?? s.receiptResult ?? ''})`);
    if (decision.action === 'wait') throw Error(decision.reason);
    if (decision.action === 'resolved') {
      await finishFromTx({ txID: state.txID, discovery: 'txID recorded by this script before broadcast', receipt: s, expectFreshNonce: false });
      console.log('Nothing was broadcast this run.');
      return;
    }
    console.log(`note  archived as ${path.basename(archiveState(STATE_FILE, 'expired'))}; a new create may be built`);
    state = null;
  }

  if (await chain.runtimeCode(accountHex41)) {
    console.log('note  predicted address already has code; verifying config, will not resubmit');
    const { account, nonce } = await verifyAccountConfig({ chain, ACC, AF, factory, accountHex41, draft, passkey, expectFreshNonce: false });
    const prev = fs.existsSync(INSTANCE_MANIFEST) ? readJson(INSTANCE_MANIFEST) : null;
    const knownTxID = prev?.hex41?.account === accountHex41 ? prev?.provenance?.createTxID ?? null : null;
    let provenance;
    if (knownTxID) {
      const created = await receiptAccountCreated({ chain, AF, factory, accountHex41, txID: knownTxID });
      if (!created) throw Error(`manifest createTxID ${knownTxID} has no AccountCreated for this account in its receipt; manifest not updated`);
      provenance = provenanceFrom({
        discovery: 'existing code; manifest createTxID re-verified from its receipt',
        txID: knownTxID, created, submitterHex41: submitter.hex41, observedAt: new Date().toISOString(),
      });
    } else {
      provenance = provenanceFrom({
        discovery: 'found existing code at predicted address during preflight',
        txID: null, created: null, submitterHex41: submitter.hex41, observedAt: new Date().toISOString(),
      });
    }
    const merged = writeInstanceManifest({ draft, factory, implementation, account, nonce, buildId, provenance });
    console.log(`\nAccount exists with matching config. Manifest: ${path.basename(INSTANCE_MANIFEST)}`);
    console.log(`  account     ${account.base58}`);
    console.log(`  discovery   ${merged.provenance.discovery}`);
    console.log(`  createTxID  ${merged.provenance.createTxID ?? '(not established; no attribution)'}`);
    console.log('Nothing was broadcast.');
    return;
  }

  const sim = await chain.simulate(submitter.hex41, factory.hex41, AF, 'createAccountWithWebAuthn', [
    signers, 1n, encodePolicyTuples(policies), draft.salt,
  ]);
  check('createAccountWithWebAuthn still simulates', sim.ok, sim.ok ? `energy ${sim.energy}` : sim.reason);
  check('simulate returns predicted account', String(sim.result?.[0] ?? '').toLowerCase() === onChainPredict);
  const energyFee = await chain.chainParameter('getEnergyFee');
  const simBurnSun = Number(sim.energy) * Number(energyFee);
  check('hard fee_limit covers simulated burn with margin', FEE_LIMIT_SUN >= simBurnSun * 1.5,
    `fee_limit ${FEE_LIMIT_SUN / 1e6} TRX vs sim ${(simBurnSun / 1e6).toFixed(2)} TRX`);
  const balanceTrx = Number((await chain.getAccount(submitter.hex41))?.balance ?? 0) / 1e6;
  check('submitter balance covers hard fee_limit', balanceTrx * 1e6 >= FEE_LIMIT_SUN, `${balanceTrx} TRX`);

  if (!execute) {
    console.log('\nPreflight PASS. Nothing was sent.');
    console.log('  Re-run with --execute only after separate explicit authorization for account create.');
    console.log('  A bind / grant remain unauthorized; real-A auto-exec stays off.');
    return;
  }

  const tx = await chain.buildTrigger({ ownerHex41: submitter.hex41, targetHex41: factory.hex41, data: calldata, feeLimit: FEE_LIMIT_SUN });
  const c = tx.raw_data?.contract ?? [];
  const v = c[0]?.parameter?.value ?? {};
  const problems = [];
  if (c.length !== 1 || c[0].type !== 'TriggerSmartContract') problems.push('contract type');
  if (String(v.owner_address).toLowerCase() !== submitter.hex41) problems.push('owner');
  if (String(v.contract_address).toLowerCase() !== factory.hex41) problems.push('factory');
  if (`0x${String(v.data ?? '').toLowerCase()}` !== calldata) problems.push('calldata');
  if ((v.call_value ?? 0) !== 0) problems.push('call_value');
  if (Number(tx.raw_data?.fee_limit) !== FEE_LIMIT_SUN) problems.push('fee_limit');
  if (tx.raw_data?.data !== undefined) problems.push('memo');
  if (problems.length) throw Error(`built trigger failed checks: ${problems.join(', ')}`);
  check('built trigger calldata keccak256 = reviewed pin', ethers.keccak256('0x' + String(v.data).toLowerCase()) === EXPECTED_CALLDATA_KECCAK);

  const signer = new TronWeb({ fullHost: NILE_HOST, headers, privateKey: key });
  const signed = await signer.trx.sign(structuredClone(tx));
  if (signed.txID !== tx.txID || signed.raw_data_hex !== tx.raw_data_hex || signed.signature?.length !== 1) {
    throw Error('signed transaction differs from the checked one; not sent');
  }
  if (!lockAlive()) throw Error('create lock no longer held by this process; not sent');
  if (fs.existsSync(STATE_FILE)) throw Error(`${path.basename(STATE_FILE)} appeared while building; not sent`);
  state = {
    buildId,
    submitterHex41: submitter.hex41,
    factoryHex41: factory.hex41,
    accountHex41,
    calldataKeccak256: EXPECTED_CALLDATA_KECCAK,
    feeLimitSun: FEE_LIMIT_SUN,
    txID: tx.txID,
    expiration: tx.raw_data.expiration,
    recordedAt: new Date().toISOString(),
  };
  writeJsonAtomic(STATE_FILE, state); // fsync before rename; throws → no broadcast
  const response = await chain.broadcastOnce(signed);
  const classified = classifyTronBroadcast(response);
  writeJsonAtomic(STATE_FILE, { ...state, broadcast: { ...classified, response, at: new Date().toISOString() } });
  if (classified.state === 'REJECTED') {
    throw Error(`node refused the create (${classified.message}); txID ${tx.txID} kept in ${path.basename(STATE_FILE)} — a new one is built only after it expires NOT_FOUND`);
  }
  console.log(classified.state === 'SUBMITTED'
    ? `sent  ${tx.txID}`
    : `note  broadcast outcome unknown (${classified.message}); querying the chain for ${tx.txID}, not resending`);

  const r = await waitFinal(chain, tx.txID);
  if (!r) throw Error(`outcome of ${tx.txID} unknown after 2 minutes; txID kept, query the chain, do not resend`);
  if (r.status === 'FAILED') throw Error(`create ${tx.txID} FAILED (${r.revert ?? r.receiptResult ?? ''}); txID kept, not retrying`);
  await finishFromTx({ txID: tx.txID, discovery: 'broadcast by this script', receipt: r, expectFreshNonce: true });
  console.log('  A bind / grant still require separate authorization; real-A auto-exec stays off.');
}

async function main() {
  check('create draft exists', fs.existsSync(DRAFT_FILE), path.relative(root, DRAFT_FILE));
  check('v11 factory manifest exists', fs.existsSync(V11_FACTORY_MANIFEST), path.basename(V11_FACTORY_MANIFEST));
  check('legacy factory manifest is preserved (untouched)', fs.existsSync(LEGACY_FACTORY_MANIFEST), path.basename(LEGACY_FACTORY_MANIFEST));

  const draft = readJson(DRAFT_FILE);
  const factoryManifest = readJson(V11_FACTORY_MANIFEST);
  const buildId = currentBuildId();
  const factoryArt = readJson(path.join(BUILD_DIR, 'SyncAccountFactory.json'));
  const accountArt = readJson(path.join(BUILD_DIR, 'SyncAccount.json'));
  const AF = new ethers.Interface(factoryArt.abi);
  const ACC = new ethers.Interface(accountArt.abi);

  check('draft status is READY_FOR_REVIEW', draft.status === 'READY_FOR_REVIEW', draft.status);
  check('draft is Nile / matching chainId', draft.network === 'nile' && draft.chainId === NILE.chainId, String(draft.chainId));
  check('draft buildId = current build-tvm', draft.buildId === buildId, `${draft.buildId} vs ${buildId}`);
  check('factory manifest buildId = current build-tvm', factoryManifest.buildId === buildId, factoryManifest.buildId);
  check('draft method is plain createAccountWithWebAuthn', draft.createReview?.method === 'createAccountWithWebAuthn');
  check('draft call value is 0 (no attached TRX)', draft.createAccountWithWebAuthn?.value === 0
    && draft.createReview?.callValue === 0);
  check('draft hard fee_limit is 200 TRX', draft.createReview?.feeLimit?.hard === true
    && draft.createReview?.feeLimit?.sun === FEE_LIMIT_SUN, JSON.stringify(draft.createReview?.feeLimit));
  check('draft encodes exactly one proved primary Passkey, weight 1 / threshold 1', Array.isArray(draft.passkeys)
    && draft.passkeys.length === 1
    && draft.threshold === '1'
    && draft.passkeys[0].weight === '1'
    && Array.isArray(draft.k1Signers) && draft.k1Signers.length === 0);
  check('draft predicted account is TUXU…', draft.predictedAddress?.hex41 === '41cb8c3cb9eb50b13f81006b4d9278a2688f260fa3',
    draft.predictedAddress?.hex41);

  const calldata = String(draft.createAccountWithWebAuthn?.data ?? '').toLowerCase();
  check('draft calldata present', /^0x[0-9a-f]+$/.test(calldata) && calldata.length > 10);
  const calldataHash = ethers.keccak256(calldata);
  check('full calldata keccak256 matches reviewed pin', calldataHash === EXPECTED_CALLDATA_KECCAK
    && draft.createReview?.calldataKeccak256 === EXPECTED_CALLDATA_KECCAK, calldataHash);
  check('calldata selects createAccountWithWebAuthn', calldata.slice(0, 10) === AF.getFunction('createAccountWithWebAuthn').selector);

  const factory = normalizeTronAddress(factoryManifest.base58.factory);
  const implementation = normalizeTronAddress(factoryManifest.base58.implementation);
  check('draft factory = v11 factory manifest', draft.factory?.hex41 === factory.hex41
    && draft.factory?.base58 === factory.base58, factory.base58);
  check('draft does not target the legacy TF2… account', draft.predictedAddress?.hex41 !== normalizeTronAddress(LEGACY_ACCOUNT_BASE58).hex41);

  const key = readEnvValue(ENV_FILE, 'NILE_DEPLOYER_PRIVATE_KEY') ?? '';
  if (!/^[0-9a-fA-F]{64}$/.test(key)) throw Error('NILE_DEPLOYER_PRIVATE_KEY in ../tron-policy/.env must be 64 hex characters');
  const apiKey = readEnvValue(ENV_FILE, 'TRONGRID_API_KEY');
  const headers = apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {};
  const submitter = normalizeTronAddress(TronWeb.address.fromPrivateKey(key));
  check('submitter = draft createReview.submitter (deployer / relayer)', submitter.hex41 === draft.createReview.submitter.hex41
    && submitter.base58 === draft.createReview.submitter.base58, submitter.base58);

  const chain = createChain({
    host: NILE_HOST,
    expectedChainId: NILE.chainId,
    headers,
    errors: new ethers.Interface([...AF.fragments, ...ACC.fragments].filter((f) => f.type === 'error')),
  });

  const lock = acquireRelayerBroadcastLock({ dir: LOCK_DIR, relayerBase58: submitter.base58, instance: 'nile-account-v11-create', port: null });
  check('exclusive create lock acquired before reading state', true, path.relative(root, lock.file));
  let lost = false;
  const timer = setInterval(() => {
    if (!lock.heartbeat()) lost = true;
  }, RELAYER_LOCK_HEARTBEAT_MS);
  timer.unref();
  try {
    await underLock({
      ctx: { chain, AF, ACC, factory, implementation, submitter, draft, passkey: draft.passkeys[0], calldata, buildId, key, headers },
      lockAlive: () => !lost && lock.heartbeat(),
    });
  } finally {
    clearInterval(timer);
    lock.release();
  }
}

try {
  await main();
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
}
