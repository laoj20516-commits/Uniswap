// Nile submitter for the reviewed A → LocalAgentRegistry.setController(TUXU…) bind.
// Accepts only an already-signed transaction exported from /agent-bind (or a bare signed TRON tx).
// Never reads ../tron-policy/.env, never loads a private key, and never signs — broadcasting a signed
// TriggerSmartContract does not need R's key.
//
// Exactly-once rules (same contract as nile-account-v11-create):
//   - exclusive lock (PID + heartbeat) before reading the state file;
//   - recorded state is handled before any signed-export freshness check (expired JSON can still query a
//     pending/unknown txID; --chain-only also resumes pending state);
//   - txID written through writeJsonAtomic (temp → fsync → rename) before broadcast; fsync failure aborts;
//   - unknown / pending / not-yet-expired outcomes are queried only, never resent;
//   - first-bind SUCCESS requires ControllerSet(A, TUXU, epoch=1) plus live epochOf=1; historical re-verify
//     records receipt eventEpoch and live epochOf separately;
//   - binding state is re-checked immediately before broadcast (still controller=0 / epoch=0).
// setController has no atomic precondition and always increments epoch: a concurrent bind from A can win the
// race; that surfaces as non-zero binding before send or as ControllerSet epoch≠1 after inclusion. An
// already-matching on-chain binding is verified and never resent.
// Bind does not create a grant and does not enable auto-exec.
//
//   node scripts/nile-agent-bind-submit.mjs --chain-only
//   node scripts/nile-agent-bind-submit.mjs --signed path/to/agent-bind-signed-<txID>.json
//   node scripts/nile-agent-bind-submit.mjs --signed path.json --execute --txID <64-hex>
//
// --execute requires a separate per-txID authorization. Review pass ≠ broadcast auth.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { NILE } from './gov-core.mjs';
import { BUILD_DIR, createChain, NILE_HOST, root, toEvm } from './chain.mjs';
import { AGENT_BIND, inspectAgentBind } from './agent-bind-core.mjs';
import {
  archiveState,
  assessFirstBindSuccess,
  assessHistoricalBindSuccess,
  bindingAlreadyMatches,
  bindingStateAllowsFirstBind,
  bindSubmitPhase,
  findControllerSet,
  parseSignedBindExport,
  writeJsonAtomic,
} from './agent-bind-submit-core.mjs';
import { plainWalletProblems } from './native-permission-core.mjs';
import { classifyTronBroadcast } from './resource-sponsor-core.mjs';
import { RELAYER_LOCK_HEARTBEAT_MS, acquireRelayerBroadcastLock } from './relayer-broadcast-lock.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { utils: tronUtils } = require('tronweb');

const STATE_FILE = path.join(root, 'cache', 'nile-agent-bind-submit-state.json');
const LOCK_DIR = path.join(root, 'cache', 'nile-agent-bind-submit-lock');
const RESULT_FILE = path.join(root, 'cache', 'nile-agent-bind-result.json');
const REGISTRY_MANIFEST = path.join(root, 'nile-agent-registry-manifest.local.json');
const V11_INSTANCE = path.join(root, 'nile-account-v11-instance.local.json');
const DRAFT_FILE = path.join(root, 'cache', `nile-agent-grant-draft.${AGENT_BIND.owner}.json`);

const REG_IFACE = new ethers.Interface([
  'function controllerOf(address) view returns (address)',
  'function epochOf(address) view returns (uint64)',
  'function setController(address controller)',
  'event ControllerSet(address indexed owner, address indexed controller, uint64 epoch)',
]);
const FAC = new ethers.Interface(['function isAccount(address) view returns (bool)']);
const ACC = new ethers.Interface([
  'function version() view returns (string)',
  'function threshold() view returns (uint64)',
  'function getSigners() view returns (bytes32[],uint8[],uint64[])',
  'function webAuthnPolicy(bytes32) view returns (bytes32,bytes32[])',
]);

