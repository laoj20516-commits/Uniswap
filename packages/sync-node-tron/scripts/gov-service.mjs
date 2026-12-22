// Governance service behind the local signer page (and the TRE rehearsal). It builds unsigned
// transactions, verifies each wallet signature against the chain's own signature-weight check, keeps
// the partially signed transaction between wallet switches, and relays the fully signed transaction
// once. It never sees a private key.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  ACTIONS,
  GOVERNANCE_ACCOUNT_MODE,
  GOVERNANCE_PERMISSION_ID,
  MIGRATE_ACTION,
  MSIG_FIRST_MODE,
  OPERATION_STATES,
  PHASES,
  SIGNING_WINDOW_MS,
  TIMELOCK_ROLES,
  appendsOneSignature,
  checkGovernanceTx,
  checkPermissionUpdateTx,
  governanceCalldata,
  governanceOperation,
} from './gov-core.mjs';
import {
  CANCEL_ACTION,
  MSIG_STEPS,
  REPLACE_OWNER_ACTION,
  TRANSFER_ACTION,
  TRANSFER_TOKENS,
  cancelProposal,
  checkSignerTx,
  formatAmount,
  identifyProposal,
  msigActions,
  multisigCalldata,
  multisigOperation,
  ownerChangeProblems,
  parseAmount,
  replaceOwnerProposal,
  transferProposal,
} from './msig-core.mjs';
import { checkAccountPermissions, permissionUpdateBody } from './tre-core.mjs';
import { IMPLEMENTATION_SLOT, INITIALIZABLE_SLOT, LEGACY_BUILD_ID, loadArtifacts, toEvm } from './chain.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { normalizeTronAddress, predictSpenderAddress } = require('./tron-address.cjs');

const VERSION_ABI = new ethers.Interface(['function version() view returns (string)']);
/** Governance-account actions in order; the last one hands the Timelock to the multisig. */
const GOV_ORDER = Object.freeze([...ACTIONS, MIGRATE_ACTION]);

const TRC20 = new ethers.Interface(['function balanceOf(address) view returns (uint256)']);

