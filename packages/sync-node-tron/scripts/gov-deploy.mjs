// Deployer side of the governed SyncNode stack (Nile or TRE rehearsal): DataNode / SyncEngineV2 /
// SyncEngineV3 implementations, TimelockController and SyncNodeFactory, then the deployer hands
// DEFAULT_ADMIN to the Timelock and renounces everything. The Timelock proposer = executor is the 2-of-3
// governance account (governance-account mode) or SyncNodeMultisig, deployed first (msig-first mode).
// Each step is recorded in a state file before broadcast; a rerun resumes from chain state and never
// resends a transaction whose outcome is unknown.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { checkAccountPermissions } from './tre-core.mjs';
import { DEPLOY_MODES, GOVERNANCE_ACCOUNT_MODE, MSIG_FIRST_MODE } from './gov-core.mjs';
import { LEGACY_BUILD_ID, toEvm } from './chain.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { normalizeTronAddress, predictSpenderAddress } = require('./tron-address.cjs');

const coder = ethers.AbiCoder.defaultAbiCoder();
const ZERO32 = ethers.ZeroHash;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const MIN_DELAY_SECONDS = 60;
export const MAX_DELAY_SECONDS = 172_800;

/** Validates the operator-supplied config (addresses only, no keys). Throws with every problem found. */
export function parseGovConfig(json) {
  const problems = [];
  const addr = (v, label) => {
    const a = normalizeTronAddress(v);
    if (!a) problems.push(`${label}: not a TRON address`);
    return a;
  };
  const mode = json?.mode ?? GOVERNANCE_ACCOUNT_MODE;
  if (!DEPLOY_MODES.includes(mode)) problems.push(`mode: one of ${DEPLOY_MODES.join(', ')}`);
  const msigFirst = mode === MSIG_FIRST_MODE;
  let governance = null;
  if (!msigFirst) governance = addr(json?.governance, 'governance');
  else if (json?.governance !== undefined) problems.push('governance: omit it in msig-first mode (the multisig holds the Timelock roles from deployment)');
  const signers = Array.isArray(json?.signers) ? json.signers.map((s, i) => addr(s, `signers[${i}]`)) : [];
  if (signers.length !== 3) problems.push('signers: exactly three addresses (A, B, C)');
  const nodeOwner = addr(json?.nodeOwner, 'nodeOwner');
  const threshold = json?.threshold;
  if (threshold !== 2) problems.push('threshold: must be 2 (2-of-3)');
  const delay = json?.timelockDelaySeconds;
  if (!Number.isInteger(delay) || delay < MIN_DELAY_SECONDS || delay > MAX_DELAY_SECONDS) problems.push(`timelockDelaySeconds: integer ${MIN_DELAY_SECONDS}..${MAX_DELAY_SECONDS}`);
  if (json?.network !== 'nile' && json?.network !== 'tre') problems.push('network: "nile"');
  const all = [governance, ...signers].filter(Boolean).map((a) => a.hex41);
  if (new Set(all).size !== all.length) problems.push(msigFirst ? 'signers A/B/C must be three different accounts' : 'governance and signers A/B/C must be four different accounts');
  if (nodeOwner && governance && nodeOwner.hex41 === governance.hex41) problems.push('nodeOwner must not be the governance account');
  // `signers` stay the deployment-time owners (manifest, native permission); `multisigOwners` follows owner
  // replacements on chain and is what the service expects the multisig to hold now.
  let multisigOwners = signers;
  if (json?.multisigOwners !== undefined) {
    multisigOwners = Array.isArray(json.multisigOwners) ? json.multisigOwners.map((s, i) => addr(s, `multisigOwners[${i}]`)) : [];
    if (multisigOwners.length !== 3) problems.push('multisigOwners: exactly three addresses (the current multisig owners)');
    const owners = multisigOwners.filter(Boolean).map((a) => a.hex41);
    if (new Set(owners).size !== owners.length) problems.push('multisigOwners must be three different accounts');
    if (governance && owners.includes(governance.hex41)) problems.push('multisigOwners must not include the governance account');
  }
  if (problems.length) throw Error('Invalid governance config:\n  ' + problems.join('\n  '));
  return { mode, network: json.network, governance, signers, multisigOwners, threshold, nodeOwner, delay };
}

