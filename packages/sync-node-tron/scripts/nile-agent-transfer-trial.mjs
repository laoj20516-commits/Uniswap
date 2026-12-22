// One controlled trial transfer inside LocalAgentRegistry grant #1:
//   A (TCbZ6…) → Nile USDT.transfer(B TXX5…, 1 USDT), owner permission 0, hard fee_limit 50 TRX.
// The signature comes only from the Local Wallet Agent `signTransfer` (registry-gated, per-transaction human
// confirmation in the agent window). Auto policy / autoSignTransfer are never used. This script never loads a
// private key and never signs; broadcasting an already-signed TriggerSmartContract needs no key.
//
// Exactly-once rules (same contract as nile-agent-bind-submit):
//   - exclusive lock (PID + heartbeat) keyed by A before reading the state file;
//   - recorded state is resolved before any freshness check; unknown / pending outcomes are queried, never resent;
//   - txID written through writeJsonAtomic (temp → fsync → rename) before broadcast; fsync failure aborts;
//   - authorizationStatus re-checked immediately before broadcast;
//   - one trial only: an existing SUCCESS result refuses --prepare and --execute.
//
//   node scripts/nile-agent-transfer-trial.mjs --prepare                       (read-only checks + unsigned tx)
//   node scripts/nile-agent-transfer-trial.mjs --signed <file>                 (preflight, nothing sent)
//   node scripts/nile-agent-transfer-trial.mjs --signed <file> --execute --txID <64-hex>
//   node scripts/nile-agent-transfer-trial.mjs --chain-only                    (query / resume recorded txID)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { NILE } from './gov-core.mjs';
import { createChain, NILE_HOST, root, toEvm } from './chain.mjs';
import {
  AGENT_TRANSFER_TRIAL as T,
  archiveState,
  grantProblems,
  parseSignedTransferExport,
  trialSubmitPhase,
  trialTransferProblems,
  writeJsonAtomic,
} from './agent-transfer-trial-core.mjs';
import { AGENT_REGISTRY_ABI } from './local-agent-registry.mjs';
import { inspectAgentTransfer } from './local-wallet-agent-signing.mjs';
import { plainWalletProblems, usdtTransferCalldata, verifyNativeTransferTransaction } from './native-permission-core.mjs';
import { classifyTronBroadcast } from './resource-sponsor-core.mjs';
import { RELAYER_LOCK_HEARTBEAT_MS, acquireRelayerBroadcastLock } from './relayer-broadcast-lock.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

const UNSIGNED_FILE = path.join(root, 'cache', 'nile-agent-transfer-trial-unsigned.json');
const STATE_FILE = path.join(root, 'cache', 'nile-agent-transfer-trial-state.json');
const RESULT_FILE = path.join(root, 'cache', 'nile-agent-transfer-trial-result.json');
const LOCK_DIR = path.join(root, 'cache', 'nile-agent-transfer-trial-lock');

const REG = new ethers.Interface(AGENT_REGISTRY_ABI);
const ERC20 = new ethers.Interface(['function balanceOf(address) view returns (uint256)', 'function transfer(address,uint256) returns (bool)']);

const argv = process.argv.slice(2);
let prepare = false;
let signedPath = null;
let execute = false;
let expectedTxID = null;
let chainOnly = false;
try {
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--prepare') prepare = true;
    else if (a === '--signed') {
      signedPath = argv[++i];
      if (!signedPath) throw Error('--signed requires a file path');
    } else if (a === '--txID') {
      expectedTxID = String(argv[++i] ?? '').toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(expectedTxID)) throw Error('--txID must be 64 hex characters');
    } else if (a === '--execute') execute = true;
    else if (a === '--chain-only') chainOnly = true;
    else throw Error('Unknown argument ' + a);
  }
  if ([prepare, Boolean(signedPath), chainOnly].filter(Boolean).length !== 1) {
    throw Error('usage: --prepare | --chain-only | --signed <file> [--execute --txID <64-hex>]');
  }
  if (execute && !signedPath) throw Error('--execute requires --signed <file>');
  if (execute && !expectedTxID) throw Error('--execute requires --txID <64-hex> (authorize that specific signed tx only)');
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
const usdt = (v) => ethers.formatUnits(v, 6);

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
  return Math.floor(Number(tip.block_header.raw_data.timestamp) / 1000);
}

async function readAuthorization(chain) {
  const owner = toEvm(T.ownerHex41);
  const grant = await chain.view(T.registryHex41, REG, 'getGrant', [T.grantId]);
  const controllerOfEvm = String(await chain.view(T.registryHex41, REG, 'controllerOf', [owner]));
  const epochOf = BigInt(await chain.view(T.registryHex41, REG, 'epochOf', [owner]));
  const status = await chain.view(T.registryHex41, REG, 'authorizationStatus',
    [T.grantId, owner, T.agentId, toEvm(T.tokenHex41), toEvm(T.recipientHex41), T.amount]);
  return { grant, controllerOfEvm, epochOf, status };
}