const argv = process.argv.slice(2);
let signedPath = null;
let execute = false;
let expectedTxID = null;
let chainOnly = false;
try {
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--signed') {
      signedPath = argv[++i];
      if (!signedPath) throw Error('--signed requires a file path');
    } else if (a === '--txID') {
      expectedTxID = String(argv[++i] ?? '').toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(expectedTxID)) throw Error('--txID must be 64 hex characters');
    } else if (a === '--execute') execute = true;
    else if (a === '--chain-only') chainOnly = true;
    else throw Error('Unknown argument ' + a);
  }
  if (execute && chainOnly) throw Error('--execute cannot combine with --chain-only');
  if (execute && !signedPath) throw Error('--execute requires --signed <file>');
  if (execute && !expectedTxID) throw Error('--execute requires --txID <64-hex> (authorize that specific signed tx only)');
  if (!signedPath && !chainOnly) {
    throw Error('usage: --chain-only | --signed <file> [--execute --txID <64-hex>]');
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

/** Optional TronGrid key from the process environment only — never opens ../tron-policy/.env. */
function optionalTrongridHeaders() {
  const apiKey = process.env.TRONGRID_API_KEY;
  return typeof apiKey === 'string' && apiKey.length > 0 ? { 'TRON-PRO-API-KEY': apiKey } : {};
}

async function waitFinal(chain, txID) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const s = await chain.chainStatus(txID);
      if (s.status === 'SUCCESS' || s.status === 'FAILED') return s;
    } catch {
      /* node busy */
    }
    await sleep(3000);
  }
  return null;
}

async function assertNileRefBlock(chain, tx) {
  const tip = await chain.http('wallet/getnowblock');
  const height = Number(tip.block_header?.raw_data?.number);
  const low = Number.parseInt(tx.raw_data.ref_block_bytes, 16);
  if (!Number.isSafeInteger(height) || !Number.isInteger(low)) throw Error('引用区块无效');
  let n = Math.floor(height / 65536) * 65536 + low;
  if (n > height) n -= 65536;
  const block = await chain.http('wallet/getblockbynum', { num: n });
  if (block.blockID?.slice(16, 32) !== tx.raw_data.ref_block_hash) throw Error('引用区块不属于Nile');
}

async function readBinding(chain) {
  const owner = toEvm(AGENT_BIND.ownerHex41);
  const controllerEvm = String(await chain.view(AGENT_BIND.registryHex41, REG_IFACE, 'controllerOf', [owner])).toLowerCase();
  const epoch = BigInt(await chain.view(AGENT_BIND.registryHex41, REG_IFACE, 'epochOf', [owner]));
  return { controllerEvm, epoch };
}

async function verifyControllerAccount(chain) {
  const controller = toEvm(AGENT_BIND.controllerHex41);
  check('factory.isAccount(controller)', await chain.view(AGENT_BIND.factoryHex41, FAC, 'isAccount', [controller]) === true, AGENT_BIND.controller);
  const version = String(await chain.view(AGENT_BIND.controllerHex41, ACC, 'version'));
  check('controller version contains v1.1', version.includes('v1.1'), version);
  check('controller threshold = 1', BigInt(await chain.view(AGENT_BIND.controllerHex41, ACC, 'threshold')) === 1n);
  const [ids, kinds, weights] = await chain.view(AGENT_BIND.controllerHex41, ACC, 'getSigners');
  check('controller is single primary P256 weight 1',
    ids.length === 1 && kinds.length === 1 && weights.length === 1
    && String(ids[0]).toLowerCase() === AGENT_BIND.signerId
    && Number(kinds[0]) === 2 && BigInt(weights[0]) === 1n,
    String(ids[0]));
  const [rp, origins] = await chain.view(AGENT_BIND.controllerHex41, ACC, 'webAuthnPolicy', [AGENT_BIND.signerId]);
  check('controller WebAuthn rpIdHash = localhost',
    String(rp).toLowerCase() === ethers.sha256(ethers.toUtf8Bytes('localhost')));
  check('controller WebAuthn origin = http://localhost:8792',
    origins.length === 1
    && String(origins[0]).toLowerCase() === ethers.keccak256(ethers.toUtf8Bytes('http://localhost:8792')));
}

