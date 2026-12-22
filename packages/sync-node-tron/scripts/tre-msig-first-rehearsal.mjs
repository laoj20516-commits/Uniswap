// Rehearses the msig-first deployment on a fresh local TRE: SyncNodeMultisig is deployed before the
// Timelock and holds its roles from the start, so create → upgrade-v2 → upgrade-v3 → create-node-2, fund
// transfers, Timelock cancels and an owner replacement (C → D) all run as single-signature
// TriggerSmartContract calls from the signers. No account permission update is built or sent; the run
// ends by scanning every block for one. Wallet
// signatures use tronweb sign on TRE throwaway keys (same signed shape TronLink returns). Loopback only.
//
//   node scripts/tre-msig-first-rehearsal.mjs [--host http://127.0.0.1:9090] [--delay 60]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { PUBLIC_CHAIN_IDS, assertLoopbackHost, chainIdFromGenesisBlockId, parseTreAccounts } from './tre-core.mjs';
import { MSIG_FIRST_MODE, governanceCalldata } from './gov-core.mjs';
import { MSIG_FIRST_ACTIONS, multisigCalldata, multisigOperation } from './msig-core.mjs';
import { createChain, errorInterface, loadArtifacts, root, toEvm } from './chain.mjs';
import { deployGovernedStack, deployMultisig, parseGovConfig } from './gov-deploy.mjs';
import { createGovService } from './gov-service.mjs';

const require = createRequire(import.meta.url);
const { TronWeb } = require('tronweb');
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const argv = process.argv.slice(2);
const opt = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
let host;
let delay;
try {
  for (let i = 0; i < argv.length; i += 1) if (!['--host', '--delay'].includes(argv[i]) || argv[i + 1] === undefined) throw Error('Unknown argument ' + argv[i]); else i += 1;
  host = assertLoopbackHost(opt('--host', 'http://127.0.0.1:9090'));
  delay = Number(opt('--delay', '60'));
  if (!Number.isInteger(delay) || delay < 60 || delay > 3600) throw Error('--delay must be 60..3600 seconds');
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}

const cache = path.join(root, 'cache', 'tre-msig-first');
const files = {
  state: path.join(cache, 'deploy-state.json'),
  manifest: path.join(cache, 'manifest.json'),
  pending: path.join(cache, 'pending.json'),
  log: path.join(cache, 'gov-log.jsonl'),
  report: path.join(cache, 'report.json'),
};
const FEE_LIMIT = 1_000_000_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const report = { startedAt: new Date().toISOString(), host, mode: MSIG_FIRST_MODE, checks: [], energy: {} };

function check(name, pass, detail = null) {
  report.checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
}
async function rejects(name, fn, pattern) {
  try {
    await fn();
  } catch (e) {
    const msg = e?.message ?? String(e);
    return check(name, pattern.test(msg), msg.slice(0, 160));
  }
  return check(name, false, 'did not throw');
}