/**
 * @param {object} p
 * @param {ReturnType<import('./chain.mjs').createChain>} p.chain
 * @param {ReturnType<typeof parseGovConfig>} p.config
 * @param {{ hex41: string, base58: string, sign: (tx: object) => Promise<object> }} p.deployer
 */
export async function deployGovernedStack({ chain, config, artifacts, deployer, permit2Hex41, expectedPermit2Hash = null, stateFile, manifestFile, feeLimit, log = console.log }) {
  const chainId = await chain.assertChain();
  const msigFirst = config.mode === MSIG_FIRST_MODE;
  const roles = [config.governance, ...config.signers, config.nodeOwner].filter(Boolean).map((a) => a.hex41);
  if (roles.includes(deployer.hex41)) throw Error('Deployer must not be the governance account, a signer or the node owner');

  if (!msigFirst) {
    const account = await chain.getAccount(config.governance.hex41);
    const permissionProblems = checkAccountPermissions(account, { signers: config.signers.map((s) => s.base58), threshold: config.threshold });
    if (permissionProblems.length) throw Error(`Governance account is not yet the 2-of-3 account (${permissionProblems.join(', ')}); convert it first`);
  }

  const permit2Hash = await chain.runtimeHash(permit2Hex41);
  if (!permit2Hash) throw Error('Permit2 has no code at ' + permit2Hex41);
  if (expectedPermit2Hash && permit2Hash !== expectedPermit2Hash) throw Error('Permit2 runtime hash differs from the reproduced build');

  // The governance-account digest stays as it was so existing state files keep resuming.
  const configDigest = ethers.id(JSON.stringify({ chainId, deployer: deployer.hex41, permit2Hex41, roles, threshold: config.threshold, delay: config.delay, ...(msigFirst ? { mode: config.mode } : {}) }));
  const { state, deploy, call } = createStepRunner({ chain, chainId, configDigest, artifacts, deployer, stateFile, feeLimit, log });

  log('[deploy] implementations');
  const dataNode = await deploy('DataNode', ['address'], [toEvm(permit2Hex41)]);
  const syncEngineV2 = await deploy('SyncEngineV2', ['address'], [toEvm(permit2Hex41)]);
  const syncEngineV3 = await deploy('SyncEngineV3', ['address'], [toEvm(permit2Hex41)]);
  let multisig = null;
  if (msigFirst) {
    log('[deploy] SyncNodeMultisig (owners A/B/C), before the Timelock');
    multisig = await deploy('SyncNodeMultisig', ['address[]', 'uint256'], [config.signers.map((s) => toEvm(s.hex41)), config.threshold]);
  }
  log('[deploy] Timelock and Factory');
  const roleHolder = msigFirst ? multisig : config.governance.hex41;
  const holder = toEvm(roleHolder);
  const timelock = await deploy('TimelockController', ['uint256', 'address[]', 'address[]', 'address'], [config.delay, [holder], [holder], ethers.ZeroAddress]);
  const factory = await deploy('SyncNodeFactory', ['address', 'address', 'address'], [toEvm(dataNode), toEvm(timelock), toEvm(timelock)]);
  const F = artifacts.SyncNodeFactory.iface;
  if (!(await chain.view(factory, F, 'hasRole', [ZERO32, toEvm(timelock)]))) {
    await call('factory: grant DEFAULT_ADMIN_ROLE to timelock', factory, F, 'grantRole', [ZERO32, toEvm(timelock)]);
  }
  if (await chain.view(factory, F, 'hasRole', [ZERO32, toEvm(deployer.hex41)])) {
    await call('factory: deployer renounces DEFAULT_ADMIN_ROLE', factory, F, 'renounceRole', [ZERO32, toEvm(deployer.hex41)]);
  }

  log('[deploy] checks');
  const checks = [];
  const check = checker(checks, log);
  const T = artifacts.TimelockController.iface;
  const role = async (target, iface, name) => chain.view(target, iface, name);
  const [adminRole, upgraderRole] = [await role(factory, F, 'ADMIN_ROLE'), await role(factory, F, 'UPGRADER_ROLE')];
  const has = (r, who) => chain.view(factory, F, 'hasRole', [r, toEvm(who)]);
  check('deployer holds no factory role', !(await has(ZERO32, deployer.hex41)) && !(await has(adminRole, deployer.hex41)) && !(await has(upgraderRole, deployer.hex41)));
  check('timelock holds DEFAULT_ADMIN / ADMIN / UPGRADER', (await has(ZERO32, timelock)) && (await has(adminRole, timelock)) && (await has(upgraderRole, timelock)));
  const [proposerRole, executorRole, cancellerRole, tlAdminRole] = await Promise.all(['PROPOSER_ROLE', 'EXECUTOR_ROLE', 'CANCELLER_ROLE', 'DEFAULT_ADMIN_ROLE'].map((n) => role(timelock, T, n)));
  const tlHas = (r, who) => chain.view(timelock, T, 'hasRole', [r, toEvm(who)]);
  const holderName = msigFirst ? 'multisig' : 'governance';
  check(`timelock: ${holderName} is proposer, executor and canceller`, (await tlHas(proposerRole, roleHolder)) && (await tlHas(executorRole, roleHolder)) && (await tlHas(cancellerRole, roleHolder)));
  check('timelock: deployer holds no timelock role', !(await tlHas(tlAdminRole, deployer.hex41)) && !(await tlHas(proposerRole, deployer.hex41)) && !(await tlHas(executorRole, deployer.hex41)));
  check('timelock: only the Timelock itself administers its roles', (await tlHas(tlAdminRole, timelock)) && !(await tlHas(tlAdminRole, roleHolder)));
  check('timelock min delay', Number(await chain.view(timelock, T, 'getMinDelay')) === config.delay, `${config.delay} s`);
  if (msigFirst) {
    const direct = [];
    for (const s of config.signers) for (const r of [proposerRole, executorRole, cancellerRole, tlAdminRole]) if (await tlHas(r, s.hex41)) direct.push(s.base58);
    check('timelock: signers A/B/C hold no timelock role directly', direct.length === 0, direct.join(', ') || null);
    await checkMultisig({ chain, artifacts, multisig, owners: config.signers.map((s) => s.hex41), threshold: config.threshold, deployer, check });
  }
  const directInit = await chain.simulate(deployer.hex41, dataNode, artifacts.DataNode.iface, 'initialize', [toEvm(deployer.hex41), toEvm(deployer.hex41)]);
  check('implementation cannot be initialized directly', !directInit.ok, directInit.reason);
  const directCreate = await chain.simulate(deployer.hex41, factory, F, 'createSpender', [toEvm(config.nodeOwner.hex41)]);
  check('deployer cannot call createSpender', !directCreate.ok, directCreate.reason);
  const spenders = await chain.view(factory, F, 'getAllSpenders');
  const nonce = spenders.length === 0 ? 0 : null;
  const predictedOnChain = normalizeTronAddress(await chain.view(factory, F, 'predictSpenderAddress', [toEvm(config.nodeOwner.hex41)]));
  const predictedLocal = nonce === 0
    ? predictSpenderAddress({ factory, implementation: dataNode, owner: config.nodeOwner.hex41, nonce: 0, proxyBytecode: '0x' + artifacts.TRC1967Proxy.bytecode })
    : null;
  check('factory has no spender yet', spenders.length === 0);
  check('predictSpenderAddress = local 0x41 prediction', predictedLocal && predictedOnChain.hex41 === predictedLocal.hex41, predictedLocal?.base58);

  const hex41 = {
    ...(msigFirst ? { multisig } : { governance: config.governance.hex41 }), nodeOwner: config.nodeOwner.hex41, deployer: deployer.hex41, permit2: permit2Hex41,
    dataNode, syncEngineV2, syncEngineV3, timelock, factory, spender: predictedLocal.hex41,
  };
  const runtimeHashes = {};
  for (const k of ['permit2', 'dataNode', 'syncEngineV2', 'syncEngineV3', ...(msigFirst ? ['multisig'] : []), 'timelock', 'factory']) runtimeHashes[k] = await chain.runtimeHash(hex41[k]);
  const manifest = {
    mode: config.mode,
    network: config.network,
    chainId,
    buildId: artifacts.buildId,
    threshold: config.threshold,
    timelockDelaySeconds: config.delay,
    signersHex41: config.signers.map((s) => s.hex41),
    signers: config.signers.map((s) => s.base58),
    hex41,
    base58: Object.fromEntries(Object.entries(hex41).map(([k, v]) => [k, normalizeTronAddress(v).base58])),
    runtimeHashes,
    deployments: Object.fromEntries(Object.entries(state.steps).map(([k, v]) => [k, v.txID])),
    checks,
    writtenAt: new Date().toISOString(),
  };
  writeJson(manifestFile, manifest);
  return manifest;
}