async function verifyLivePins(chain) {
  check('node is Nile', (await chain.assertChain()) === NILE.chainId, String(NILE.chainId));
  check('registry runtime hash matches AGENT_BIND pin',
    await chain.runtimeHash(AGENT_BIND.registryHex41) === AGENT_BIND.registryRuntimeHash);
  check('factory runtime hash matches AGENT_BIND pin',
    await chain.runtimeHash(AGENT_BIND.factoryHex41) === AGENT_BIND.factoryRuntimeHash);
  if (fs.existsSync(REGISTRY_MANIFEST)) {
    const m = readJson(REGISTRY_MANIFEST);
    check('local registry manifest hex41 matches pin', m.hex41?.registry === AGENT_BIND.registryHex41);
    check('local registry manifest runtime hash matches pin',
      m.runtimeHashes?.registry === AGENT_BIND.registryRuntimeHash);
  }
  if (fs.existsSync(V11_INSTANCE)) {
    const inst = readJson(V11_INSTANCE);
    check('v11 instance account is the reviewed controller',
      inst.hex41?.account === AGENT_BIND.controllerHex41, AGENT_BIND.controller);
    check('v11 instance has established createTxID',
      typeof inst.provenance?.createTxID === 'string' && inst.provenance.createTxID.length === 64);
  }
  await verifyControllerAccount(chain);
  const problems = plainWalletProblems(await chain.getAccount(AGENT_BIND.ownerHex41), AGENT_BIND.ownerHex41);
  check('A is a plain native owner-key wallet', problems.length === 0, problems.join('; ') || 'ok');
}

async function receiptControllerSet(chain, txID) {
  const info = await chain.http('wallet/gettransactioninfobyid', { value: txID });
  return findControllerSet({
    REG: REG_IFACE,
    logs: info?.log,
    registryHex41: AGENT_BIND.registryHex41,
    ownerEvm: toEvm(AGENT_BIND.ownerHex41),
    controllerEvm: toEvm(AGENT_BIND.controllerHex41),
  });
}

function writeResult({ txID, assessment, discovery, receipt }) {
  const body = {
    kind: 'syncnode-agent-bind-result',
    network: 'nile',
    chainId: NILE.chainId,
    scope: {
      owner: AGENT_BIND.owner,
      registry: AGENT_BIND.registry,
      controller: AGENT_BIND.controller,
      calldataKeccak256: AGENT_BIND.calldataHash,
      feeLimitSun: AGENT_BIND.feeLimitSun,
    },
    binding: {
      controllerOf: AGENT_BIND.controller,
      epochOf: assessment.epochOf,
      eventEpoch: assessment.eventEpoch,
      firstBind: assessment.firstBind,
      txID,
      discovery,
    },
    raceNote: 'LocalAgentRegistry.setController has no atomic require(controllerOf==0); concurrent binds from A can land first. This script re-checks binding immediately before broadcast and requires ControllerSet epoch=1 for first-bind SUCCESS.',
    receipt: receipt
      ? { blockNumber: receipt.blockNumber, energy: receipt.energy, feeSun: receipt.feeSun }
      : null,
    notIncluded: ['grant', 'AGENT_GRANT', 'auto-exec policy enablement'],
    writtenAt: new Date().toISOString(),
    checks,
  };
  writeJsonAtomic(RESULT_FILE, body);
  return body;
}