const plainHttp = async (p, body) => (await fetch(`${host}/${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })).json();
const genesis = await plainHttp('wallet/getblockbynum', { num: 0 });
const chainId = chainIdFromGenesisBlockId(genesis?.blockID);
if (!chainId || PUBLIC_CHAIN_IDS[chainId]) {
  console.error(`REFUSED: chain id ${chainId} is not a private TRE chain`);
  process.exit(2);
}
const artifacts = loadArtifacts();
const chain = createChain({ host, expectedChainId: chainId, errors: errorInterface(artifacts) });
const tw = new TronWeb({ fullHost: host });

const accounts = parseTreAccounts(await (await fetch(`${host}/admin/accounts-json`)).json(), (k) => TronWeb.address.fromPrivateKey(k));
if (!accounts || accounts.length < 7) throw Error('TRE must expose at least 7 test accounts');
const [deployerAcc, aAcc, bAcc, cAcc, ownerAcc, outsiderAcc, dAcc] = accounts.map((a) => ({ ...a, ...normalizeTronAddress(a.address) }));
const NAMES = new Map([[deployerAcc, 'deployer'], [aAcc, 'A'], [bAcc, 'B'], [cAcc, 'C'], [ownerAcc, 'node owner'], [outsiderAcc, 'outsider'], [dAcc, 'D']].map(([acc, n]) => [acc.hex41, n]));
const name = (acc) => NAMES.get(acc.hex41);

fs.rmSync(cache, { recursive: true, force: true });
const configJson = { mode: MSIG_FIRST_MODE, network: 'tre', signers: [aAcc.base58, bAcc.base58, cAcc.base58], threshold: 2, nodeOwner: ownerAcc.base58, timelockDelaySeconds: delay };
const config = parseGovConfig(configJson);
const makeService = (cfg) => createGovService({ chain, config: cfg, artifacts, manifestFile: files.manifest, pendingFile: files.pending, logFile: files.log, broadcastEnabled: true, feeLimit: FEE_LIMIT });
// Replaced after the owner replacement, the way an operator restarts the service with the updated config.
let service = makeService(config);
const T = artifacts.TimelockController.iface;

const walletSign = (acc, tx) => tw.trx.sign(structuredClone(tx), acc.privateKey);

async function waitFinal(txID) {
  for (let i = 0; i < 40; i += 1) {
    await sleep(3000);
    const s = await service.receipt(txID);
    if (s.status === 'SUCCESS' || s.status === 'FAILED') return s;
  }
  throw Error('outcome unknown for ' + txID + '; check the chain, do not resend');
}

/** Broadcasts a transaction outside the service (fixtures, deposits, raw proposals). */
async function sendDirect(acc, tx) {
  await chain.broadcastOnce(await walletSign(acc, tx));
  for (let i = 0; i < 20; i += 1) {
    const s = await chain.chainStatus(tx.txID);
    if (s.status === 'SUCCESS' || s.status === 'FAILED') return s;
    await sleep(3000);
  }
  throw Error('outcome unknown for ' + tx.txID + '; check the chain, do not resend');
}

async function mineUntil(etaSeconds) {
  const deadline = Date.now() + (delay + 120) * 1000;
  for (;;) {
    const b = await chain.latestBlock();
    if (b.timestampMs / 1000 >= etaSeconds) return b;
    if (Date.now() > deadline) throw Error('block time never reached ETA');
    await sleep(3000);
    const r = await plainHttp('tre', { jsonrpc: '2.0', id: 1, method: 'tre_mine', params: [] });
    if (r?.error) throw Error('tre_mine failed: ' + r.error.message);
  }
}

/** One signer's multisig call through the service: owner permission, one signature, sent once. */
async function msigStep(acc, body, label) {
  const built = await service.buildMultisig({ signer: acc.base58, ...body });
  const c = built.tx.raw_data.contract[0];
  check(`${label}: ${name(acc)} sends a TriggerSmartContract under its own owner permission`, c.type === 'TriggerSmartContract' && (c.Permission_id ?? 0) === 0);
  const p = await service.submitSignature({ txID: built.tx.txID, signed: await walletSign(acc, built.tx) });
  if (!p.weight.enough || p.approved.length !== 1) throw Error(`${label}: single signature not enough`);
  await service.broadcast({ txID: built.tx.txID });
  const r = await waitFinal(built.tx.txID);
  check(`${label}: SUCCESS`, r.status === 'SUCCESS', `energy ${r.energy}`);
  report.energy[label] = r.energy;
  return { ...r, built };
}

const nextProposalId = async () => (await service.state()).multisig.proposals.length;

/** Proposal → confirmation → execution, rotating the signers so each of A / B / C takes every role. */
async function runProposal(action, phase, [proposer, confirmer, executor]) {
  const id = await nextProposalId();
  await msigStep(proposer, { step: 'submit', action, phase }, `${name(proposer)} submits ${action}/${phase} (#${id})`);
  await msigStep(confirmer, { step: 'confirm', proposalId: id }, `${name(confirmer)} confirms #${id}`);
  await msigStep(executor, { step: 'execute', proposalId: id }, `${name(executor)} executes #${id} (Timelock ${phase}Batch)`);
  return id;
}

const isDefaultPermission = (account, hex41) => {
  const own = (p) => (p?.keys ?? []).length === 1 && String(p.keys[0].address).toLowerCase() === hex41;
  return !account?.owner_permission || (own(account.owner_permission) && (account.active_permission ?? []).every(own));
};

const SPENDER_AFTER = { create: ['DataNode', 1], 'upgrade-v2': ['SyncEngineV2', 2], 'upgrade-v3': ['SyncEngineV3', 3] };
function checkSpender(action, s) {
  const [impl, init] = SPENDER_AFTER[action];
  check(`${action}: node 1 at the predicted address runs ${impl} (initialized ${init}), owner/ops = node owner`,
    s.exists && s.implementation === impl && s.initializedVersion === init && s.ownerIsNodeOwner && s.opsIsNodeOwner, `${s.address} ${s.version}`);
}

const roleAccounts = [deployerAcc, aAcc, bAcc, cAcc, ownerAcc, outsiderAcc, dAcc];
const S = artifacts.SyncNodeMultisig.iface;
const opStateOf = async (m, id) => ['Unset', 'Waiting', 'Ready', 'Done'][Number(await chain.view(m.hex41.timelock, T, 'getOperationState', [id]))];
const ownerSet = (list) => JSON.stringify([...list].sort());
try {
  const startBlock = (await chain.latestBlock()).number;
  report.startBlock = startBlock;

  console.log('[0] fresh TRE and the Permit2 fixture');
  for (const acc of roleAccounts) check(`${name(acc)} has default (single-key) permissions`, isDefaultPermission(await chain.getAccount(acc.hex41), acc.hex41));
  const permit2Art = JSON.parse(fs.readFileSync(path.join(root, 'test/fixtures/Permit2.evm.json'), 'utf8'));
  const permit2 = await sendDirect(deployerAcc, await chain.buildDeploy({ ownerHex41: deployerAcc.hex41, name: 'Permit2', abi: permit2Art.abi, bytecode: permit2Art.bytecode.object.replace(/^0x/, ''), parameter: '', feeLimit: FEE_LIMIT }));
  const permit2Hex41 = permit2.contractHex41;
  check('Permit2 fixture deployed', permit2.status === 'SUCCESS' && !!permit2Hex41 && !!(await chain.runtimeHash(permit2Hex41)));

  console.log('\n[1] msig-first config: no governance account, nothing for a native permission flow to do');
  await rejects('a msig-first config naming a governance account is refused', async () => parseGovConfig({ mode: MSIG_FIRST_MODE, network: 'tre', governance: outsiderAcc.base58, signers: config.signers.map((s) => s.base58), threshold: 2, nodeOwner: ownerAcc.base58, timelockDelaySeconds: delay }), /omit it in msig-first/);
  await rejects('service builds no permission update', () => service.buildPermission(), /msig-first deployment/);
  await rejects('service builds no governance-account transaction', () => service.buildGovernance('create', 'schedule'), /msig-first deployment/);
  await rejects('multisig build refused before deployment', () => service.buildMultisig({ signer: aAcc.base58, step: 'submit', action: 'create', phase: 'schedule' }), /No deployment manifest/);

  console.log('\n[2] Deployer: implementations, multisig, Timelock (roles → multisig), Factory, hand-over');
  const deployer = { hex41: deployerAcc.hex41, base58: deployerAcc.base58, sign: (tx) => walletSign(deployerAcc, tx) };
  const manifest = await deployGovernedStack({ chain, config, artifacts, deployer, permit2Hex41, stateFile: files.state, manifestFile: files.manifest, feeLimit: FEE_LIMIT });
  const rerun = await deployGovernedStack({ chain, config, artifacts, deployer, permit2Hex41, stateFile: files.state, manifestFile: files.manifest, feeLimit: FEE_LIMIT, log: () => {} });
  check('deployer rerun resumes from chain state without sending anything', JSON.stringify(rerun.hex41) === JSON.stringify(manifest.hex41));
  for (const [label, step] of Object.entries(JSON.parse(fs.readFileSync(files.state, 'utf8')).steps)) report.energy[label] = step.energy;
  report.manifest = { base58: manifest.base58 };
  check('manifest: mode msig-first, multisig recorded, no governance account', manifest.mode === MSIG_FIRST_MODE && !!manifest.hex41.multisig && manifest.hex41.governance === undefined);
  await rejects('a separate multisig deployment is refused', () => deployMultisig({ chain, config, artifacts, deployer, manifestFile: files.manifest, msigManifestFile: path.join(cache, 'unused.json'), stateFile: path.join(cache, 'unused-state.json'), feeLimit: FEE_LIMIT }), /already includes the multisig/);
  const s0 = await service.state();
  check('service state: msig-first, no governance account, deployed code matches the manifest', s0.mode === MSIG_FIRST_MODE && s0.governance === null && Object.values(s0.codeMatches).every(Boolean), JSON.stringify(s0.codeMatches));
  check('the multisig alone holds proposer/executor/canceller from deployment', s0.multisig.migrated && s0.multisig.configOk && Object.values(s0.multisig.roles.multisig).every(Boolean));
  const m = service.readManifest();
  const opCreate = multisigOperation(ethers, { manifest: m, action: 'create', abis: service.abis });
  const scheduleArgs = (op) => [op.targets, op.values, op.payloads, op.predecessor, op.salt, delay];
  for (const acc of [aAcc, deployerAcc]) {
    const probe = await chain.simulate(acc.hex41, m.hex41.timelock, T, 'scheduleBatch', scheduleArgs(opCreate));
    check(`${name(acc)} cannot schedule on the Timelock directly`, !probe.ok, probe.reason);
  }

  console.log('\n[3] create through the multisig');
  await rejects('outsider cannot build a multisig transaction', () => service.buildMultisig({ signer: outsiderAcc.base58, step: 'submit', action: 'create', phase: 'schedule' }), /Connect wallet A, B or C/);
  await rejects('a later action cannot be proposed first', () => service.buildMultisig({ signer: aAcc.base58, step: 'submit', action: 'upgrade-v2', phase: 'schedule' }), /create must be executed before upgrade-v2/);
  {
    const built = await service.buildMultisig({ signer: aAcc.base58, step: 'submit', action: 'create', phase: 'schedule' });
    // tronweb's sign() refuses a foreign key locally; its multisig flag skips that check, like a forged wallet response.
    const forged = await tw.trx.sign(structuredClone(built.tx), bAcc.privateKey, false, true);
    await rejects('another signer cannot sign a transaction built for A', () => service.submitSignature({ txID: built.tx.txID, signed: forged }), /Chain rejected|Only the wallet/);
    service.discard({ txID: built.tx.txID });
  }
  const createId = await nextProposalId();
  await msigStep(aAcc, { step: 'submit', action: 'create', phase: 'schedule' }, `A submits create/schedule (#${createId})`);
  await rejects('duplicate proposal refused', () => service.buildMultisig({ signer: bAcc.base58, step: 'submit', action: 'create', phase: 'schedule' }), /already carries/);
  await rejects('execute refused at 1 of 2 confirmations', () => service.buildMultisig({ signer: cAcc.base58, step: 'execute', proposalId: createId }), /1\/2 confirmations/);
  await msigStep(bAcc, { step: 'confirm', proposalId: createId }, `B confirms #${createId}`);
  await msigStep(cAcc, { step: 'execute', proposalId: createId }, `C executes #${createId} (Timelock scheduleBatch)`);
  let st = await service.state();
  check('create is queued in the Timelock', st.multisig.actions.create.state === 'Waiting', st.multisig.actions.create.etaUtc);
  await rejects('execute proposal refused before the delay', () => service.buildMultisig({ signer: bAcc.base58, step: 'submit', action: 'create', phase: 'execute' }), /waiting until/);

  console.log('\n[4] Out-of-order upgrade-v2 schedule: the Timelock predecessor still blocks its execution');
  const opV2 = multisigOperation(ethers, { manifest: m, action: 'upgrade-v2', abis: service.abis });
  check('upgrade-v2 names create as its Timelock predecessor', opV2.predecessor === opCreate.id);
  const rawV2 = multisigCalldata(ethers, { abis: service.abis, step: 'submit', targetHex41: m.hex41.timelock, data: governanceCalldata(ethers, { abis: service.abis, op: opV2, phase: 'schedule', delay }) });
  const v2Id = await nextProposalId();
  check('A submits upgrade-v2/schedule directly, bypassing the service order check', (await sendDirect(aAcc, await chain.buildTrigger({ ownerHex41: aAcc.hex41, targetHex41: m.hex41.multisig, data: rawV2, feeLimit: FEE_LIMIT }))).status === 'SUCCESS');
  const v2Entry = (await service.state()).multisig.proposals.find((p) => p.id === v2Id);
  check('the service recognises it byte for byte', v2Entry?.recognised && v2Entry.action === 'upgrade-v2' && v2Entry.phase === 'schedule');
  await msigStep(bAcc, { step: 'confirm', proposalId: v2Id }, `B confirms #${v2Id}`);
  await msigStep(cAcc, { step: 'execute', proposalId: v2Id }, `C executes #${v2Id} (upgrade-v2 scheduled early)`);
  st = await service.state();
  await mineUntil(Date.parse(st.multisig.actions['upgrade-v2'].etaUtc) / 1000);
  st = await service.state();
  check('create and upgrade-v2 are both Ready', st.multisig.actions.create.state === 'Ready' && st.multisig.actions['upgrade-v2'].state === 'Ready');
  const early = await chain.simulate(m.hex41.multisig, m.hex41.timelock, T, 'executeBatch', [opV2.targets, opV2.values, opV2.payloads, opV2.predecessor, opV2.salt]);
  check('Timelock refuses to execute upgrade-v2 before create (on chain)', !early.ok && /TimelockUnexecutedPredecessor/.test(early.reason), early.reason);
  await rejects('service refuses to propose upgrade-v2/execute before create is executed', () => service.buildMultisig({ signer: aAcc.base58, step: 'submit', action: 'upgrade-v2', phase: 'execute' }), /create must be executed before upgrade-v2/);
  await runProposal('create', 'execute', [bAcc, cAcc, aAcc]);
  st = await service.state();
  check('create: operation Done', st.multisig.actions.create.state === 'Done');
  checkSpender('create', st.spender);
  await runProposal('upgrade-v2', 'execute', [cAcc, aAcc, bAcc]);
  st = await service.state();
  check('upgrade-v2: operation Done', st.multisig.actions['upgrade-v2'].state === 'Done');
  checkSpender('upgrade-v2', st.spender);

  console.log('\n[5] upgrade-v3 and create-node-2 through the multisig');
  for (const action of MSIG_FIRST_ACTIONS.slice(2)) {
    await runProposal(action, 'schedule', [aAcc, bAcc, cAcc]);
    st = await service.state();
    check(`${action}: queued in the Timelock`, st.multisig.actions[action].state === 'Waiting', st.multisig.actions[action].etaUtc);
    if (action === 'upgrade-v3') {
      console.log('    cancel the queued upgrade-v3 through the multisig, then queue it again');
      const v3Id = st.multisig.actions['upgrade-v3'].operationId;
      const cancelBody = (operationId) => ({ step: 'submit', action: 'cancel', operationId });
      await rejects('cancel of a Done operation refused', () => service.buildMultisig({ signer: aAcc.base58, ...cancelBody(opCreate.id) }), /is Done; only a Waiting or Ready/);
      await rejects('cancel of an Unset operation refused', () => service.buildMultisig({ signer: aAcc.base58, ...cancelBody(st.multisig.actions['create-node-2'].operationId) }), /is Unset; only a Waiting or Ready/);
      await rejects('malformed operation id refused', () => service.buildMultisig({ signer: aAcc.base58, ...cancelBody('0x1234') }), /operationId must be/);
      const cId = await nextProposalId();
      await msigStep(aAcc, cancelBody(v3Id), `A submits cancel upgrade-v3 (#${cId})`);
      const cEntry = (await service.state()).multisig.proposals.find((p) => p.id === cId);
      check('the service lists it as a cancel of upgrade-v3', cEntry?.recognised && cEntry.cancel?.action === 'upgrade-v3' && cEntry.cancel.operationId === v3Id);
      await rejects('duplicate cancel proposal refused', () => service.buildMultisig({ signer: bAcc.base58, ...cancelBody(v3Id) }), /already cancels/);
      await msigStep(bAcc, { step: 'confirm', proposalId: cId }, `B confirms #${cId}`);
      await msigStep(cAcc, { step: 'execute', proposalId: cId }, `C executes #${cId} (Timelock cancel)`);
      st = await service.state();
      check('upgrade-v3 is Unset again after the cancel', st.multisig.actions['upgrade-v3'].state === 'Unset' && st.spender.implementation === 'SyncEngineV2');
      await runProposal(action, 'schedule', [bAcc, cAcc, aAcc]);
      st = await service.state();
      check('upgrade-v3 queued again with the same operation id', st.multisig.actions[action].state === 'Waiting' && st.multisig.actions[action].operationId === v3Id);
    }
    await mineUntil(Date.parse(st.multisig.actions[action].etaUtc) / 1000);
    await runProposal(action, 'execute', [bAcc, cAcc, aAcc]);
    st = await service.state();
    check(`${action}: operation Done`, st.multisig.actions[action].state === 'Done');
    if (action === 'upgrade-v3') checkSpender('upgrade-v3', st.spender);
  }
  const n2 = st.multisig.spender2;
  check('node 2 at the predicted CREATE2 address runs SyncEngineV3 (initialized 1), owner/ops = node owner, factory = Factory',
    n2.exists && n2.implementation === 'SyncEngineV3' && n2.initializedVersion === 1 && n2.ownerIsNodeOwner && n2.opsIsNodeOwner && n2.factoryIsFactory, `${n2.address} ${n2.version}`);
  check('node 1 is unchanged (SyncEngineV3, initialized 3)', st.spender.implementation === 'SyncEngineV3' && st.spender.initializedVersion === 3);
  report.manifest.spender2 = n2.address;
  await rejects('nothing left to schedule', () => service.buildMultisig({ signer: aAcc.base58, step: 'submit', action: 'create-node-2', phase: 'schedule' }), /already Done/);

  console.log('\n[6] An unexpected queued operation can be cancelled by its id');
  const rogueCall = [toEvm(m.hex41.timelock), 0n, T.encodeFunctionData('updateDelay', [3600]), ethers.ZeroHash, ethers.id('tre-msig-first/unexpected')];
  const rogueSubmit = S.encodeFunctionData('submit', [toEvm(m.hex41.timelock), 0n, T.encodeFunctionData('schedule', [...rogueCall, delay])]);
  const rogueId = await nextProposalId();
  check('A submits an unrecognised schedule(updateDelay) directly', (await sendDirect(aAcc, await chain.buildTrigger({ ownerHex41: aAcc.hex41, targetHex41: m.hex41.multisig, data: rogueSubmit, feeLimit: FEE_LIMIT }))).status === 'SUCCESS');
  check('the service lists it as unrecognised', (await service.state()).multisig.proposals.find((p) => p.id === rogueId)?.recognised === false);
  await rejects('service refuses to confirm it', () => service.buildMultisig({ signer: bAcc.base58, step: 'confirm', proposalId: rogueId }), /not a recognised governance call/);
  for (const [acc, fn] of [[bAcc, 'confirm'], [cAcc, 'execute']]) {
    const s = await sendDirect(acc, await chain.buildTrigger({ ownerHex41: acc.hex41, targetHex41: m.hex41.multisig, data: S.encodeFunctionData(fn, [rogueId]), feeLimit: FEE_LIMIT }));
    check(`${name(acc)} ${fn}s #${rogueId} directly, outside the service`, s.status === 'SUCCESS');
  }
  const rogueOpId = await chain.view(m.hex41.timelock, T, 'hashOperation', rogueCall);
  check('the unexpected updateDelay operation is queued', (await opStateOf(m, rogueOpId)) === 'Waiting');
  const rcId = await nextProposalId();
  const rc = await msigStep(bAcc, { step: 'submit', action: 'cancel', operationId: rogueOpId }, `B submits cancel of the unexpected operation (#${rcId})`);
  check('the cancel names it as an operation unknown to the deployment', rc.built.cancel?.action === null && rc.built.cancel.operationId === rogueOpId);
  await msigStep(cAcc, { step: 'confirm', proposalId: rcId }, `C confirms #${rcId}`);
  await msigStep(aAcc, { step: 'execute', proposalId: rcId }, `A executes #${rcId} (Timelock cancel)`);
  check('the unexpected operation is Unset and the delay is unchanged', (await opStateOf(m, rogueOpId)) === 'Unset' && Number(await chain.view(m.hex41.timelock, T, 'getMinDelay')) === delay);
  await rejects('a second cancel of the same id refused', () => service.buildMultisig({ signer: aAcc.base58, step: 'submit', action: 'cancel', operationId: rogueOpId }), /is Unset/);

  console.log('\n[7] Funds held by the multisig move only through a transfer proposal');
  const deposit = await sendDirect(deployerAcc, await tw.transactionBuilder.sendTrx(m.base58.multisig, 20_000_000, deployerAcc.base58));
  check('plain TRX deposit to the multisig', deposit.status === 'SUCCESS');
  const before = BigInt(await tw.trx.getBalance(outsiderAcc.base58));
  const tId = await nextProposalId();
  await msigStep(aAcc, { step: 'submit', action: 'transfer', transfer: { asset: 'TRX', recipient: outsiderAcc.base58, amount: '5' } }, `A submits 5 TRX → outsider (#${tId})`);
  await msigStep(bAcc, { step: 'confirm', proposalId: tId }, `B confirms #${tId}`);
  await msigStep(cAcc, { step: 'execute', proposalId: tId }, `C executes #${tId} (TRX value call)`);
  st = await service.state();
  check('recipient +5 TRX, multisig 15 TRX', BigInt(await tw.trx.getBalance(outsiderAcc.base58)) - before === 5_000_000n && st.multisig.balances.TRX === '15', st.multisig.balances.TRX);

  console.log('\n[8] Owner replacement C → D: new epoch, the service stops until the config follows the chain');
  const replaceBody = (oldAcc, newBase58) => ({ step: 'submit', action: 'replace-owner', ownerChange: { oldOwner: oldAcc.base58, newOwner: newBase58 } });
  await rejects('replacing a non-owner refused', () => service.buildMultisig({ signer: aAcc.base58, ...replaceBody(outsiderAcc, dAcc.base58) }), /not a current multisig owner/);
  await rejects('replacing with an existing owner refused', () => service.buildMultisig({ signer: aAcc.base58, ...replaceBody(cAcc, aAcc.base58) }), /already a multisig owner/);
  await rejects('a deployment contract as new owner refused', () => service.buildMultisig({ signer: aAcc.base58, ...replaceBody(cAcc, m.base58.timelock) }), /deployment contract/);
  await rejects('any other contract as new owner refused', () => service.buildMultisig({ signer: aAcc.base58, ...replaceBody(cAcc, normalizeTronAddress(permit2Hex41).base58) }), /is a contract/);
  await rejects('same old and new owner refused', () => service.buildMultisig({ signer: aAcc.base58, ...replaceBody(cAcc, cAcc.base58) }), /must differ/);
  const pId = await nextProposalId();
  await msigStep(aAcc, { step: 'submit', action: 'transfer', transfer: { asset: 'TRX', recipient: outsiderAcc.base58, amount: '1' } }, `A submits 1 TRX → outsider (#${pId}, left open)`);
  const rId = await nextProposalId();
  const sub = await msigStep(aAcc, replaceBody(cAcc, dAcc.base58), `A submits replace-owner C → D (#${rId})`);
  check('the build warns that the open proposal loses its confirmation', sub.built.warnings.length === 1 && sub.built.warnings[0].includes('#' + pId), sub.built.warnings[0]);
  await rejects('duplicate owner replacement refused', () => service.buildMultisig({ signer: bAcc.base58, ...replaceBody(cAcc, dAcc.base58) }), /already carries this owner replacement/);
  await msigStep(bAcc, { step: 'confirm', proposalId: rId }, `B confirms #${rId}`);
  const epochBefore = (await service.state()).multisig.epoch;
  await msigStep(cAcc, { step: 'execute', proposalId: rId }, `C executes #${rId} (multisig replaceOwner)`);
  st = await service.state();
  check('on chain: owners A, B, D; threshold 2; epoch advanced', ownerSet(st.multisig.owners) === ownerSet([aAcc.base58, bAcc.base58, dAcc.base58]) && st.multisig.threshold === 2 && st.multisig.epoch === epochBefore + 1, JSON.stringify(st.multisig.owners));
  check('the executed replacement is listed as such', st.multisig.proposals.find((p) => p.id === rId)?.ownerChange?.newOwner === dAcc.base58);
  check('service state flags the owner mismatch with the old config', st.multisig.configOk === false);
  await rejects('the service builds nothing until the config follows the chain', () => service.buildMultisig({ signer: aAcc.base58, step: 'confirm', proposalId: pId }), /set multisigOwners in the config/);
  service = makeService(parseGovConfig({ ...configJson, multisigOwners: [aAcc.base58, bAcc.base58, dAcc.base58] }));
  st = await service.state();
  const open = st.multisig.proposals.find((p) => p.id === pId);
  check('restarted with multisigOwners A, B, D: config matches, the open proposal has 0 confirmations', st.multisig.configOk && open.confirmations === 0 && open.confirmedBy.length === 0);
  await rejects('C can no longer build multisig transactions', () => service.buildMultisig({ signer: cAcc.base58, step: 'confirm', proposalId: pId }), /Connect wallet A, B or C/);
  const cDirect = await chain.simulate(cAcc.hex41, m.hex41.multisig, S, 'confirm', [pId]);
  check('on chain C is no longer an owner', !cDirect.ok && /NotOwner/.test(cDirect.reason), cDirect.reason);
  const beforeOut = BigInt(await tw.trx.getBalance(outsiderAcc.base58));
  await msigStep(dAcc, { step: 'confirm', proposalId: pId }, `D confirms #${pId}`);
  await rejects('execute refused at 1 of 2 confirmations in the new epoch', () => service.buildMultisig({ signer: bAcc.base58, step: 'execute', proposalId: pId }), /1\/2 confirmations/);
  await msigStep(aAcc, { step: 'confirm', proposalId: pId }, `A confirms #${pId} again (new epoch)`);
  await msigStep(bAcc, { step: 'execute', proposalId: pId }, `B executes #${pId}`);
  st = await service.state();
  check('outsider +1 TRX, multisig 14 TRX', BigInt(await tw.trx.getBalance(outsiderAcc.base58)) - beforeOut === 1_000_000n && st.multisig.balances.TRX === '14', st.multisig.balances.TRX);

  console.log('\n[9] Zero account permission updates during the whole run');
  const endBlock = (await chain.latestBlock()).number;
  const types = {};
  for (let from = startBlock; from <= endBlock; from += 100) {
    const r = await plainHttp('wallet/getblockbylimitnext', { startNum: from, endNum: Math.min(from + 100, endBlock + 1) });
    for (const block of r?.block ?? []) for (const tx of block.transactions ?? []) for (const c of tx.raw_data?.contract ?? []) types[c.type] = (types[c.type] ?? 0) + 1;
  }
  report.blockScan = { startBlock, endBlock, types };
  check(`blocks ${startBlock}..${endBlock}: no AccountPermissionUpdateContract`, !types.AccountPermissionUpdateContract && (types.TriggerSmartContract ?? 0) > 0, JSON.stringify(types));
  for (const acc of roleAccounts) check(`${name(acc)} still has default permissions`, isDefaultPermission(await chain.getAccount(acc.hex41), acc.hex41));
  report.result = 'PASS';
  console.log(`\nTRE msig-first rehearsal PASS (${report.checks.length} checks)`);
} catch (e) {
  report.result = 'FAIL';
  report.error = e?.message ?? String(e);
  console.error('\nSTOPPED: ' + report.error);
  process.exitCode = 1;
} finally {
  report.finishedAt = new Date().toISOString();
  fs.mkdirSync(cache, { recursive: true });
  fs.writeFileSync(files.report, JSON.stringify(report, null, 2) + '\n');
}