/**
 * Deploys SyncNodeMultisig(owners = signers A/B/C, threshold 2) for an existing governed stack and writes
 * a separate multisig manifest. The deployer has no role on it; owner changes go through the multisig.
 */
export async function deployMultisig({ chain, config, artifacts, deployer, manifestFile, msigManifestFile, stateFile, feeLimit, log = console.log }) {
  if (config.mode === MSIG_FIRST_MODE) throw Error('A msig-first deployment already includes the multisig; nothing to deploy separately');
  const chainId = await chain.assertChain();
  if (!fs.existsSync(manifestFile)) throw Error('No deployment manifest; deploy the governed stack first');
  const main = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  const owners = config.signers.map((s) => s.hex41);
  if (main.chainId !== chainId || JSON.stringify(main.signersHex41) !== JSON.stringify(owners) || main.hex41.governance !== config.governance.hex41) {
    throw Error('Deployment manifest belongs to a different chain or governance config');
  }
  if ([config.governance.hex41, ...owners, config.nodeOwner.hex41].includes(deployer.hex41)) throw Error('Deployer must not be the governance account, a signer or the node owner');

  const configDigest = ethers.id(JSON.stringify({ chainId, deployer: deployer.hex41, timelock: main.hex41.timelock, owners, threshold: config.threshold }));
  const { state, deploy } = createStepRunner({ chain, chainId, configDigest, artifacts, deployer, stateFile, feeLimit, log });
  log('[deploy] SyncNodeMultisig');
  const multisig = await deploy('SyncNodeMultisig', ['address[]', 'uint256'], [owners.map(toEvm), config.threshold]);

  log('[deploy] checks');
  const checks = [];
  const check = checker(checks, log);
  const runtimeHash = await checkMultisig({ chain, artifacts, multisig, owners, threshold: config.threshold, deployer, check });

  const msigManifest = {
    network: config.network,
    chainId,
    buildId: artifacts.buildId,
    threshold: config.threshold,
    ownersHex41: owners,
    owners: config.signers.map((s) => s.base58),
    hex41: { multisig, timelock: main.hex41.timelock, factory: main.hex41.factory, deployer: deployer.hex41 },
    base58: { multisig: normalizeTronAddress(multisig).base58 },
    runtimeHash,
    deployment: state.steps['deploy SyncNodeMultisig'].txID,
    checks,
    writtenAt: new Date().toISOString(),
  };
  writeJson(msigManifestFile, msigManifest);
  return msigManifest;
}