async function finishFromTx({ chain, txID, discovery, receipt, mode }) {
  const set = await receiptControllerSet(chain, txID);
  check('receipt contains ControllerSet(A, TUXU, …)', set !== null, txID);
  const { controllerEvm, epoch } = await readBinding(chain);
  const controllerMatches = bindingAlreadyMatches({ controllerEvm, epoch });
  const assessment = mode === 'first'
    ? assessFirstBindSuccess({ eventEpoch: set.epoch, onChainEpoch: epoch, controllerMatches })
    : assessHistoricalBindSuccess({ eventEpoch: set.epoch, onChainEpoch: epoch, controllerMatches });
  check(mode === 'first'
    ? 'first-bind SUCCESS: ControllerSet epoch=1 and epochOf(A)=1'
    : 'historical bind: ControllerSet present; live controller still TUXU (eventEpoch and epochOf recorded separately)',
  assessment.ok, assessment.reason ?? `eventEpoch=${set.epoch} epochOf=${epoch}`);
  const result = writeResult({ txID, assessment, discovery, receipt });
  if (fs.existsSync(STATE_FILE)) archiveState(STATE_FILE, 'resolved');
  console.log(`\nBind tx ${txID} ${mode === 'first' ? 'first-bind' : 'historical'} OK. Result: ${path.relative(root, RESULT_FILE)}`);
  console.log(`  controllerOf(A)  ${AGENT_BIND.controller}`);
  console.log(`  eventEpoch       ${result.binding.eventEpoch}`);
  console.log(`  epochOf(A)       ${result.binding.epochOf}`);
  console.log('  grant / auto-exec remain unauthorized.');
  return result;
}

function assertStatePins(state) {
  check('recorded state is for this bind pin and owner',
    state.ownerHex41 === AGENT_BIND.ownerHex41
    && state.registryHex41 === AGENT_BIND.registryHex41
    && state.controllerHex41 === AGENT_BIND.controllerHex41
    && state.calldataKeccak256 === AGENT_BIND.calldataHash
    && state.feeLimitSun === AGENT_BIND.feeLimitSun,
    state.txID);
}

/**
 * Handle an existing state file before any signed-export freshness check. Returns true if the run is finished
 * (resolved / already handled). Throws on failed or still-pending outcomes. Archives and returns false only when
 * the recorded txID is provably dead (rebuild) so a new signed bind may be submitted.
 */
async function resumeRecordedState({ chain, signedExport }) {
  if (!fs.existsSync(STATE_FILE)) return false;
  const state = readJson(STATE_FILE);
  assertStatePins(state);
  const s = await chain.chainStatus(state.txID);
  const { phase, decision } = bindSubmitPhase({ state, status: s.status, nowMs: Date.now() });
  console.log(`note  ${path.relative(root, STATE_FILE)}: ${decision.reason}`);
  if (phase === 'new-submit') {
    console.log(`note  archived as ${path.basename(archiveState(STATE_FILE, 'expired'))}; a new signed bind may be submitted`);
    return false;
  }
  if (decision.action === 'failed') throw Error(`${decision.reason} (${s.revert ?? s.receiptResult ?? ''})`);
  if (decision.action === 'wait') {
    throw Error(`${decision.reason} (signed-export freshness not required for this query; do not resend)`);
  }
  // resolved
  if (signedExport) {
    check('recorded SUCCESS txID matches this signed export (or Registry already shows TUXU)',
      state.txID.toLowerCase() === signedExport.txID || bindingAlreadyMatches(await readBinding(chain)),
      state.txID);
  }
  await finishFromTx({
    chain,
    txID: state.txID,
    discovery: 'txID recorded by this script before broadcast',
    receipt: s,
    mode: 'first',
  });
  console.log('Nothing was broadcast this run.');
  return true;
}

