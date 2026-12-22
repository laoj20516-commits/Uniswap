// Pure contract-multisig checks shared by the governance service (Node) and the signer page (browser).
// After the Timelock roles move to SyncNodeMultisig, each signer sends an ordinary TriggerSmartContract
// from its own account (owner permission, one signature) to submit / confirm / execute / revoke a
// proposal. A proposal is either a Timelock call (governance) or a TRX / listed-token transfer of funds
// held by the multisig, a Timelock cancel of a queued operation, or a replacement of one multisig owner.
// No account permission changes are involved.
import {
  ACTIONS,
  MIGRATE_ACTION,
  MSIG_FIRST_MODE,
  PHASES,
  SIGNING_WINDOW_MS,
  checkEnvelope,
  governanceCalldata,
  governanceOperation,
  hashOperationBatch,
  hex41ToEvm,
  migrationOperation,
} from './gov-core.mjs';

export const MSIG_STEPS = Object.freeze(['submit', 'confirm', 'execute', 'revoke']);
/** Governance actions run through the multisig after the migration, in order. */
export const MSIG_ACTIONS = Object.freeze(['create-node-2']);
/** In a msig-first deployment the multisig runs every governance action, in this order. */
export const MSIG_FIRST_ACTIONS = Object.freeze(['create', 'upgrade-v2', 'upgrade-v3', 'create-node-2']);
export const isMsigFirst = (manifest) => manifest?.mode === MSIG_FIRST_MODE;
export const msigActions = (manifest) => (isMsigFirst(manifest) ? MSIG_FIRST_ACTIONS : MSIG_ACTIONS);
export const TRANSFER_ACTION = 'transfer';
/** Timelock `cancel(id)` of a Waiting / Ready operation (the multisig holds CANCELLER_ROLE). */
export const CANCEL_ACTION = 'cancel';
/** Multisig self-call `replaceOwner(old, new)`; the threshold stays, the epoch advances. */
export const REPLACE_OWNER_ACTION = 'replace-owner';
/** Tokens a transfer proposal may move, per network; TRX is always allowed. */
export const TRANSFER_TOKENS = Object.freeze({
  nile: Object.freeze([Object.freeze({ symbol: 'USDT', base58: 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf', hex41: '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f', decimals: 6 })]),
});
const TRX_DECIMALS = 6;
const TRC20_TRANSFER = ['function transfer(address to, uint256 amount) returns (bool)'];

const strip0x = (hex) => String(hex ?? '').replace(/^0x/i, '').toLowerCase();
const HEX41 = /^41[0-9a-f]{40}$/;
const ZERO_HEX41 = '41' + '0'.repeat(40);
const BYTES32 = /^0x[0-9a-f]{64}$/;
/** Deployment contracts that can never be a multisig owner. */
const CONTRACT_KEYS = Object.freeze(['timelock', 'factory', 'dataNode', 'syncEngineV2', 'syncEngineV3', 'spender', 'spender2', 'multisig']);

/**
 * Timelock batch for a multisig action. `create-node-2` deploys the node owner's second node through the
 * Factory (CREATE2, nonce 1). Its predecessor is the migration (governance-account mode). In msig-first
 * mode, create / upgrade-v2 / upgrade-v3 carry the same calls as the governance-account batches, and each
 * action names the previous one as predecessor, so the Timelock itself refuses to execute out of order.
 */
export function multisigOperation(ethers, { manifest, action, abis }) {
  const m = manifest.hex41;
  if (!m.multisig) throw Error('Multisig is not deployed yet');
  const actions = msigActions(manifest);
  const index = actions.indexOf(action);
  if (index < 0) throw Error('Unknown multisig action ' + action);
  let predecessor;
  if (!isMsigFirst(manifest)) predecessor = migrationOperation(ethers, { manifest, abis }).id;
  else predecessor = index === 0 ? ethers.ZeroHash : multisigOperation(ethers, { manifest, action: actions[index - 1], abis }).id;
  let base;
  if (action === 'create-node-2') {
    const factory = new ethers.Interface(abis.SyncNodeFactory);
    base = {
      targets: [hex41ToEvm(m.factory)],
      values: [0n],
      payloads: [factory.encodeFunctionData('createSpender', [hex41ToEvm(m.nodeOwner)])],
      salt: ethers.id(`sync-node-tron/${manifest.network}/${m.factory}/multisig/${m.multisig}/${action}`),
      calls: ['createSpender'],
    };
  } else {
    base = governanceOperation(ethers, { manifest, action, abis });
  }
  const op = { targets: base.targets, values: base.values, payloads: base.payloads, predecessor, salt: base.salt };
  return { ...op, id: hashOperationBatch(ethers, op), calls: base.calls };
}

/** Every Timelock call a multisig proposal may legitimately carry, with the current Timelock delay. */
export function expectedProposals(ethers, { manifest, abis, delay }) {
  return msigActions(manifest).flatMap((action) => {
    const op = multisigOperation(ethers, { manifest, action, abis });
    return PHASES.map((phase) => ({ kind: 'governance', action, phase, operationId: op.id, calls: op.calls, data: governanceCalldata(ethers, { abis, op, phase, delay }) }));
  });
}

/** Timelock operation ids this deployment knows by name (governance-account batches and multisig actions). */
export function knownOperations(ethers, { manifest, abis }) {
  const out = new Map();
  if (!isMsigFirst(manifest)) {
    for (const action of ACTIONS) out.set(governanceOperation(ethers, { manifest, action, abis }).id, action);
    if (manifest.hex41.multisig) out.set(migrationOperation(ethers, { manifest, abis }).id, MIGRATE_ACTION);
  }
  if (manifest.hex41.multisig) for (const action of msigActions(manifest)) out.set(multisigOperation(ethers, { manifest, action, abis }).id, action);
  return out;
}

/**
 * The proposal (target, value, data) that cancels Timelock operation `operationId`. Any id is encodable so
 * an unexpected queued operation can be cancelled too; `cancel.action` names it when the deployment knows it.
 */
export function cancelProposal(ethers, { manifest, abis, operationId }) {
  const id = String(operationId ?? '').toLowerCase();
  if (!BYTES32.test(id) || id === ethers.ZeroHash) throw Error('operationId must be a non-zero 32-byte hex value (0x + 64 hex)');
  const data = new ethers.Interface(abis.TimelockController).encodeFunctionData('cancel', [id]);
  return { target: strip0x(manifest.hex41.timelock), value: 0n, data, cancel: { operationId: id, action: knownOperations(ethers, { manifest, abis }).get(id) ?? null } };
}

/**
 * The proposal that replaces multisig owner `oldOwnerHex41` with `newOwnerHex41` (a self-call on the
 * multisig). Whether the old owner is current and the new one is not depends on chain state: see
 * `ownerChangeProblems`.
 */
export function replaceOwnerProposal(ethers, { manifest, abis, oldOwnerHex41, newOwnerHex41 }) {
  const oldOwner = strip0x(oldOwnerHex41);
  const newOwner = strip0x(newOwnerHex41);
  if (!HEX41.test(oldOwner) || oldOwner === ZERO_HEX41) throw Error('Replaced signer is not a TRON address');
  if (!HEX41.test(newOwner) || newOwner === ZERO_HEX41) throw Error('New signer is not a TRON address');
  if (oldOwner === newOwner) throw Error('New signer must differ from the signer it replaces');
  if (CONTRACT_KEYS.some((k) => strip0x(manifest.hex41[k]) === newOwner)) throw Error('New signer must not be a deployment contract or the multisig itself');
  const data = new ethers.Interface(abis.SyncNodeMultisig).encodeFunctionData('replaceOwner', [hex41ToEvm(oldOwner), hex41ToEvm(newOwner)]);
  return { target: strip0x(manifest.hex41.multisig), value: 0n, data, ownerChange: { oldOwnerHex41: oldOwner, newOwnerHex41: newOwner } };
}

/** Why an owner replacement cannot apply to the multisig's current owners (hex41); empty when it can. */
export function ownerChangeProblems({ oldOwnerHex41, newOwnerHex41 }, ownersHex41) {
  const owners = ownersHex41.map(strip0x);
  const problems = [];
  if (!owners.includes(strip0x(oldOwnerHex41))) problems.push('the replaced signer is not a current multisig owner');
  if (owners.includes(strip0x(newOwnerHex41))) problems.push('the new signer is already a multisig owner');
  return problems;
}

/** Decimal string → base units. Strict: digits, optional fraction within `decimals`, result > 0. */
export function parseAmount(text, decimals) {
  const s = String(text ?? '').trim();
  const m = /^(\d{1,30})(?:\.(\d+))?$/.exec(s);
  if (!m || (m[2] !== undefined && m[2].length > decimals)) throw Error(`Amount must be a positive number with at most ${decimals} decimals`);
  const units = BigInt(m[1]) * 10n ** BigInt(decimals) + BigInt((m[2] ?? '').padEnd(decimals, '0') || '0');
  if (units <= 0n) throw Error('Amount must be greater than zero');
  return units;
}

export function formatAmount(units, decimals) {
  const v = BigInt(units);
  const base = 10n ** BigInt(decimals);
  const frac = (v % base).toString().padStart(decimals, '0').replace(/0+$/, '');
  return (v / base).toString() + (frac ? '.' + frac : '');
}

function assetInfo(asset, tokens) {
  if (asset === 'TRX') return { asset: 'TRX', symbol: 'TRX', decimals: TRX_DECIMALS, tokenHex41: null };
  const t = tokens.find((x) => x.symbol === asset);
  if (!t) throw Error('Asset is not TRX or a listed token');
  return { asset: t.symbol, symbol: t.symbol, decimals: t.decimals, tokenHex41: t.hex41 };
}

/**
 * The proposal (target, value, data) that moves `amount` base units of `asset` from the multisig to
 * `recipientHex41`. TRX: plain value call with empty data. Token: `transfer(recipient, amount)` on the token.
 */
export function transferProposal(ethers, { manifest, asset, recipientHex41, amount, tokens }) {
  const info = assetInfo(asset, tokens);
  const to = strip0x(recipientHex41);
  if (!HEX41.test(to) || to === ZERO_HEX41) throw Error('Recipient is not a TRON address');
  if (to === strip0x(manifest.hex41.multisig)) throw Error('Recipient must not be the multisig itself');
  if (info.tokenHex41 && to === info.tokenHex41) throw Error('Recipient must not be the token contract');
  const units = BigInt(amount);
  if (units <= 0n) throw Error('Amount must be greater than zero');
  const transfer = { ...info, recipientHex41: to, amount: units.toString() };
  if (!info.tokenHex41) return { target: to, value: units, data: '0x', transfer };
  const data = new ethers.Interface(TRC20_TRANSFER).encodeFunctionData('transfer', [hex41ToEvm(to), units]);
  return { target: info.tokenHex41, value: 0n, data, transfer };
}

function identifyTransfer(ethers, proposal, { manifest, tokens }) {
  const target = '41' + strip0x(proposal?.target).slice(-40);
  const value = BigInt(proposal?.value ?? 0);
  const data = strip0x(proposal?.data);
  try {
    let expected;
    if (data === '') {
      expected = transferProposal(ethers, { manifest, asset: 'TRX', recipientHex41: target, amount: value, tokens });
    } else {
      const token = tokens.find((t) => t.hex41 === target);
      if (!token || value !== 0n) return null;
      const [to, amount] = new ethers.Interface(TRC20_TRANSFER).decodeFunctionData('transfer', '0x' + data);
      expected = transferProposal(ethers, { manifest, asset: token.symbol, recipientHex41: '41' + strip0x(to), amount, tokens });
    }
    // Byte-exact: the stored proposal must be exactly the canonical encoding of the decoded transfer.
    if (expected.target !== target || expected.value !== value || strip0x(expected.data) !== data) return null;
    return { kind: 'transfer', action: TRANSFER_ACTION, phase: null, operationId: null, calls: [expected.transfer.tokenHex41 ? 'transfer' : 'TRX'], transfer: expected.transfer };
  } catch {
    return null;
  }
}

function identifyCancel(ethers, data, { manifest, abis }) {
  try {
    const [id] = new ethers.Interface(abis.TimelockController).decodeFunctionData('cancel', '0x' + data);
    const expected = cancelProposal(ethers, { manifest, abis, operationId: id });
    if (strip0x(expected.data) !== data) return null;
    return { kind: 'cancel', action: CANCEL_ACTION, phase: null, operationId: expected.cancel.operationId, calls: ['cancel'], cancel: expected.cancel };
  } catch {
    return null;
  }
}

function identifyOwnerChange(ethers, data, { manifest, abis }) {
  try {
    const [oldOwner, newOwner] = new ethers.Interface(abis.SyncNodeMultisig).decodeFunctionData('replaceOwner', '0x' + data);
    const expected = replaceOwnerProposal(ethers, { manifest, abis, oldOwnerHex41: '41' + strip0x(oldOwner), newOwnerHex41: '41' + strip0x(newOwner) });
    if (strip0x(expected.data) !== data) return null;
    return { kind: 'ownerChange', action: REPLACE_OWNER_ACTION, phase: null, operationId: null, calls: ['replaceOwner'], ownerChange: expected.ownerChange };
  } catch {
    return null;
  }
}

/**
 * Identifies a proposal byte for byte: an expected Timelock call, a Timelock cancel, a replacement of one
 * multisig owner, or a canonical TRX / listed-token transfer out of the multisig. Anything else is null
 * (unrecognised). Recognition is structural; owner-set checks against the chain are `ownerChangeProblems`.
 */
export function identifyProposal(ethers, proposal, { manifest, abis, delay, tokens = [] }) {
  const target = strip0x(proposal?.target);
  const data = strip0x(proposal?.data);
  if (target === strip0x(hex41ToEvm(manifest.hex41.timelock))) {
    if (BigInt(proposal?.value ?? -1) !== 0n) return null;
    return expectedProposals(ethers, { manifest, abis, delay }).find((e) => strip0x(e.data) === data) ?? identifyCancel(ethers, data, { manifest, abis });
  }
  if (manifest.hex41.multisig && target === strip0x(hex41ToEvm(manifest.hex41.multisig))) {
    return BigInt(proposal?.value ?? -1) === 0n ? identifyOwnerChange(ethers, data, { manifest, abis }) : null;
  }
  return identifyTransfer(ethers, proposal, { manifest, tokens });
}

/** Calldata a signer sends to the multisig. `submit` carries (target, value, data); the others take an id. */
export function multisigCalldata(ethers, { abis, step, targetHex41, value = 0n, data, proposalId }) {
  const s = new ethers.Interface(abis.SyncNodeMultisig);
  if (step === 'submit') return s.encodeFunctionData('submit', [hex41ToEvm(targetHex41), BigInt(value), data]);
  if (step === 'confirm' || step === 'execute' || step === 'revoke') {
    if (!Number.isSafeInteger(proposalId) || proposalId < 0) throw Error('proposalId must be a non-negative integer');
    return s.encodeFunctionData(step, [proposalId]);
  }
  throw Error('Unknown multisig step ' + step);
}

/**
 * Problems with a signer's unsigned TriggerSmartContract to the multisig (owner permission, from the
 * signer, exact calldata, no value). Any problem means: do not sign.
 */
export function checkSignerTx(ethers, tx, { signerHex41, multisigHex41, data, feeLimit, nowMs, windowMs = SIGNING_WINDOW_MS }) {
  const problems = [];
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1 || c[0]?.type !== 'TriggerSmartContract') return ['not a single TriggerSmartContract transaction'];
  const v = c[0].parameter?.value ?? {};
  const owner = strip0x(signerHex41);
  const target = strip0x(multisigHex41);
  const calldata = strip0x(data);
  if ((c[0].Permission_id ?? 0) !== 0) problems.push(`Permission_id is ${c[0].Permission_id}, expected the owner permission`);
  if (strip0x(v.owner_address) !== owner) problems.push('owner_address is not the connected signer');
  if (strip0x(v.contract_address) !== target) problems.push('contract_address is not the multisig');
  if (strip0x(v.data) !== calldata) problems.push('calldata differs from the locally encoded multisig call');
  if (v.call_value !== undefined && Number(v.call_value) !== 0) problems.push('call sends TRX');
  if (v.call_token_value !== undefined || v.token_id !== undefined) problems.push('call sends TRC-10');
  if (Number(tx.raw_data.fee_limit) !== feeLimit) problems.push('fee_limit differs');
  if (Array.isArray(tx.signature) ? tx.signature.length > 0 : tx.signature !== undefined) problems.push('transaction is already signed');
  const rawHex = checkEnvelope(ethers, tx, { nowMs, windowMs, problems });
  if (!rawHex.includes(calldata) || !rawHex.includes(owner) || !rawHex.includes(target)) problems.push('raw_data_hex does not carry the checked call');
  return problems;
}