async function balances(chain) {
  const of = async (hex41) => BigInt(await chain.view(T.tokenHex41, ERC20, 'balanceOf', [toEvm(hex41)]));
  return {
    aUsdt: await of(T.ownerHex41),
    bUsdt: await of(T.recipientHex41),
    aTrxSun: BigInt((await chain.getAccount(T.ownerHex41))?.balance ?? 0),
  };
}

async function verifyLive(chain) {
  check('node is Nile', (await chain.assertChain()) === NILE.chainId, String(NILE.chainId));
  check('registry runtime hash matches pin', await chain.runtimeHash(T.registryHex41) === T.registryRuntimeHash);
  const wallet = plainWalletProblems(await chain.getAccount(T.ownerHex41), T.ownerHex41);
  check('A is a plain native owner-key wallet', wallet.length === 0, wallet.join('; ') || 'ok');
  const tip = await chain.http('wallet/getnowblock');
  const nowSec = Math.floor(Number(tip.block_header?.raw_data?.timestamp) / 1000);
  const auth = await readAuthorization(chain);
  const problems = grantProblems({ ...auth, nowSec });
  check(`grant #${T.grantId} covers A → B ${usdt(T.amount)} USDT (authorizationStatus OK)`, problems.length === 0,
    problems.join('; ') || `epoch ${auth.epochOf}, notAfter ${new Date(Number(auth.grant.notAfter) * 1000).toISOString()}`);
  const bal = await balances(chain);
  check('A USDT balance covers the trial amount', bal.aUsdt >= T.amount, `${usdt(bal.aUsdt)} USDT`);
  check('A TRX balance covers hard fee_limit', bal.aTrxSun >= BigInt(T.feeLimitSun), `${ethers.formatUnits(bal.aTrxSun, 6)} TRX`);
  const sim = await chain.simulate(T.ownerHex41, T.tokenHex41, ERC20, 'transfer', [toEvm(T.recipientHex41), T.amount]);
  check('USDT.transfer(B, amount) simulates from A', sim.ok, sim.ok ? `energy ${sim.energy}` : sim.reason);
  const simBurnSun = Number(sim.energy) * Number(await chain.chainParameter('getEnergyFee'));
  check('hard fee_limit covers simulated burn with margin', T.feeLimitSun >= simBurnSun * 1.5,
    `fee_limit ${T.feeLimitSun / 1e6} TRX vs sim ${(simBurnSun / 1e6).toFixed(2)} TRX`);
  return bal;
}

function refuseIfTrialDone() {
  if (!fs.existsSync(RESULT_FILE)) return;
  const prev = readJson(RESULT_FILE);
  if (prev?.status === 'SUCCESS') {
    throw Error(`trial already succeeded (txID ${prev.txID}); one trial only — see ${path.relative(root, RESULT_FILE)}`);
  }
}

function writeResult({ txID, receipt, before, after, discovery }) {
  const body = {
    kind: 'syncnode-agent-transfer-trial-result',
    status: 'SUCCESS',
    network: 'nile',
    chainId: NILE.chainId,
    txID,
    discovery,
    scope: {
      owner: T.owner,
      registry: T.registryHex41,
      grantId: String(T.grantId),
      agentId: T.agentId,
      tokenHex41: T.tokenHex41,
      recipient: T.recipient,
      amount: T.amount.toString(),
      feeLimitSun: T.feeLimitSun,
      signer: 'Local Wallet Agent signTransfer (per-transaction confirmation)',
    },
    receipt: receipt ? { blockNumber: receipt.blockNumber, energy: receipt.energy, feeSun: receipt.feeSun } : null,
    balances: before && after ? {
      aUsdtBefore: before.aUsdt.toString(),
      aUsdtAfter: after.aUsdt.toString(),
      bUsdtBefore: before.bUsdt.toString(),
      bUsdtAfter: after.bUsdt.toString(),
      aTrxSunBefore: before.aTrxSun.toString(),
      aTrxSunAfter: after.aTrxSun.toString(),
    } : null,
    notIncluded: ['auto-exec policy enablement', 'autoSignTransfer', 'DPAPI auto-unlock'],
    writtenAt: new Date().toISOString(),
    checks,
  };
  writeJsonAtomic(RESULT_FILE, body);
  return body;
}