async function underLock({ chain, signedExport, lockAlive }) {
  await verifyLivePins(chain);

  // Resume recorded txID first; signed-export freshness applies only later when submitting a new tx.
  // Covers --chain-only and expired export JSON still querying a pending/unknown txID.
  if (await resumeRecordedState({ chain, signedExport })) return;

  const binding = await readBinding(chain);

  if (bindingAlreadyMatches(binding)) {
    console.log('note  Registry already has controllerOf(A)=TUXU with epoch≥1; will not resubmit (epoch would bump)');
    let knownTxID = null;
    if (fs.existsSync(RESULT_FILE)) {
      const prev = readJson(RESULT_FILE);
      if (typeof prev?.binding?.txID === 'string') knownTxID = prev.binding.txID.toLowerCase();
    }
    if (knownTxID) {
      await finishFromTx({
        chain,
        txID: knownTxID,
        discovery: 'already bound; re-verified from recorded result txID',
        receipt: null,
        mode: 'historical',
      });
    } else {
      console.log(`  controllerOf  ${AGENT_BIND.controller}`);
      console.log(`  epochOf       ${binding.epoch}`);
      console.log('  no recorded bind txID to re-verify ControllerSet; nothing was broadcast.');
    }
    return;
  }

  check('controllerOf(A)=0 and epochOf(A)=0 (first bind)',
    bindingStateAllowsFirstBind(binding),
    `controller=${binding.controllerEvm} epoch=${binding.epoch}`);

  if (!signedExport) {
    // --chain-only with no pending state
    if (fs.existsSync(DRAFT_FILE)) {
      const draft = readJson(DRAFT_FILE);
      check('grant draft step1Bind calldata matches AGENT_BIND',
        draft.step1Bind?.calldataKeccak256 === AGENT_BIND.calldataHash
        && draft.step1Bind?.data === AGENT_BIND.calldata
        && draft.step1Bind?.feeLimit?.sun === AGENT_BIND.feeLimitSun
        && draft.step1Bind?.callValue === 0);
    }
    const sim = await chain.simulate(
      AGENT_BIND.ownerHex41,
      AGENT_BIND.registryHex41,
      REG_IFACE,
      'setController',
      [toEvm(AGENT_BIND.controllerHex41)],
    );
    check('setController still simulates from A', sim.ok, sim.ok ? `energy ${sim.energy}` : sim.reason);
    console.log('\nChain-only preflight PASS. Nothing was sent.');
    console.log('  Provide a page-exported signed JSON via --signed for full preflight.');
    console.log('  Broadcast still requires --execute --txID <that-txID> under separate authorization.');
    console.log('  grant / real-A auto-exec stay unauthorized.');
    return;
  }

  const { signedTransaction: signed, txID } = signedExport;
  if (expectedTxID) {
    check('--txID matches signed export', txID === expectedTxID, txID);
  }

  // Freshness only when preparing to preflight/send a new submission (state already handled above).
  inspectAgentBind(ethers, signed, {
    now: Date.now(),
    signed: true,
    txCheck: tronUtils.transaction.txCheck,
    scope: AGENT_BIND,
  });
  check('inspectAgentBind accepted signed A bind (still within signing window)', true, txID);
  await assertNileRefBlock(chain, signed);
  check('signed tx references a Nile block', true);

  const sim = await chain.simulate(
    AGENT_BIND.ownerHex41,
    AGENT_BIND.registryHex41,
    REG_IFACE,
    'setController',
    [toEvm(AGENT_BIND.controllerHex41)],
  );
  check('setController still simulates from A', sim.ok, sim.ok ? `energy ${sim.energy}` : sim.reason);
  const energyFee = await chain.chainParameter('getEnergyFee');
  const simBurnSun = Number(sim.energy) * Number(energyFee);
  check('hard fee_limit covers simulated burn with margin',
    AGENT_BIND.feeLimitSun >= simBurnSun * 1.5,
    `fee_limit ${AGENT_BIND.feeLimitSun / 1e6} TRX vs sim ${(simBurnSun / 1e6).toFixed(2)} TRX`);
  const balanceTrx = Number((await chain.getAccount(AGENT_BIND.ownerHex41))?.balance ?? 0) / 1e6;
  check('A balance covers hard fee_limit', balanceTrx * 1e6 >= AGENT_BIND.feeLimitSun, `${balanceTrx} TRX`);

  if (!execute) {
    console.log('\nPreflight PASS. Nothing was sent.');
    console.log(`  signed txID  ${txID}`);
    console.log('  Re-run with --execute --txID <this-txID> only after separate explicit authorization for this bind.');
    console.log('  grant / real-A auto-exec stay unauthorized.');
    return;
  }

  check('execute authorization targets this exact txID', txID === expectedTxID, expectedTxID);
  const bindingAgain = await readBinding(chain);
  check('pre-broadcast re-check: controllerOf(A)=0 and epochOf(A)=0',
    bindingStateAllowsFirstBind(bindingAgain),
    `controller=${bindingAgain.controllerEvm} epoch=${bindingAgain.epoch}`);
  if (!lockAlive()) throw Error('bind lock no longer held by this process; not sent');
  if (fs.existsSync(STATE_FILE)) throw Error(`${path.basename(STATE_FILE)} appeared while checking; not sent`);

  const state = {
    ownerHex41: AGENT_BIND.ownerHex41,
    registryHex41: AGENT_BIND.registryHex41,
    controllerHex41: AGENT_BIND.controllerHex41,
    calldataKeccak256: AGENT_BIND.calldataHash,
    feeLimitSun: AGENT_BIND.feeLimitSun,
    txID,
    expiration: signed.raw_data.expiration,
    source: signedExport.source,
    recordedAt: new Date().toISOString(),
  };
  writeJsonAtomic(STATE_FILE, state); // fsync before rename; throws → no broadcast
  const response = await chain.broadcastOnce(signed);
  const classified = classifyTronBroadcast(response);
  writeJsonAtomic(STATE_FILE, { ...state, broadcast: { ...classified, response, at: new Date().toISOString() } });
  if (classified.state === 'REJECTED') {
    throw Error(`node refused the bind (${classified.message}); txID ${txID} kept in ${path.basename(STATE_FILE)} — a new one is built only after it expires NOT_FOUND`);
  }
  console.log(classified.state === 'SUBMITTED'
    ? `sent  ${txID}`
    : `note  broadcast outcome unknown (${classified.message}); querying the chain for ${txID}, not resending`);

  const r = await waitFinal(chain, txID);
  if (!r) throw Error(`outcome of ${txID} unknown after 2 minutes; txID kept, query the chain, do not resend`);
  if (r.status === 'FAILED') throw Error(`bind ${txID} FAILED (${r.revert ?? r.receiptResult ?? ''}); txID kept, not retrying`);
  await finishFromTx({ chain, txID, discovery: 'broadcast by this script', receipt: r, mode: 'first' });
}

