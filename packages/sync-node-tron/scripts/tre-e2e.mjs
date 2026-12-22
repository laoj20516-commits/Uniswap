// End-to-end run on a local TRON private chain (tronbox/tre): real TVM CREATE2 (0x41), TRC1967 delegatecall,
// UUPS DataNode → SyncEngineV2 → SyncEngineV3 through a TimelockController whose proposer/executor is a
// TRON native 2-of-3 permission account. Loopback hosts only; mainnet / Nile / Shasta are refused.
//
//   node scripts/tre-e2e.mjs [--host http://127.0.0.1:9090]             preflight only, sends nothing
//   node scripts/tre-e2e.mjs --execute [--delay 60]                     deploy and run the whole chain
//
// Keys come from TRE's own throwaway test accounts (/admin/accounts-json) and are never printed or stored.
// Every state change is simulated first, broadcast once, and an unknown outcome is resolved on chain, never resent.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  PUBLIC_CHAIN_IDS,
  TRE_PREAPPROVE,
  assertLoopbackHost,
  chainIdFromGenesisBlockId,
  checkAccountPermissions,
  checkTriggerTx,
  hashOperationBatch,
  missingChainParameters,
  parseTreAccounts,
  permissionUpdateBody,
  revertReason,
} from './tre-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { TronWeb } = require('tronweb');
const { normalizeTronAddress, predictSpenderAddress } = require('./tron-address.cjs');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOG_FILE = path.join(root, 'cache', 'tre-e2e-log.jsonl');
const REPORT_FILE = path.join(root, 'cache', 'tre-e2e-report.json');
let feeLimitSun = null;
const GOVERNANCE_PERMISSION_ID = 2;
const IMPLEMENTATION_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const INITIALIZABLE_SLOT = '0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00';
const ZERO32 = ethers.ZeroHash;
const coder = ethers.AbiCoder.defaultAbiCoder();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseArgs(argv) {
  const out = { host: 'http://127.0.0.1:9090', execute: false, delay: 60 };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--execute') out.execute = true;
    else if (a === '--host') out.host = argv[(i += 1)];
    else if (a === '--delay') out.delay = Number(argv[(i += 1)]);
    else throw Error('Unknown argument ' + a);
  }
  if (!Number.isInteger(out.delay) || out.delay < 15 || out.delay > 3600) throw Error('--delay must be 15..3600 seconds');
  return out;
}

let args;
let host;
try {
  args = parseArgs(process.argv.slice(2));
  host = assertLoopbackHost(args.host);
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}
const tw = new TronWeb({ fullHost: host });
const report = { startedAt: new Date().toISOString(), host, mode: args.execute ? 'execute' : 'preflight', checks: [], steps: [], deployments: {} };