async function finishFromTx({ chain, txID, receipt, before, discovery }) {
  const tx = await chain.http('wallet/gettransactionbyid', { value: txID });
  const info = await chain.http('wallet/gettransactioninfobyid', { value: txID });
  const mismatch = verifyNativeTransferTransaction(ethers, tx, info, {
    txID,
    ownerHex41: T.ownerHex41,
    tokenHex41: T.tokenHex41,
    toHex41: T.recipientHex41,
    amount: T.amount,
    permissionId: 0,
    ownerSigned: true,
    feeLimit: T.feeLimitSun,
  });
  check('confirmed tx body + SUCCESS + exactly one Transfer(A, B, amount)', mismatch === null, mismatch ?? txID);
  const after = await balances(chain);
  if (before) {
    check('B USDT increased by the trial amount', after.bUsdt - before.bUsdt === T.amount,
      `${usdt(before.bUsdt)} → ${usdt(after.bUsdt)}`);
    check('A USDT decreased by the trial amount', before.aUsdt - after.aUsdt === T.amount,
      `${usdt(before.aUsdt)} → ${usdt(after.aUsdt)}`);
  }
  const result = writeResult({ txID, receipt, before, after, discovery });
  if (fs.existsSync(STATE_FILE)) archiveState(STATE_FILE, 'resolved');
  console.log(`\nTrial transfer ${txID} SUCCESS. Result: ${path.relative(root, RESULT_FILE)}`);
  if (result.receipt) console.log(`  block ${result.receipt.blockNumber}, energy ${result.receipt.energy}, fee ${Number(result.receipt.feeSun ?? 0) / 1e6} TRX`);
  console.log(`  A USDT ${usdt(after.aUsdt)}   B USDT ${usdt(after.bUsdt)}   A TRX ${ethers.formatUnits(after.aTrxSun, 6)}`);
  console.log('  auto policy / autoSignTransfer remain OFF.');
}

function assertStatePins(state) {
  check('recorded state is for this trial scope',
    state.ownerHex41 === T.ownerHex41 && state.tokenHex41 === T.tokenHex41 && state.recipientHex41 === T.recipientHex41
    && state.amount === T.amount.toString() && state.grantId === String(T.grantId) && state.feeLimitSun === T.feeLimitSun,
    state.txID);
}

/** True = run finished (resolved). Throws on failed / pending. False only after a provably dead txID was archived. */
async function resumeRecordedState(chain) {
  if (!fs.existsSync(STATE_FILE)) return false;
  const state = readJson(STATE_FILE);
  assertStatePins(state);
  const s = await chain.chainStatus(state.txID);
  const { phase, decision } = trialSubmitPhase({ state, status: s.status, nowMs: Date.now() });
  console.log(`note  ${path.relative(root, STATE_FILE)}: ${decision.reason}`);
  if (phase === 'new-submit') {
    console.log(`note  archived as ${path.basename(archiveState(STATE_FILE, 'expired'))}; a new trial may be prepared`);
    return false;
  }
  if (decision.action === 'failed') throw Error(`${decision.reason} (${s.revert ?? s.receiptResult ?? ''}); txID kept, not retrying`);
  if (decision.action === 'wait') throw Error(`${decision.reason} (query only; do not resend)`);
  await finishFromTx({ chain, txID: state.txID, receipt: s, before: null, discovery: 'txID recorded by this script before broadcast' });
  console.log('Nothing was broadcast this run.');
  return true;
}

async function runPrepare(chain) {
  if (fs.existsSync(STATE_FILE)) throw Error(`${path.basename(STATE_FILE)} exists; run --chain-only first`);
  await verifyLive(chain);
  const data = usdtTransferCalldata({ toHex41: T.recipientHex41, amount: T.amount });
  const tx = await chain.buildTrigger({ ownerHex41: T.ownerHex41, targetHex41: T.tokenHex41, data, feeLimit: T.feeLimitSun, windowMs: T.signingWindowMs });
  const summary = inspectAgentTransfer(tx, T.ownerHex41, { now: Date.now() });
  check('Local Wallet Agent inspectAgentTransfer accepts the unsigned tx', summary.txID === tx.txID,
    `${summary.amount} ${summary.symbol} → ${summary.to}, fee_limit ${summary.feeLimitTrx} TRX`);
  writeJsonAtomic(UNSIGNED_FILE, {
    kind: 'syncnode-agent-transfer-trial-unsigned',
    builtAt: new Date().toISOString(),
    txID: tx.txID,
    expiresAt: new Date(tx.raw_data.expiration).toISOString(),
    transaction: tx,
  });
  console.log(`\nUnsigned trial tx ready: ${path.relative(root, UNSIGNED_FILE)}`);
  console.log(`  txID       ${tx.txID}`);
  console.log(`  expires    ${new Date(tx.raw_data.expiration).toISOString()} (sign in the agent window before then)`);
  console.log('  Nothing was signed or sent.');
}