export function createGovService({
  chain, config, artifacts, manifestFile, msigManifestFile = null, pendingFile, logFile, broadcastEnabled, feeLimit, windowMs = SIGNING_WINDOW_MS,
  tokens = TRANSFER_TOKENS[config.network] ?? [],
}) {
  const abis = Object.fromEntries(Object.entries(artifacts).map(([k, a]) => [k, a.abi]));
  const T = artifacts.TimelockController.iface;
  const S = artifacts.SyncNodeMultisig.iface;
  // Current multisig owners per the config; equals `signers` until an owner replacement is executed.
  const multisigOwners = config.multisigOwners ?? config.signers;
  const signerSet = new Set(multisigOwners.map((s) => s.hex41));
  const msigFirst = config.mode === MSIG_FIRST_MODE;
  // Null in msig-first mode: no account ever holds the Timelock roles, so nothing needs a permission update.
  const gov = config.governance;
  const requireGovernanceAccount = () => {
    if (msigFirst) throw Error('This is a msig-first deployment: there is no governance account; every action goes through the multisig (/msig)');
  };

  const log = (entry) => {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    fs.appendFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n');
  };
  const readStore = () => (fs.existsSync(pendingFile) ? JSON.parse(fs.readFileSync(pendingFile, 'utf8')) : { current: null, history: [] });
  const writeStore = (s) => {
    fs.mkdirSync(path.dirname(pendingFile), { recursive: true });
    fs.writeFileSync(pendingFile, JSON.stringify(s, null, 2) + '\n');
  };
  const readManifest = () => {
    if (!fs.existsSync(manifestFile)) return null;
    const m = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    // Manifests written before deployment modes existed are governance-account deployments.
    m.mode ??= GOVERNANCE_ACCOUNT_MODE;
    if (m.mode !== config.mode || (!msigFirst && m.hex41?.governance !== gov.hex41) || (msigFirst && (m.hex41?.governance !== undefined || !m.hex41?.multisig))
      || JSON.stringify(m.signersHex41) !== JSON.stringify(config.signers.map((s) => s.hex41))) {
      throw Error('Manifest mode/governance/signers differ from the config');
    }
    if (!msigFirst && msigManifestFile && fs.existsSync(msigManifestFile)) {
      const x = JSON.parse(fs.readFileSync(msigManifestFile, 'utf8'));
      if (x.chainId !== m.chainId || x.hex41?.timelock !== m.hex41.timelock || x.hex41?.factory !== m.hex41.factory
        || JSON.stringify(x.ownersHex41) !== JSON.stringify(m.signersHex41) || x.threshold !== m.threshold) {
        throw Error('Multisig manifest does not belong to this deployment');
      }
      m.hex41.multisig = x.hex41.multisig;
      m.base58.multisig = x.base58.multisig;
      m.runtimeHashes.multisig = x.runtimeHash;
    }
    m.buildId ??= LEGACY_BUILD_ID;
    if (m.hex41.multisig) {
      // The factory's CREATE2 init code embeds the TRC1967Proxy creation code of the build it was deployed with.
      const proxyBytecode = '0x' + (m.buildId === artifacts.buildId ? artifacts : loadArtifacts(m.buildId)).TRC1967Proxy.bytecode;
      m.hex41.spender2 = predictSpenderAddress({ factory: m.hex41.factory, implementation: m.hex41.syncEngineV3, owner: m.hex41.nodeOwner, nonce: 1, proxyBytecode }).hex41;
      m.base58.spender2 = normalizeTronAddress(m.hex41.spender2).base58;
    }
    return m;
  };
  const requireManifest = () => {
    const m = readManifest();
    if (!m) throw Error(msigFirst ? 'No deployment manifest yet; run the deployer first' : 'No deployment manifest yet; run the deployer after the permission update');
    return m;
  };

  async function permissionStatus() {
    requireGovernanceAccount();
    const account = await chain.getAccount(gov.hex41);
    const ownerKeys = account?.owner_permission?.keys ?? [];
    if (!account?.owner_permission || (ownerKeys.length === 1 && String(ownerKeys[0].address).toLowerCase() === gov.hex41 && (account.active_permission ?? []).length <= 1)) {
      return { status: 'default', balanceSun: Number(account?.balance ?? 0), exists: !!account?.address };
    }
    const problems = checkAccountPermissions(account, { signers: config.signers.map((s) => s.base58), threshold: config.threshold });
    return { status: problems.length ? 'unexpected' : 'converted', problems, balanceSun: Number(account?.balance ?? 0), exists: true };
  }

  async function codeMatches(m) {
    const out = {};
    for (const [k, h] of Object.entries(m.runtimeHashes)) out[k] = (await chain.runtimeHash(m.hex41[k])) === h;
    return out;
  }

  async function opState(m, op) {
    const state = OPERATION_STATES[Number(await chain.view(m.hex41.timelock, T, 'getOperationState', [op.id]))] ?? 'unknown';
    const eta = Number(await chain.view(m.hex41.timelock, T, 'getTimestamp', [op.id]));
    return { op, state, eta: eta > 1 ? eta : null };
  }
  const operationState = (m, action) => opState(m, governanceOperation(ethers, { manifest: m, action, abis }));

  async function spenderStatus(m, spenderHex41 = m.hex41.spender) {
    const code = await chain.runtimeHash(spenderHex41);
    if (!code) return { exists: false };
    const impl = '41' + (await chain.storageAt(spenderHex41, IMPLEMENTATION_SLOT)).slice(-40);
    const initialized = Number(BigInt(await chain.storageAt(spenderHex41, INITIALIZABLE_SLOT)) & 0xffffffffffffffffn);
    const names = { [m.hex41.dataNode]: 'DataNode', [m.hex41.syncEngineV2]: 'SyncEngineV2', [m.hex41.syncEngineV3]: 'SyncEngineV3' };
    const version = await chain.view(spenderHex41, VERSION_ABI, 'version').catch(() => null);
    const D = artifacts.DataNode.iface;
    const owner = normalizeTronAddress(await chain.view(spenderHex41, D, 'owner')).hex41;
    const ops = normalizeTronAddress(await chain.view(spenderHex41, D, 'ops')).hex41;
    const factory = normalizeTronAddress(await chain.view(spenderHex41, D, 'factory')).hex41;
    return {
      exists: true, implementation: names[impl] ?? impl, initializedVersion: initialized, version,
      ownerIsNodeOwner: owner === m.hex41.nodeOwner, opsIsNodeOwner: ops === m.hex41.nodeOwner, factoryIsFactory: factory === m.hex41.factory,
    };
  }

  /** On-chain multisig configuration and who holds the Timelock roles. */
  async function multisigStatus(m) {
    const msig = m.hex41.multisig;
    const owners = [...(await chain.view(msig, S, 'getOwners'))].map((a) => '41' + a.slice(2).toLowerCase());
    const threshold = Number(await chain.view(msig, S, 'threshold'));
    const holds = async (who) => {
      const out = {};
      for (const r of TIMELOCK_ROLES) out[r] = await chain.view(m.hex41.timelock, T, 'hasRole', [ethers.id(r), toEvm(who)]);
      return out;
    };
    const roles = { multisig: await holds(msig), ...(msigFirst ? {} : { governance: await holds(m.hex41.governance) }) };
    // replaceOwner moves the last owner into the freed slot, so compare owner sets, not order.
    const sorted = (list) => JSON.stringify([...list].sort());
    return {
      address: m.base58.multisig,
      owners: owners.map((o) => normalizeTronAddress(o).base58),
      ownersHex41: owners,
      expectedOwners: multisigOwners.map((s) => s.base58),
      threshold,
      epoch: Number(await chain.view(msig, S, 'epoch')),
      configOk: owners.length === multisigOwners.length && sorted(owners) === sorted(multisigOwners.map((s) => s.hex41)) && threshold === config.threshold,
      roles,
      // True once the multisig alone holds the Timelock roles (from deployment in msig-first mode).
      migrated: TIMELOCK_ROLES.every((r) => roles.multisig[r] && !roles.governance?.[r]),
    };
  }

  async function listProposals(m, delay) {
    const n = Number(await chain.view(m.hex41.multisig, S, 'proposalCount'));
    const out = [];
    for (let id = 0; id < n; id += 1) {
      const [target, value, data, executed, confirmations] = await chain.view(m.hex41.multisig, S, 'getProposal', [id]);
      const confirmedBy = [];
      for (const s of multisigOwners) if (await chain.view(m.hex41.multisig, S, 'isConfirmedBy', [id, toEvm(s.hex41)])) confirmedBy.push(s.hex41);
      const match = identifyProposal(ethers, { target, value, data }, { manifest: m, abis, delay, tokens });
      out.push({ id, executed, confirmations: Number(confirmations), confirmedBy, target, value, data, match });
    }
    return out;
  }

  /** TRX and listed-token balances held by the multisig, in base units. */
  async function multisigBalances(m) {
    const out = { TRX: String((await chain.getAccount(m.hex41.multisig))?.balance ?? 0) };
    for (const t of tokens) out[t.symbol] = String(await chain.view(t.hex41, TRC20, 'balanceOf', [toEvm(m.hex41.multisig)]));
    return out;
  }

  /** Clears a finished or provably dead pending transaction; throws while one is still in flight. */
  async function settlePending() {
    const store = readStore();
    const p = store.current;
    if (!p) return store;
    let outcome = null;
    if (p.broadcast) {
      const s = await chain.chainStatus(p.tx.txID);
      if (s.status === 'SUCCESS' || s.status === 'FAILED') outcome = s.status;
      else if (s.status === 'PENDING') throw Error(`Transaction ${p.tx.txID} (${p.label}) is not yet in a block; wait and check the chain`);
      else if (Date.now() > p.tx.raw_data.expiration + 60_000) outcome = 'EXPIRED_NOT_FOUND';
      else throw Error(`Transaction ${p.tx.txID} (${p.label}) was sent but is not visible yet; check the chain before building anything new`);
    } else if (Date.now() > p.tx.raw_data.expiration) {
      outcome = 'EXPIRED_UNSENT';
    } else {
      throw Error(`Pending ${p.label} (${p.tx.txID}) is still being signed; finish it or discard it first`);
    }
    store.history.push({ ...p, outcome, settledAt: new Date().toISOString() });
    store.current = null;
    writeStore(store);
    log({ stage: 'settled', label: p.label, txID: p.tx.txID, outcome });
    return store;
  }

  function savePending(entry) {
    const store = readStore();
    store.current = entry;
    writeStore(store);
    log({ stage: 'built', label: entry.label, txID: entry.tx.txID, expiration: entry.tx.raw_data.expiration });
    return entry;
  }

  async function buildPermission() {
    requireGovernanceAccount();
    await chain.assertChain();
    await settlePending();
    const perm = await permissionStatus();
    if (perm.status !== 'default') throw Error(`Governance account permissions are already ${perm.status}; nothing to build`);
    const body = permissionUpdateBody({ account: gov.base58, signers: config.signers.map((s) => s.base58), threshold: config.threshold });
    const tx = await chain.buildPermissionUpdate(body, windowMs);
    const problems = checkPermissionUpdateTx(ethers, tx, { accountHex41: gov.hex41, signersHex41: config.signers.map((s) => s.hex41), threshold: config.threshold, nowMs: Date.now(), windowMs });
    if (problems.length) throw Error('Built permission update failed checks: ' + problems.join('; '));
    return savePending({ kind: 'permission', label: 'permission-update', tx, requiredSigner: gov.hex41, approved: [], createdAt: new Date().toISOString() });
  }

  async function buildGovernance(action, phase) {
    requireGovernanceAccount();
    if (!GOV_ORDER.includes(action) || !PHASES.includes(phase)) throw Error('Unknown action or phase');
    await chain.assertChain();
    const m = requireManifest();
    await settlePending();
    const perm = await permissionStatus();
    if (perm.status !== 'converted') throw Error('Governance account is not the expected 2-of-3 account: ' + (perm.problems ?? [perm.status]).join(', '));
    await requireCode(m);
    const index = GOV_ORDER.indexOf(action);
    if (index > 0 && (await operationState(m, GOV_ORDER[index - 1])).state !== 'Done') throw Error(`${GOV_ORDER[index - 1]} must be executed before ${action}`);
    if (action === MIGRATE_ACTION) {
      if (!m.hex41.multisig) throw Error('Deploy the multisig first (node scripts/nile-deploy-multisig.mjs --execute)');
      const ms = await multisigStatus(m);
      if (!ms.configOk) throw Error(configMismatch(ms));
    }
    const { op, state, eta } = await operationState(m, action);
    if ((await chain.view(m.hex41.timelock, T, 'hashOperationBatch', [op.targets, op.values, op.payloads, op.predecessor, op.salt])) !== op.id) throw Error('Local operation id differs from the Timelock');
    if (phase === 'schedule' && state !== 'Unset') throw Error(`${action} is already ${state}`);
    if (phase === 'execute' && state !== 'Ready') {
      throw Error(state === 'Waiting' ? `${action} is waiting until ${new Date(eta * 1000).toISOString()} (chain time)` : `${action} is ${state}; nothing to execute`);
    }
    const delay = Number(await chain.view(m.hex41.timelock, T, 'getMinDelay'));
    const data = governanceCalldata(ethers, { abis, op, phase, delay });
    const method = phase === 'schedule' ? 'scheduleBatch' : 'executeBatch';
    const args = phase === 'schedule' ? [op.targets, op.values, op.payloads, op.predecessor, op.salt, delay] : [op.targets, op.values, op.payloads, op.predecessor, op.salt];
    const sim = await chain.simulate(gov.hex41, m.hex41.timelock, T, method, args);
    if (!sim.ok) throw Error(`${action}/${phase}: simulation from the governance account reverted (${sim.reason}); not built`);
    const tx = await chain.buildTrigger({ ownerHex41: gov.hex41, targetHex41: m.hex41.timelock, data, feeLimit, permissionId: GOVERNANCE_PERMISSION_ID, windowMs });
    const problems = checkGovernanceTx(ethers, tx, { governanceHex41: gov.hex41, timelockHex41: m.hex41.timelock, data, feeLimit, nowMs: Date.now(), windowMs });
    if (problems.length) throw Error('Built governance call failed checks: ' + problems.join('; '));
    return savePending({
      kind: 'governance', label: `${action}/${phase}`, action, phase, operationId: op.id, calls: op.calls, simulatedEnergy: sim.energy,
      tx, approved: [], createdAt: new Date().toISOString(),
    });
  }

  async function requireCode(m) {
    const codes = await codeMatches(m);
    const bad = Object.entries(codes).filter(([, ok]) => !ok).map(([k]) => k);
    if (bad.length) throw Error('Deployed code differs from the manifest: ' + bad.join(', '));
  }

  const configMismatch = (ms) => `Multisig owners/threshold on chain (${ms.owners.join(', ')}; threshold ${ms.threshold}) differ from the config `
    + `(multisigOwners ${ms.expectedOwners.join(', ')}; threshold ${config.threshold}). If an owner replacement was executed, `
    + 'check the on-chain owners, set multisigOwners in the config to them and restart the service';

  /** Throws unless the replacement still applies to the on-chain owners and the new signer is not a contract. */
  async function requireOwnerChange(ms, ownerChange) {
    const problems = ownerChangeProblems(ownerChange, ms.ownersHex41);
    if (await chain.runtimeHash(ownerChange.newOwnerHex41)) problems.push('the new signer is a contract');
    if (problems.length) throw Error(`${ownerChangeLabel(ownerChange)}: ${problems.join('; ')}`);
  }

  /** Executing an owner replacement starts a new epoch, which voids confirmations on every other open proposal. */
  const epochWarnings = (proposals, exceptId = null) => {
    const affected = proposals.filter((p) => !p.executed && p.id !== exceptId && p.confirmations > 0).map((p) => '#' + p.id);
    return affected.length
      ? [`Executing this owner replacement starts a new multisig epoch: confirmations on ${affected.join(', ')} stop counting and must be given again by the current owners`]
      : [];
  };

  async function timelockOperationState(m, operationId) {
    return OPERATION_STATES[Number(await chain.view(m.hex41.timelock, T, 'getOperationState', [operationId]))] ?? 'unknown';
  }

  /**
   * One signer's transaction to the multisig. `submit` proposes the Timelock call for action/phase (after
   * the migration), a transfer of multisig funds (asset / recipient / amount), a Timelock cancel of a
   * queued operation (operationId) or the replacement of one owner (ownerChange.oldOwner / newOwner).
   * `confirm` / `execute` act on an existing proposal only if it is byte for byte one of those;
   * `revoke` withdraws this wallet's own confirmation from any pending proposal.
   */
  async function buildMultisig({ signer, step, action = null, phase = null, proposalId = null, transfer = null, operationId = null, ownerChange = null }) {
    if (!MSIG_STEPS.includes(step)) throw Error('Unknown multisig step');
    const signerHex41 = normalizeTronAddress(signer)?.hex41;
    if (!signerHex41 || !signerSet.has(signerHex41)) throw Error('Connect wallet A, B or C (or a replacement listed in multisigOwners) to sign multisig transactions');
    await chain.assertChain();
    const m = requireManifest();
    if (!m.hex41.multisig) throw Error('Multisig is not deployed yet');
    await settlePending();
    await requireCode(m);
    const ms = await multisigStatus(m);
    if (!ms.configOk) throw Error(configMismatch(ms));
    const delay = Number(await chain.view(m.hex41.timelock, T, 'getMinDelay'));
    const proposals = await listProposals(m, delay);

    let target;
    if (step === 'submit' && action === CANCEL_ACTION) {
      if (!ms.roles.multisig.CANCELLER_ROLE) {
        throw Error(msigFirst ? 'The multisig does not hold the Timelock canceller role' : `The multisig does not hold the Timelock canceller role yet; run ${MIGRATE_ACTION} from the governance account first`);
      }
      const proposal = cancelProposal(ethers, { manifest: m, abis, operationId });
      const id = proposal.cancel.operationId;
      const opStateName = await timelockOperationState(m, id);
      if (opStateName !== 'Waiting' && opStateName !== 'Ready') throw Error(`Timelock operation ${id} is ${opStateName}; only a Waiting or Ready operation can be cancelled`);
      const open = proposals.find((p) => !p.executed && p.match?.kind === 'cancel' && p.match.operationId === id);
      if (open) throw Error(`Proposal #${open.id} already cancels ${id}; confirm or execute it instead`);
      const inTimelock = await chain.simulate(m.hex41.multisig, m.hex41.timelock, T, 'cancel', [id]);
      if (!inTimelock.ok) throw Error(`${cancelLabel(proposal.cancel)}: the Timelock would reject this call from the multisig (${inTimelock.reason}); not built`);
      target = {
        label: `multisig ${cancelLabel(proposal.cancel)} submit`, action: CANCEL_ACTION, phase: null, operationId: id, calls: ['cancel'], cancel: proposal.cancel,
        data: multisigCalldata(ethers, { abis, step, targetHex41: proposal.target, value: proposal.value, data: proposal.data }),
      };
    } else if (step === 'submit' && action === REPLACE_OWNER_ACTION) {
      const oldOwner = normalizeTronAddress(String(ownerChange?.oldOwner ?? ''));
      const newOwner = normalizeTronAddress(String(ownerChange?.newOwner ?? ''));
      if (!oldOwner) throw Error('Replaced signer is not a TRON address');
      if (!newOwner) throw Error('New signer is not a TRON address');
      const proposal = replaceOwnerProposal(ethers, { manifest: m, abis, oldOwnerHex41: oldOwner.hex41, newOwnerHex41: newOwner.hex41 });
      await requireOwnerChange(ms, proposal.ownerChange);
      const same = proposals.find((p) => !p.executed && p.match?.kind === 'ownerChange'
        && p.match.ownerChange.oldOwnerHex41 === oldOwner.hex41 && p.match.ownerChange.newOwnerHex41 === newOwner.hex41);
      if (same) throw Error(`Proposal #${same.id} already carries this owner replacement; confirm or execute it instead`);
      const selfCall = await chain.simulate(m.hex41.multisig, m.hex41.multisig, S, 'replaceOwner', [toEvm(oldOwner.hex41), toEvm(newOwner.hex41)]);
      if (!selfCall.ok) throw Error(`${ownerChangeLabel(proposal.ownerChange)}: the multisig would reject this change (${selfCall.reason}); not built`);
      target = {
        label: `multisig ${ownerChangeLabel(proposal.ownerChange)} submit`, action: REPLACE_OWNER_ACTION, phase: null, operationId: null, calls: ['replaceOwner'],
        ownerChange: proposal.ownerChange, warnings: epochWarnings(proposals),
        data: multisigCalldata(ethers, { abis, step, targetHex41: proposal.target, value: proposal.value, data: proposal.data }),
      };
    } else if (step === 'submit' && action === TRANSFER_ACTION) {
      const asset = String(transfer?.asset ?? '');
      const decimals = asset === 'TRX' ? 6 : tokens.find((t) => t.symbol === asset)?.decimals;
      if (decimals === undefined) throw Error('Asset is not TRX or a listed token');
      const recipient = normalizeTronAddress(String(transfer?.recipient ?? ''));
      if (!recipient) throw Error('Recipient is not a TRON address');
      const amount = parseAmount(transfer?.amount, decimals);
      const proposal = transferProposal(ethers, { manifest: m, asset, recipientHex41: recipient.hex41, amount, tokens });
      const balance = BigInt((await multisigBalances(m))[asset]);
      if (balance < amount) throw Error(`The multisig holds ${formatAmount(balance, decimals)} ${asset}, less than ${formatAmount(amount, decimals)}`);
      const same = proposals.find((p) => !p.executed && p.match?.kind === 'transfer' && p.match.transfer.recipientHex41 === recipient.hex41
        && p.match.transfer.asset === asset && p.match.transfer.amount === amount.toString());
      if (same) throw Error(`Proposal #${same.id} already carries this transfer; confirm or execute it instead`);
      target = {
        label: `multisig ${transferLabel(proposal.transfer)} submit`, action: TRANSFER_ACTION, phase: null, operationId: null, calls: null, transfer: proposal.transfer,
        data: multisigCalldata(ethers, { abis, step, targetHex41: proposal.target, value: proposal.value, data: proposal.data }),
      };
    } else if (step === 'submit') {
      const actions = msigActions(m);
      if (!actions.includes(action) || !PHASES.includes(phase)) throw Error('Unknown action or phase');
      if (!ms.migrated) {
        throw Error(msigFirst ? 'The multisig does not hold the Timelock roles; this deployment does not match msig-first' : `The Timelock roles are not with the multisig yet; run ${MIGRATE_ACTION} from the governance account first`);
      }
      const index = actions.indexOf(action);
      if (index > 0 && (await opState(m, multisigOperation(ethers, { manifest: m, action: actions[index - 1], abis }))).state !== 'Done') {
        throw Error(`${actions[index - 1]} must be executed before ${action}`);
      }
      const { op, state, eta } = await opState(m, multisigOperation(ethers, { manifest: m, action, abis }));
      if (phase === 'schedule' && state !== 'Unset') throw Error(`${action} is already ${state}`);
      if (phase === 'execute' && state !== 'Ready') {
        throw Error(state === 'Waiting' ? `${action} is waiting until ${new Date(eta * 1000).toISOString()} (chain time)` : `${action} is ${state}; nothing to execute`);
      }
      const inner = governanceCalldata(ethers, { abis, op, phase, delay });
      const open = proposals.find((p) => !p.executed && p.match?.action === action && p.match?.phase === phase);
      if (open) throw Error(`Proposal #${open.id} already carries ${action}/${phase}; confirm or execute it instead`);
      const method = phase === 'schedule' ? 'scheduleBatch' : 'executeBatch';
      const args = phase === 'schedule' ? [op.targets, op.values, op.payloads, op.predecessor, op.salt, delay] : [op.targets, op.values, op.payloads, op.predecessor, op.salt];
      const inTimelock = await chain.simulate(m.hex41.multisig, m.hex41.timelock, T, method, args);
      if (!inTimelock.ok) throw Error(`${action}/${phase}: the Timelock would reject this call from the multisig (${inTimelock.reason}); not built`);
      target = { label: `multisig ${action}/${phase} submit`, action, phase, operationId: op.id, calls: op.calls, data: multisigCalldata(ethers, { abis, step, targetHex41: m.hex41.timelock, data: inner }) };
    } else {
      const p = proposals.find((x) => x.id === proposalId);
      if (!p) throw Error(`Unknown proposal #${proposalId}`);
      if (p.executed) throw Error(`Proposal #${p.id} is already executed`);
      if (step === 'revoke') {
        if (!p.confirmedBy.includes(signerHex41)) throw Error(`This wallet has not confirmed proposal #${p.id}`);
      } else {
        if (!p.match) throw Error(`Proposal #${p.id} is not a recognised governance call or transfer, cancel or owner replacement; refusing to ${step} it`);
        if (step === 'confirm' && p.confirmedBy.includes(signerHex41)) throw Error(`This wallet already confirmed proposal #${p.id}`);
        if (step === 'execute' && p.confirmations < ms.threshold) throw Error(`Proposal #${p.id} has ${p.confirmations}/${ms.threshold} confirmations`);
        if (p.match.kind === 'ownerChange') await requireOwnerChange(ms, p.match.ownerChange);
        if (step === 'execute' && p.match.kind === 'cancel') {
          const opStateName = await timelockOperationState(m, p.match.operationId);
          if (opStateName !== 'Waiting' && opStateName !== 'Ready') throw Error(`Timelock operation ${p.match.operationId} is ${opStateName}; nothing to cancel with proposal #${p.id}`);
        }
        if (step === 'execute' && p.match.kind === 'transfer') {
          // A token whose transfer returns false would let execute succeed without moving funds.
          const t = p.match.transfer;
          const balance = BigInt((await multisigBalances(m))[t.asset]);
          if (balance < BigInt(t.amount)) throw Error(`The multisig holds ${formatAmount(balance, t.decimals)} ${t.symbol}, less than ${formatAmount(t.amount, t.decimals)}; not executing proposal #${p.id}`);
        }
      }
      target = {
        label: `multisig ${p.match ? describe(p.match) : 'unrecognised proposal'} ${step} #${p.id}`,
        action: p.match?.action ?? null, phase: p.match?.phase ?? null, operationId: p.match?.operationId ?? null, calls: p.match?.calls ?? null,
        transfer: p.match?.transfer ?? null, cancel: p.match?.cancel ?? null, ownerChange: p.match?.ownerChange ?? null,
        warnings: p.match?.kind === 'ownerChange' && step !== 'revoke' ? epochWarnings(proposals, p.id) : [],
        data: multisigCalldata(ethers, { abis, step, proposalId: p.id }),
      };
    }

    const args = step === 'submit' ? S.decodeFunctionData('submit', target.data) : [proposalId];
    const sim = await chain.simulate(signerHex41, m.hex41.multisig, S, step, [...args]);
    if (!sim.ok) throw Error(`${target.label}: simulation from the signer reverted (${sim.reason}); not built`);
    const tx = await chain.buildTrigger({ ownerHex41: signerHex41, targetHex41: m.hex41.multisig, data: target.data, feeLimit, windowMs });
    const problems = checkSignerTx(ethers, tx, { signerHex41, multisigHex41: m.hex41.multisig, data: target.data, feeLimit, nowMs: Date.now(), windowMs });
    if (problems.length) throw Error('Built multisig call failed checks: ' + problems.join('; '));
    return savePending({
      kind: 'multisig', label: target.label, step, action: target.action, phase: target.phase, proposalId: step === 'submit' ? null : proposalId,
      operationId: target.operationId, calls: target.calls, transfer: target.transfer ?? null, cancel: target.cancel ?? null, ownerChange: target.ownerChange ?? null,
      warnings: target.warnings ?? [], simulatedEnergy: sim.energy, tx, requiredSigner: signerHex41, approved: [], createdAt: new Date().toISOString(),
    });
  }

  const base58 = (hex41) => normalizeTronAddress(hex41).base58;
  const transferLabel = (t) => `transfer ${formatAmount(t.amount, t.decimals)} ${t.symbol} → ${base58(t.recipientHex41)}`;
  const cancelLabel = (c) => `cancel ${c.action ?? 'unknown operation'} ${c.operationId}`;
  const ownerChangeLabel = (o) => `replace-owner ${base58(o.oldOwnerHex41)} → ${base58(o.newOwnerHex41)}`;
  const describe = (match) => {
    if (match.kind === 'transfer') return transferLabel(match.transfer);
    if (match.kind === 'cancel') return cancelLabel(match.cancel);
    if (match.kind === 'ownerChange') return ownerChangeLabel(match.ownerChange);
    return `${match.action}/${match.phase}`;
  };
  const publicTransfer = (t) => (t ? { ...t, recipient: base58(t.recipientHex41), amountText: formatAmount(t.amount, t.decimals) } : null);
  const publicOwnerChange = (o) => (o ? { ...o, oldOwner: base58(o.oldOwnerHex41), newOwner: base58(o.newOwnerHex41) } : null);

  function current(txID) {
    const store = readStore();
    const p = store.current;
    if (!p || p.tx.txID !== txID) throw Error('No pending transaction with that txID');
    return { store, p };
  }

  /** Accepts a wallet's signed copy only if it appends exactly one new, authorized signer. */
  async function submitSignature({ txID, signed }) {
    const { store, p } = current(txID);
    if (p.broadcast) throw Error('Already broadcast; no more signatures');
    if (Date.now() > p.tx.raw_data.expiration - 10_000) throw Error('Pending transaction has expired; discard it and build again');
    if (!appendsOneSignature(p.tx, signed)) throw Error('Signed copy must be the same transaction with exactly one signature appended');
    const w = await chain.signWeight({ txID: signed.txID, raw_data: signed.raw_data, raw_data_hex: signed.raw_data_hex, signature: signed.signature, visible: false });
    // ENOUGH_PERMISSION is enum value 0, which protobuf JSON omits: an empty result object means "enough".
    const code = w?.result ? w.result.code ?? 'ENOUGH_PERMISSION' : 'UNKNOWN';
    if (code !== 'ENOUGH_PERMISSION' && code !== 'NOT_ENOUGH_PERMISSION') throw Error(`Chain rejected the signatures: ${code} ${w?.result?.message ?? ''}`.trim());
    const currentWeight = Number(w.current_weight ?? 0);
    const threshold = Number(w.permission?.threshold ?? 0);
    if (!(threshold > 0) || (code === 'ENOUGH_PERMISSION') !== (currentWeight >= threshold)) throw Error('Inconsistent signature weight from the node');
    const approved = (w.approved_list ?? []).map((a) => String(a).toLowerCase());
    if (approved.length !== signed.signature.length || new Set(approved).size !== approved.length) throw Error('Each signature must come from a different authorized key');
    if (p.kind === 'permission' && !(approved.length === 1 && approved[0] === p.requiredSigner)) throw Error('Only the governance account itself can sign its permission update');
    if (p.kind === 'governance') {
      if (Number(w.permission?.id ?? -1) !== GOVERNANCE_PERMISSION_ID) throw Error('Signature weight was not evaluated against active permission 2');
      if (!approved.every((a) => signerSet.has(a))) throw Error('A signature is not from signer A, B or C');
    }
    if (p.kind === 'multisig') {
      // The owner permission is id 0, which protobuf JSON omits.
      if (Number(w.permission?.id ?? 0) !== 0) throw Error('Signature weight was not evaluated against the owner permission');
      if (!(approved.length === 1 && approved[0] === p.requiredSigner)) throw Error('Only the wallet this transaction was built for can sign it');
    }
    p.tx = signed;
    p.approved = approved;
    p.weight = { current: currentWeight, threshold, enough: code === 'ENOUGH_PERMISSION' };
    writeStore(store);
    log({ stage: 'signature', label: p.label, txID, signer: approved.at(-1), weight: p.weight });
    return publicPending(p);
  }

  /** Sends the fully signed transaction exactly once; the outcome is then only read from the chain. */
  async function broadcast({ txID }) {
    if (!broadcastEnabled) throw Error('Broadcast is disabled; restart the service with --enable-broadcast');
    const { store, p } = current(txID);
    if (p.broadcast) throw Error(`Already sent at ${p.broadcast.at}; checking the chain only, never resending`);
    if (!p.weight?.enough) throw Error(`Not enough signatures (${p.weight?.current ?? 0}/${p.weight?.threshold ?? '?'})`);
    if (Date.now() > p.tx.raw_data.expiration - 5_000) throw Error('Transaction has expired; discard it and build again');
    await chain.assertChain();
    p.broadcast = { at: new Date().toISOString() };
    writeStore(store);
    log({ stage: 'broadcast-sending', label: p.label, txID });
    const response = await chain.broadcastOnce(p.tx);
    p.broadcast.response = response;
    writeStore(store);
    log({ stage: 'broadcast', label: p.label, txID, response });
    return { txID, response };
  }

  async function receipt(txID) {
    const s = await chain.chainStatus(txID);
    const store = readStore();
    if (store.current?.tx.txID === txID && (s.status === 'SUCCESS' || s.status === 'FAILED')) await settlePending();
    return s;
  }

  function discard({ txID }) {
    const { store, p } = current(txID);
    if (p.broadcast) throw Error('Already sent; it cannot be discarded, only checked on chain');
    store.history.push({ ...p, outcome: 'DISCARDED', settledAt: new Date().toISOString() });
    store.current = null;
    writeStore(store);
    log({ stage: 'discarded', label: p.label, txID });
    return { ok: true };
  }

  function publicPending(p) {
    if (!p) return null;
    return {
      kind: p.kind, label: p.label, action: p.action ?? null, phase: p.phase ?? null, operationId: p.operationId ?? null, calls: p.calls ?? null,
      step: p.step ?? null, proposalId: p.proposalId ?? null, requiredSigner: p.requiredSigner ? normalizeTronAddress(p.requiredSigner).base58 : null,
      transfer: publicTransfer(p.transfer), cancel: p.cancel ?? null, ownerChange: publicOwnerChange(p.ownerChange), warnings: p.warnings ?? [],
      simulatedEnergy: p.simulatedEnergy ?? null, tx: p.tx, approved: p.approved.map((a) => normalizeTronAddress(a).base58),
      weight: p.weight ?? null, broadcast: p.broadcast ?? null, expiration: p.tx.raw_data.expiration, createdAt: p.createdAt,
    };
  }

  async function state() {
    const block = await chain.latestBlock();
    const m = readManifest();
    let governance = null;
    if (!msigFirst) {
      const perm = await permissionStatus();
      governance = { address: gov.base58, permission: perm.status, problems: perm.problems ?? [], balanceTrx: perm.balanceSun / 1e6 };
    }
    const out = {
      chainTimeUtc: new Date(block.timestampMs).toISOString(),
      blockNumber: block.number,
      mode: config.mode,
      governance,
      deployed: !!m,
      pending: publicPending(readStore().current),
    };
    if (m) {
      out.codeMatches = await codeMatches(m);
      const show = ({ op, state: s, eta }) => ({ state: s, etaUtc: eta ? new Date(eta * 1000).toISOString() : null, operationId: op.id, calls: op.calls });
      if (!msigFirst) {
        out.actions = {};
        for (const action of GOV_ORDER) {
          if (action === MIGRATE_ACTION && !m.hex41.multisig) out.actions[action] = { state: 'needs-multisig' };
          else out.actions[action] = show(await operationState(m, action));
        }
      }
      out.spender = { address: m.base58.spender, ...(await spenderStatus(m)) };
      if (m.hex41.multisig) {
        const delay = Number(await chain.view(m.hex41.timelock, T, 'getMinDelay'));
        const actions = {};
        for (const action of msigActions(m)) actions[action] = show(await opState(m, multisigOperation(ethers, { manifest: m, action, abis })));
        const proposals = (await listProposals(m, delay)).map((p) => ({
          id: p.id, executed: p.executed, confirmations: p.confirmations, confirmedBy: p.confirmedBy.map((a) => normalizeTronAddress(a).base58),
          recognised: !!p.match, action: p.match?.action ?? null, phase: p.match?.phase ?? null, transfer: publicTransfer(p.match?.transfer),
          cancel: p.match?.cancel ?? null, ownerChange: publicOwnerChange(p.match?.ownerChange),
        }));
        const balances = await multisigBalances(m);
        const { ownersHex41: _hex, ...status } = await multisigStatus(m);
        out.multisig = {
          ...status, timelockDelaySeconds: delay, actions, proposals,
          balances: Object.fromEntries(Object.entries(balances).map(([k, v]) => [k, formatAmount(v, k === 'TRX' ? 6 : tokens.find((t) => t.symbol === k).decimals)])),
          tokens: tokens.map((t) => ({ symbol: t.symbol, address: t.base58, decimals: t.decimals })),
          spender2: { address: m.base58.spender2, ...(await spenderStatus(m, m.hex41.spender2)) },
        };
      }
    }
    return out;
  }

  return {
    abis, readManifest, permissionStatus, buildPermission, buildGovernance, buildMultisig, submitSignature, broadcast, receipt, discard, state,
    publicPending: () => publicPending(readStore().current),
  };
}