function record(entry) {
  fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  fs.appendFileSync(LOG_FILE, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n');
}

function check(name, pass, detail = null) {
  report.checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error('Check failed: ' + name + (detail ? ' (' + detail + ')' : ''));
}

async function http(p, body) {
  const r = await fetch(`${host}/${p}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw Error(`${p} HTTP ${r.status}`);
  const text = await r.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function latestBlock() {
  const b = await http('wallet/getnowblock', {});
  return { number: Number(b?.block_header?.raw_data?.number ?? -1), timestamp: Number(b?.block_header?.raw_data?.timestamp ?? 0) };
}

// TRE 2.0 seals blocks only on demand; without traffic block.timestamp never reaches a Timelock ETA.
async function mineBlock() {
  const before = await latestBlock();
  const r = await http('tre', { jsonrpc: '2.0', id: 1, method: 'tre_mine', params: [] });
  if (r?.error) throw Error(`tre_mine failed: ${r.error.message}`);
  const after = await latestBlock();
  if (after.number <= before.number) throw Error('tre_mine did not seal a block');
  return after;
}

function artifact(name) {
  const a = JSON.parse(fs.readFileSync(path.join(root, 'build-tvm', name + '.json'), 'utf8'));
  return { abi: a.abi, bytecode: a.evm.bytecode.object, iface: new ethers.Interface(a.abi) };
}

function permit2Artifact() {
  const a = JSON.parse(fs.readFileSync(path.join(root, 'test/fixtures/Permit2.evm.json'), 'utf8'));
  return { abi: a.abi, bytecode: a.bytecode.object.replace(/^0x/, ''), iface: new ethers.Interface(a.abi) };
}

const A = {
  DataNode: artifact('DataNode'),
  SyncEngineV2: artifact('SyncEngineV2'),
  SyncEngineV3: artifact('SyncEngineV3'),
  SyncNodeFactory: artifact('SyncNodeFactory'),
  TimelockController: artifact('TimelockController'),
  Permit2: permit2Artifact(),
};
const errorIface = (() => {
  const seen = new Map();
  for (const a of Object.values(A)) for (const f of a.iface.fragments) if (f.type === 'error') seen.set(f.format('sighash'), f.format('full'));
  return new ethers.Interface([...seen.values()]);
})();

// ---------------------------------------------------------------- chain access

async function simulate(from, target, iface, method, params = []) {
  const data = iface.encodeFunctionData(method, params);
  const r = await http('wallet/triggerconstantcontract', { owner_address: from.hex41, contract_address: target.hex41, data: data.slice(2), visible: false });
  const ok = r?.result?.result === true && r?.transaction?.ret?.[0]?.ret !== 'FAILED';
  const raw = r?.constant_result?.[0] ?? '';
  if (!ok) return { ok: false, reason: revertReason(raw, errorIface) || r?.result?.message || 'unknown', energy: r?.energy_used ?? null };
  return { ok: true, result: iface.decodeFunctionResult(method, '0x' + raw), energy: r?.energy_used ?? null };
}

async function view(target, iface, method, params = []) {
  const s = await simulate(target, target, iface, method, params);
  if (!s.ok) throw Error(`${method} view failed: ${s.reason}`);
  return s.result.length === 1 ? s.result[0] : s.result;
}

async function storageAt(target, slot) {
  const r = await http('jsonrpc', { jsonrpc: '2.0', id: 1, method: 'eth_getStorageAt', params: [target.evm, slot, 'latest'] });
  if (typeof r?.result !== 'string') throw Error('eth_getStorageAt unavailable: ' + JSON.stringify(r?.error ?? r).slice(0, 200));
  return r.result;
}

async function runtimeCode(target) {
  const r = await http('wallet/getcontractinfo', { value: target.hex41, visible: false });
  return typeof r?.runtimecode === 'string' ? r.runtimecode : '';
}

function assertSameTx(checked, signed, signatures) {
  if (signed.txID !== checked.txID || signed.raw_data_hex !== checked.raw_data_hex || signed.signature?.length !== signatures) {
    throw Error('Signed transaction differs from the checked one; not sent');
  }
}

async function waitForInfo(txID) {
  for (let round = 0; round < 40; round += 1) {
    await sleep(3000);
    const info = await http('wallet/gettransactioninfobyid', { value: txID });
    if (info?.id) return info;
  }
  const tx = await http('wallet/gettransactionbyid', { value: txID });
  return { id: null, pending: Boolean(tx?.txID) };
}

async function broadcast(signed, label) {
  record({ stage: 'signed', label, txID: signed.txID });
  let response;
  try {
    const r = await http('wallet/broadcasttransaction', signed);
    response = { result: r?.result === true, code: r?.code ?? null, message: r?.message ? Buffer.from(r.message, 'hex').toString('utf8') : null };
  } catch (e) {
    response = { error: e?.message ?? String(e) };
  }
  record({ stage: 'broadcast', label, txID: signed.txID, response });
  if (response.result === false) throw Error(`${label}: node rejected ${response.code} ${response.message ?? ''} (txID ${signed.txID}); not retrying`);
  const info = await waitForInfo(signed.txID);
  if (!info.id) throw Error(`${label}: outcome unknown for txID ${signed.txID} (${info.pending ? 'pending' : 'not found'}); check the chain, do not resend`);
  const ok = info.result !== 'FAILED' && (!info.receipt?.result || info.receipt.result === 'SUCCESS');
  const step = {
    label,
    txID: signed.txID,
    blockNumber: info.blockNumber ?? null,
    result: info.receipt?.result ?? (ok ? 'SUCCESS' : 'FAILED'),
    energy: info.receipt?.energy_usage_total ?? 0,
    feeSun: info.fee ?? 0,
  };
  record({ stage: 'receipt', ...step });
  report.steps.push(step);
  if (!ok) throw Error(`${label}: ${step.result} ${revertReason(info.contractResult?.[0], errorIface)} (txID ${signed.txID})`);
  console.log(`  tx  ${label}: ${signed.txID} energy ${step.energy}`);
  return info;
}

async function deploy(label, art, types, values, signer) {
  const parameter = types.length ? coder.encode(types, values).slice(2) : '';
  const tx = await http('wallet/deploycontract', {
    owner_address: signer.hex41,
    abi: JSON.stringify(art.abi),
    bytecode: art.bytecode,
    parameter,
    fee_limit: feeLimitSun,
    call_value: 0,
    consume_user_resource_percent: 100,
    origin_energy_limit: 10_000_000,
    name: label,
    visible: false,
  });
  if (!tx?.txID) throw Error(`${label}: node did not build the deployment: ${JSON.stringify(tx).slice(0, 300)}`);
  const c = tx.raw_data?.contract ?? [];
  const v = c[0]?.parameter?.value ?? {};
  const problems = [];
  if (c.length !== 1 || c[0].type !== 'CreateSmartContract') problems.push('contract type');
  if (String(v.owner_address).toLowerCase() !== signer.hex41) problems.push('owner');
  if (String(v.new_contract?.bytecode).toLowerCase() !== (art.bytecode + parameter).toLowerCase()) problems.push('creation code');
  if ((v.new_contract?.call_value ?? 0) !== 0) problems.push('call_value');
  if (problems.length) throw Error(`${label}: built deployment failed checks: ${problems.join(', ')}`);
  const signed = await tw.trx.sign(structuredClone(tx), signer.privateKey);
  assertSameTx(tx, signed, 1);
  const info = await broadcast(signed, 'deploy ' + label);
  const address = normalizeTronAddress(info.contract_address);
  if (!address || !(await runtimeCode(address))) throw Error(`${label}: no runtime code at the deployed address`);
  report.deployments[label] = address.base58;
  return address;
}

/** Builds a TriggerSmartContract, checks it, simulates it, then signs with one key or 2-of-3 and broadcasts. */
async function transact(label, from, target, iface, method, params, { signers = null } = {}) {
  const permissionId = signers ? GOVERNANCE_PERMISSION_ID : 0;
  const data = iface.encodeFunctionData(method, params);
  const sim = await simulate(from, target, iface, method, params);
  if (!sim.ok) throw Error(`${label}: simulation reverted (${sim.reason}); not sent`);
  const body = { owner_address: from.hex41, contract_address: target.hex41, data: data.slice(2), fee_limit: feeLimitSun, call_value: 0, visible: false };
  if (permissionId) body.Permission_id = permissionId;
  const r = await http('wallet/triggersmartcontract', body);
  if (!r?.result?.result || !r.transaction) throw Error(`${label}: node did not build the call: ${JSON.stringify(r?.result ?? r).slice(0, 300)}`);
  const tx = r.transaction;
  const problems = checkTriggerTx(tx, { ownerHex41: from.hex41, contractHex41: target.hex41, data, permissionId });
  if (problems.length) throw Error(`${label}: built call failed checks: ${problems.join(', ')}`);
  let signed;
  if (signers) {
    signed = structuredClone(tx);
    for (const s of signers) signed = await tw.trx.multiSign(signed, s.privateKey, permissionId);
    assertSameTx(tx, signed, signers.length);
    const weight = await http('wallet/getsignweight', signed);
    if (!(weight?.current_weight >= weight?.permission?.threshold)) throw Error(`${label}: signature weight not enough (${JSON.stringify(weight?.result ?? weight).slice(0, 200)})`);
  } else {
    signed = await tw.trx.sign(structuredClone(tx), from.privateKey);
    assertSameTx(tx, signed, 1);
  }
  return broadcast(signed, label);
}

/** Builds an unsigned governance call for signature-weight probes; never broadcast. */
async function buildGovernanceProbe(from, target, iface, method, params, permissionId) {
  const data = iface.encodeFunctionData(method, params);
  const body = { owner_address: from.hex41, contract_address: target.hex41, data: data.slice(2), fee_limit: feeLimitSun, call_value: 0, visible: false };
  if (permissionId) body.Permission_id = permissionId;
  const r = await http('wallet/triggersmartcontract', body);
  if (!r?.transaction) throw Error('probe build failed');
  return r.transaction;
}

// ---------------------------------------------------------------- preflight

async function preflight() {
  const health = await http('healthcheck').catch((e) => {
    throw Error(`TRE not reachable at ${host} (${e?.message ?? e}). Start it first; see README.zh-CN.md`);
  });
  check('TRE healthcheck', String(health).trim() === 'OK' || health?.ok === true);

  const genesis = await http('wallet/getblockbynum', { num: 0 });
  const chainId = chainIdFromGenesisBlockId(genesis?.blockID);
  check('genesis block readable', chainId !== null);
  check('not a public chain', !PUBLIC_CHAIN_IDS[chainId], PUBLIC_CHAIN_IDS[chainId] ? `refusing ${PUBLIC_CHAIN_IDS[chainId]}` : `chainId ${chainId}`);
  const nodeInfo = await http('wallet/getnodeinfo');
  report.chain = { chainId, genesisBlockId: genesis.blockID, codeVersion: nodeInfo?.configNodeInfo?.codeVersion ?? null };

  const params = await http('wallet/getchainparameters');
  const missing = missingChainParameters(params);
  check('TVM CREATE2/Istanbul and multisig enabled', missing.length === 0, missing.length ? `missing ${missing.join(', ')}; start TRE with -e "preapprove=${TRE_PREAPPROVE}"` : null);
  const energyFee = params.chainParameter.find((p) => p.key === 'getEnergyFee')?.value ?? null;
  report.chain.energyFeeSun = energyFee;
  const maxFeeLimit = Number(params.chainParameter.find((p) => p.key === 'getMaxFeeLimit')?.value);
  check('chain fee limit readable', Number.isSafeInteger(maxFeeLimit) && maxFeeLimit > 0, Number.isSafeInteger(maxFeeLimit) ? `${maxFeeLimit / 1e6} TRX` : 'getMaxFeeLimit missing');
  feeLimitSun = maxFeeLimit;
  report.chain.feeLimitSun = feeLimitSun;

  const accounts = parseTreAccounts(await http('admin/accounts-json'), (k) => TronWeb.address.fromPrivateKey(k));
  check('TRE test accounts readable', Array.isArray(accounts) && accounts.length >= 6, accounts ? `${accounts.length} accounts` : 'unrecognized /admin/accounts-json shape');
  const [deployer, signerA, signerB, signerC, governance, nodeOwner] = accounts.slice(0, 6).map((a) => ({ ...a, ...normalizeTronAddress(a.address) }));
  const balance = async (a) => Number((await http('wallet/getaccount', { address: a.hex41, visible: false }))?.balance ?? 0);
  const deployerTrx = (await balance(deployer)) / 1e6;
  const governanceTrx = (await balance(governance)) / 1e6;
  check('deployer funded', deployerTrx >= 5000, `${deployerTrx} TRX`);
  check('governance account funded', governanceTrx >= 500, `${governanceTrx} TRX`);
  const govAccount = await http('wallet/getaccount', { address: governance.hex41, visible: false });
  const ownerKeys = govAccount?.owner_permission?.keys ?? [];
  const pristine = !govAccount?.owner_permission || (ownerKeys.length === 1 && ownerKeys[0].address?.toLowerCase() === governance.hex41.toLowerCase());
  check('governance account has default permissions', pristine, pristine ? null : 'already converted by an earlier run; start a fresh TRE container (docker stop tron, then docker run …)');
  report.roles = { deployer: deployer.base58, signerA: signerA.base58, signerB: signerB.base58, signerC: signerC.base58, governance: governance.base58, nodeOwner: nodeOwner.base58 };
  return { deployer, signerA, signerB, signerC, governance, nodeOwner };
}

// ---------------------------------------------------------------- execute

async function execute(r) {
  const { deployer, signerA, signerB, signerC, governance, nodeOwner } = r;
  const twoOfThree = [signerA, signerB];
  const delay = args.delay;

  console.log('\n[1] Implementations and Permit2');
  const permit2 = await deploy('Permit2', A.Permit2, [], [], deployer);
  const dataNodeImpl = await deploy('DataNode', A.DataNode, ['address'], [permit2.evm], deployer);
  const v2Impl = await deploy('SyncEngineV2', A.SyncEngineV2, ['address'], [permit2.evm], deployer);
  const v3Impl = await deploy('SyncEngineV3', A.SyncEngineV3, ['address'], [permit2.evm], deployer);
  const direct = await simulate(deployer, dataNodeImpl, A.DataNode.iface, 'initialize', [deployer.evm, deployer.evm]);
  check('implementation cannot be initialized directly', !direct.ok, direct.reason);

  console.log('\n[2] Governance account: TRON native 2-of-3 permission');
  const body = permissionUpdateBody({ account: governance.base58, signers: [signerA, signerB, signerC].map((s) => s.base58), threshold: 2 });
  const update = await http('wallet/accountpermissionupdate', body);
  const uc = update?.raw_data?.contract ?? [];
  if (!update?.txID || uc.length !== 1 || uc[0].type !== 'AccountPermissionUpdateContract' || String(uc[0].parameter?.value?.owner_address).toLowerCase() !== governance.hex41) {
    throw Error('AccountPermissionUpdate build failed checks: ' + JSON.stringify(update).slice(0, 300));
  }
  const updateSigned = await tw.trx.sign(structuredClone(update), governance.privateKey);
  assertSameTx(update, updateSigned, 1);
  await broadcast(updateSigned, 'AccountPermissionUpdate 2-of-3');
  const account = await http('wallet/getaccount', { address: governance.hex41, visible: false });
  const permissionProblems = checkAccountPermissions(account, { signers: [signerA, signerB, signerC].map((s) => s.base58), threshold: 2 });
  check('governance owner/active = 2-of-3 over A/B/C, active limited to TriggerSmartContract', permissionProblems.length === 0, permissionProblems.join(', ') || null);

  console.log('\n[3] Timelock and Factory');
  const timelock = await deploy('TimelockController', A.TimelockController, ['uint256', 'address[]', 'address[]', 'address'], [delay, [governance.evm], [governance.evm], ethers.ZeroAddress], deployer);
  const factory = await deploy('SyncNodeFactory', A.SyncNodeFactory, ['address', 'address', 'address'], [dataNodeImpl.evm, timelock.evm, timelock.evm], deployer);
  const F = A.SyncNodeFactory.iface;
  await transact('factory: grant DEFAULT_ADMIN_ROLE to timelock', deployer, factory, F, 'grantRole', [ZERO32, timelock.evm]);
  await transact('factory: deployer renounces DEFAULT_ADMIN_ROLE', deployer, factory, F, 'renounceRole', [ZERO32, deployer.evm]);
  const adminRole = await view(factory, F, 'ADMIN_ROLE');
  const upgraderRole = await view(factory, F, 'UPGRADER_ROLE');
  check('deployer holds no factory role', !(await view(factory, F, 'hasRole', [ZERO32, deployer.evm])) && !(await view(factory, F, 'hasRole', [adminRole, deployer.evm])));
  check('timelock holds DEFAULT_ADMIN / ADMIN / UPGRADER', (await view(factory, F, 'hasRole', [ZERO32, timelock.evm])) && (await view(factory, F, 'hasRole', [adminRole, timelock.evm])) && (await view(factory, F, 'hasRole', [upgraderRole, timelock.evm])));
  const directCreate = await simulate(deployer, factory, F, 'createSpender', [nodeOwner.evm]);
  check('deployer cannot call createSpender directly', !directCreate.ok, directCreate.reason);

  console.log('\n[4] Signature weight probes (never broadcast)');
  const T = A.TimelockController.iface;
  const probe = await buildGovernanceProbe(governance, timelock, T, 'getMinDelay', [], GOVERNANCE_PERMISSION_ID);
  const oneSig = await tw.trx.multiSign(structuredClone(probe), signerA.privateKey, GOVERNANCE_PERMISSION_ID);
  const oneWeight = await http('wallet/getsignweight', oneSig);
  check('one of three signatures is not enough', !(oneWeight?.current_weight >= oneWeight?.permission?.threshold), `weight ${oneWeight?.current_weight ?? 0}/${oneWeight?.permission?.threshold ?? '?'}`);
  const ownerProbe = await buildGovernanceProbe(governance, timelock, T, 'getMinDelay', [], 0);
  const originalKeySig = await tw.trx.sign(structuredClone(ownerProbe), governance.privateKey);
  const originalWeight = await http('wallet/getsignweight', originalKeySig);
  check('governance account original key no longer authorizes', !(originalWeight?.current_weight >= originalWeight?.permission?.threshold), originalWeight?.result?.code ?? 'no weight');

  async function governed(label, calls, salt) {
    const op = { targets: calls.map(() => factory.evm), values: calls.map(() => 0n), payloads: calls.map((c) => F.encodeFunctionData(c[0], c[1])), predecessor: ZERO32, salt: ethers.id(salt) };
    const id = hashOperationBatch(op);
    check(`${label}: local operation id = TimelockController.hashOperationBatch`, (await view(timelock, T, 'hashOperationBatch', [op.targets, op.values, op.payloads, op.predecessor, op.salt])) === id);
    await transact(`${label}: scheduleBatch (2-of-3)`, governance, timelock, T, 'scheduleBatch', [op.targets, op.values, op.payloads, op.predecessor, op.salt, delay], { signers: twoOfThree });
    const early = await simulate(governance, timelock, T, 'executeBatch', [op.targets, op.values, op.payloads, op.predecessor, op.salt]);
    check(`${label}: executeBatch before delay is rejected`, !early.ok, early.reason);
    const eta = Number(await view(timelock, T, 'getTimestamp', [id]));
    const deadline = Date.now() + (delay + 90) * 1000;
    let last = await latestBlock();
    while (last.timestamp / 1000 < eta) {
      if (Date.now() > deadline) throw Error(`${label}: block time ${Math.floor(last.timestamp / 1000)} never reached ETA ${eta}`);
      await sleep(3000);
      last = await mineBlock();
    }
    const ready = await simulate(governance, timelock, T, 'executeBatch', [op.targets, op.values, op.payloads, op.predecessor, op.salt]);
    check(`${label}: executeBatch simulates after ETA`, ready.ok, ready.ok ? `block ${last.number} ts ${Math.floor(last.timestamp / 1000)} ≥ ETA ${eta}` : ready.reason);
    await transact(`${label}: executeBatch (2-of-3)`, governance, timelock, T, 'executeBatch', [op.targets, op.values, op.payloads, op.predecessor, op.salt], { signers: twoOfThree });
    check(`${label}: operation done`, await view(timelock, T, 'isOperationDone', [id]));
  }

  console.log('\n[5] createSpender through Timelock — real TVM CREATE2');
  const predictedOnChain = normalizeTronAddress(await view(factory, F, 'predictSpenderAddress', [nodeOwner.evm]));
  const predictedLocal = predictSpenderAddress({ factory: factory.base58, implementation: dataNodeImpl.base58, owner: nodeOwner.base58, nonce: 0 });
  check('factory.predictSpenderAddress = local 0x41 prediction', predictedOnChain.hex41 === predictedLocal.hex41, predictedLocal.base58);
  await governed('create', [['createSpender', [nodeOwner.evm]]], 'sync-node-tron/tre/create');
  const spenders = await view(factory, F, 'getAllSpenders');
  const spender = normalizeTronAddress(spenders[0]);
  check('TVM CREATE2 deployed at the predicted address', spenders.length === 1 && spender.hex41 === predictedLocal.hex41, spender.base58);
  check('proxy has runtime code', (await runtimeCode(spender)).length > 0);
  report.deployments.spender = spender.base58;

  const D = A.DataNode.iface;
  const implAt = async () => normalizeTronAddress('0x' + (await storageAt(spender, IMPLEMENTATION_SLOT)).slice(-40));
  const initializedAt = async () => Number(BigInt(await storageAt(spender, INITIALIZABLE_SLOT)) & 0xffffffffffffffffn);
  check('implementation slot = DataNode', (await implAt()).hex41 === dataNodeImpl.hex41);
  check('delegatecall state: owner/ops/factory/permit2', normalizeTronAddress(await view(spender, D, 'owner')).hex41 === nodeOwner.hex41
    && normalizeTronAddress(await view(spender, D, 'ops')).hex41 === nodeOwner.hex41
    && normalizeTronAddress(await view(spender, D, 'factory')).hex41 === factory.hex41
    && normalizeTronAddress(await view(spender, D, 'permit2')).hex41 === permit2.hex41);
  check('initialized version 1', (await initializedAt()) === 1);
  const ownerUpgrade = await simulate(nodeOwner, spender, D, 'upgradeToAndCall', [v2Impl.evm, '0x']);
  check('node owner cannot upgrade around the factory', !ownerUpgrade.ok, ownerUpgrade.reason);

  console.log('\n[6] DataNode → SyncEngineV2 through Timelock');
  const V2 = A.SyncEngineV2.iface;
  await governed('upgrade-v2', [
    ['approveImplementation', [v2Impl.evm, 2]],
    ['setImplementationTemplate', [v2Impl.evm]],
    ['upgradeSpenderWithData', [spender.evm, V2.encodeFunctionData('initializeV2', [])]],
  ], 'sync-node-tron/tre/v2');
  check('implementation slot = SyncEngineV2', (await implAt()).hex41 === v2Impl.hex41);
  check('initialized version 2', (await initializedAt()) === 2);
  check('V2 version string', (await view(spender, V2, 'version')) === 'SyncEngine v2.4-TRON with Permit2');

  console.log('\n[7] SyncEngineV2 → SyncEngineV3 through Timelock');
  const V3 = A.SyncEngineV3.iface;
  await governed('upgrade-v3', [
    ['approveImplementation', [v3Impl.evm, 3]],
    ['setImplementationTemplate', [v3Impl.evm]],
    ['upgradeSpenderWithData', [spender.evm, V3.encodeFunctionData('initializeV3', [])]],
  ], 'sync-node-tron/tre/v3');
  check('implementation slot = SyncEngineV3', (await implAt()).hex41 === v3Impl.hex41);
  check('initialized version 3', (await initializedAt()) === 3);
  check('V3 version string', (await view(spender, V3, 'version')) === 'SyncEngine v3.1-TRON with Permit2 AllowanceTransfer');
  check('state kept across upgrades', normalizeTronAddress(await view(spender, V3, 'owner')).hex41 === nodeOwner.hex41
    && normalizeTronAddress(await view(spender, V3, 'ops')).hex41 === nodeOwner.hex41
    && Number(await view(spender, V3, 'maxBatchSize')) === 50
    && normalizeTronAddress(await view(factory, F, 'getProxyImplementation', [spender.evm])).hex41 === v3Impl.hex41);
  const reinit = await simulate(nodeOwner, spender, V3, 'initializeV3', []);
  check('initializeV3 cannot be replayed', !reinit.ok, reinit.reason);
}

async function main() {
  const roles = await preflight();
  if (!args.execute) {
    console.log('\nPreflight PASS. Nothing was sent. Re-run with --execute to deploy and run the chain on this TRE.');
    report.result = 'PREFLIGHT_PASS';
    return;
  }
  await execute(roles);
  report.result = 'PASS';
  console.log('\nTRE E2E PASS');
}

main()
  .catch((e) => {
    report.result = 'FAIL';
    report.error = e?.message ?? String(e);
    console.error('\nSTOPPED: ' + report.error);
    process.exitCode = 1;
  })
  .finally(() => {
    report.finishedAt = new Date().toISOString();
    fs.mkdirSync(path.dirname(REPORT_FILE), { recursive: true });
    fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2));
  });