async function runSubmit({ chain, signedExport, lockAlive }) {
  if (await resumeRecordedState(chain)) return;
  refuseIfTrialDone();
  check('prepared unsigned tx exists', fs.existsSync(UNSIGNED_FILE), path.relative(root, UNSIGNED_FILE));
  const unsigned = readJson(UNSIGNED_FILE).transaction;
  const { signedTransaction: signed, txID } = signedExport;
  check('signed txID matches the prepared unsigned tx', txID === unsigned.txID, txID);
  const problems = trialTransferProblems(ethers, { unsigned, signed, nowMs: Date.now() });
  check('signed tx = prepared tx + one signature from A, inside trial scope, not expired', problems.length === 0, problems.join('; ') || txID);
  await assertNileRefBlock(chain, signed);
  check('signed tx references a Nile block', true);
  const before = await verifyLive(chain);

  if (!execute) {
    console.log('\nPreflight PASS. Nothing was sent.');
    console.log(`  signed txID  ${txID}`);
    console.log(`  expires      ${new Date(Number(signed.raw_data.expiration)).toISOString()}`);
    console.log('  Re-run with --execute --txID <this-txID> only under explicit authorization for this transfer.');
    return;
  }

  check('execute authorization targets this exact txID', txID === expectedTxID, expectedTxID);
  const tip = await chain.http('wallet/getnowblock');
  const again = grantProblems({ ...(await readAuthorization(chain)), nowSec: Math.floor(Number(tip.block_header?.raw_data?.timestamp) / 1000) });
  check('pre-broadcast re-check: grant still authorizes this transfer', again.length === 0, again.join('; ') || 'OK');
  check('signed tx still inside its expiration', Number(signed.raw_data.expiration) - Date.now() > T.minRemainingMs);
  if (!lockAlive()) throw Error('trial lock no longer held by this process; not sent');
  if (fs.existsSync(STATE_FILE)) throw Error(`${path.basename(STATE_FILE)} appeared while checking; not sent`);

  const state = {
    ownerHex41: T.ownerHex41,
    tokenHex41: T.tokenHex41,
    recipientHex41: T.recipientHex41,
    amount: T.amount.toString(),
    grantId: String(T.grantId),
    feeLimitSun: T.feeLimitSun,
    txID,
    expiration: signed.raw_data.expiration,
    recordedAt: new Date().toISOString(),
  };
  writeJsonAtomic(STATE_FILE, state); // fsync before rename; throws → no broadcast
  const response = await chain.broadcastOnce(signed);
  const classified = classifyTronBroadcast(response);
  writeJsonAtomic(STATE_FILE, { ...state, broadcast: { ...classified, response, at: new Date().toISOString() } });
  if (classified.state === 'REJECTED') {
    throw Error(`node refused the transfer (${classified.message}); txID ${txID} kept in ${path.basename(STATE_FILE)} — a new one only after it expires NOT_FOUND`);
  }
  console.log(classified.state === 'SUBMITTED'
    ? `sent  ${txID}`
    : `note  broadcast outcome unknown (${classified.message}); querying the chain for ${txID}, not resending`);
  const r = await waitFinal(chain, txID);
  if (!r) throw Error(`outcome of ${txID} unknown after 2 minutes; txID kept, query with --chain-only, do not resend`);
  if (r.status === 'FAILED') throw Error(`transfer ${txID} FAILED (${r.revert ?? r.receiptResult ?? ''}); txID kept, not retrying`);
  await finishFromTx({ chain, txID, receipt: r, before, discovery: 'broadcast by this script' });
}

async function main() {
  check('script does not accept private-key argv', !argv.some((a) => /private|secret|keyfile|\.env/i.test(a)));
  let signedExport = null;
  if (signedPath) {
    check('signed export file exists', fs.existsSync(signedPath), signedPath);
    signedExport = parseSignedTransferExport(readJson(signedPath));
    check('parsed signed transfer export', true, `${signedExport.exportShape} ${signedExport.txID}`);
  }
  const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers: optionalTrongridHeaders() });

  const lock = acquireRelayerBroadcastLock({ dir: LOCK_DIR, relayerBase58: T.owner, instance: 'nile-agent-transfer-trial', port: null });
  check('exclusive trial lock acquired before reading state', true, path.relative(root, lock.file));
  let lost = false;
  const timer = setInterval(() => {
    if (!lock.heartbeat()) lost = true;
  }, RELAYER_LOCK_HEARTBEAT_MS);
  timer.unref();
  try {
    if (chainOnly) {
      if (!(await resumeRecordedState(chain))) {
        if (fs.existsSync(RESULT_FILE)) console.log(`note  ${path.relative(root, RESULT_FILE)}: status ${readJson(RESULT_FILE).status}, txID ${readJson(RESULT_FILE).txID}`);
        else console.log('note  no recorded trial txID; nothing was broadcast.');
      }
    } else if (prepare) {
      refuseIfTrialDone();
      await runPrepare(chain);
    } else {
      await runSubmit({ chain, signedExport, lockAlive: () => !lost && lock.heartbeat() });
    }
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