async function main() {
  // Hard refuse any accidental private-key / .env wiring in this process path.
  check('submitter does not accept private-key argv', !argv.some((a) => /private|secret|keyfile|\.env/i.test(a)));

  let signedExport = null;
  if (signedPath) {
    check('signed export file exists', fs.existsSync(signedPath), signedPath);
    signedExport = parseSignedBindExport(readJson(signedPath));
    check('parsed signed bind export', true, `${signedExport.exportShape} ${signedExport.txID}`);
  }

  const headers = optionalTrongridHeaders();
  const registryArt = readJson(path.join(BUILD_DIR, 'LocalAgentRegistry.json'));
  const errors = new ethers.Interface(
    [...REG_IFACE.fragments, ...registryArt.abi].filter((f) => f.type === 'error'),
  );
  const chain = createChain({
    host: NILE_HOST,
    expectedChainId: NILE.chainId,
    headers,
    errors,
  });

  // Lock keyed by A (the fee payer / signed owner), not by R — this path never uses R.
  const lock = acquireRelayerBroadcastLock({
    dir: LOCK_DIR,
    relayerBase58: AGENT_BIND.owner,
    instance: 'nile-agent-bind-submit',
    port: null,
  });
  check('exclusive bind lock acquired before reading state', true, path.relative(root, lock.file));
  let lost = false;
  const timer = setInterval(() => {
    if (!lock.heartbeat()) lost = true;
  }, RELAYER_LOCK_HEARTBEAT_MS);
  timer.unref();
  try {
    await underLock({
      chain,
      signedExport,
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