/** On-chain checks of a freshly deployed SyncNodeMultisig; returns its runtime hash. */
async function checkMultisig({ chain, artifacts, multisig, owners, threshold, deployer, check }) {
  const S = artifacts.SyncNodeMultisig.iface;
  const onChainOwners = [...(await chain.view(multisig, S, 'getOwners'))].map((a) => '41' + a.slice(2).toLowerCase());
  check('multisig owners are signers A, B, C (in order)', JSON.stringify(onChainOwners) === JSON.stringify(owners));
  check('multisig threshold', Number(await chain.view(multisig, S, 'threshold')) === threshold, `${threshold} of ${owners.length}`);
  check('deployer is not a multisig owner', !(await chain.view(multisig, S, 'isOwner', [toEvm(deployer.hex41)])));
  const runtimeHash = await chain.runtimeHash(multisig);
  const built = artifacts.SyncNodeMultisig.runtime;
  check(`multisig runtime = ${artifacts.buildId} artifact`, !!built && runtimeHash === ethers.keccak256('0x' + built), runtimeHash);
  const directAdd = await chain.simulate(deployer.hex41, multisig, S, 'addOwner', [toEvm(deployer.hex41)]);
  check('owners cannot be changed without a multisig proposal', !directAdd.ok, directAdd.reason);
  return runtimeHash;
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

function checker(checks, log) {
  return (name, pass, detail = null) => {
    checks.push({ name, pass, detail });
    log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
    if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
  };
}

/** Deployer-signed steps recorded in `stateFile` before broadcast; reruns resume from chain state. */
function createStepRunner({ chain, chainId, configDigest, artifacts, deployer, stateFile, feeLimit, log }) {
  if (!artifacts.buildId) throw Error('Artifacts carry no buildId; load them with loadArtifacts()');
  const state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : { chainId, configDigest, buildId: artifacts.buildId, steps: {} };
  if (state.chainId !== chainId || state.configDigest !== configDigest) throw Error(`${path.basename(stateFile)} belongs to a different chain/config; move it aside deliberately before a new deployment`);
  const stateBuild = state.buildId ?? LEGACY_BUILD_ID;
  if (stateBuild !== artifacts.buildId) throw Error(`${path.basename(stateFile)} was deployed with build ${stateBuild}, not ${artifacts.buildId}; resume it with that build`);
  const save = () => writeJson(stateFile, state);

  async function runStep(label, build) {
    const prev = state.steps[label];
    if (prev?.txID) {
      const s = await chain.chainStatus(prev.txID);
      if (s.status === 'SUCCESS') {
        log(`  ok  ${label}: already on chain (${prev.txID})`);
        return { ...prev, ...s };
      }
      if (s.status === 'FAILED') throw Error(`${label}: previous txID ${prev.txID} FAILED (${s.receiptResult ?? ''} ${s.revert ?? ''}); recorded, stopping without retry`);
      if (s.status === 'PENDING') throw Error(`${label}: previous txID ${prev.txID} is not yet in a block; check the chain before running again`);
      if (Date.now() <= prev.expiration + 60_000) throw Error(`${label}: previous txID ${prev.txID} has not expired yet; check the chain before running again`);
      log(`  note ${label}: previous txID ${prev.txID} expired without landing; building a new attempt`);
    }
    const tx = await build();
    const signed = await deployer.sign(structuredClone(tx));
    if (signed.txID !== tx.txID || signed.raw_data_hex !== tx.raw_data_hex || signed.signature?.length !== 1) throw Error(`${label}: signed transaction differs from the checked one; not sent`);
    state.steps[label] = { txID: tx.txID, expiration: tx.raw_data.expiration, signedAt: new Date().toISOString() };
    save();
    const response = await chain.broadcastOnce(signed);
    state.steps[label].response = response;
    save();
    if (response.result === false) throw Error(`${label}: node rejected ${response.code} ${response.message ?? ''} (txID ${tx.txID}); recorded, not retrying`);
    let s = { status: 'UNKNOWN' };
    for (let round = 0; round < 40 && s.status !== 'SUCCESS' && s.status !== 'FAILED'; round += 1) {
      await sleep(3000);
      s = await chain.chainStatus(tx.txID);
    }
    if (s.status === 'FAILED') throw Error(`${label}: FAILED ${s.receiptResult ?? ''} ${s.revert ?? ''} (txID ${tx.txID}); recorded, not retrying`);
    if (s.status !== 'SUCCESS') throw Error(`${label}: outcome unknown for txID ${tx.txID} (${s.status}); check the chain, do not resend`);
    Object.assign(state.steps[label], { status: 'SUCCESS', blockNumber: s.blockNumber, contractHex41: s.contractHex41, energy: s.energy, feeSun: s.feeSun });
    save();
    log(`  tx  ${label}: ${tx.txID} energy ${s.energy}`);
    return state.steps[label];
  }

  async function deploy(name, types, values) {
    const a = artifacts[name];
    const parameter = types.length ? coder.encode(types, values).slice(2) : '';
    const step = await runStep('deploy ' + name, () => chain.buildDeploy({ ownerHex41: deployer.hex41, name, abi: a.abi, bytecode: a.bytecode, parameter, feeLimit }));
    const hex41 = step.contractHex41;
    if (!hex41 || !(await chain.runtimeHash(hex41))) throw Error(`${name}: no runtime code at the deployed address`);
    return hex41;
  }

  async function call(label, targetHex41, iface, method, params) {
    return runStep(label, async () => {
      const sim = await chain.simulate(deployer.hex41, targetHex41, iface, method, params);
      if (!sim.ok) throw Error(`${label}: simulation reverted (${sim.reason}); not sent`);
      return chain.buildTrigger({ ownerHex41: deployer.hex41, targetHex41, data: sim.data, feeLimit });
    });
  }

  return { state, deploy, call };
}
