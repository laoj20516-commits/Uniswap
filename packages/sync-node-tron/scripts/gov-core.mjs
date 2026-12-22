// Pure governance checks shared by the local governance service (Node) and the signer page (browser).
// Callers pass ethers in so the browser can use the vendored UMD build. No network access here.

export const NILE = Object.freeze({
  chainId: 3448148188,
  permit2: 'TCJjTtzwRJYPapGTdyJdKcr7MqkngRRWQx',
  permit2Hex41: '4119a1957711e5714eb9958811ea5bc95155b9044f',
});

/** Active permission id assigned by java-tron to the first (only) active permission. */
export const GOVERNANCE_PERMISSION_ID = 2;
/** Co-signers switch accounts between signatures, so governance transactions stay valid this long. */
export const SIGNING_WINDOW_MS = 30 * 60 * 1000;
export const MIN_REMAINING_MS = 60 * 1000;
/** operations bitmap allowing only TriggerSmartContract (contract type 31). */
export const TRIGGER_ONLY_OPERATIONS = '00000080' + '0'.repeat(56);
/**
 * `governance-account`: a 2-of-3 native-permission account holds the Timelock roles first and later hands
 * them to the contract multisig. `msig-first`: the multisig holds them from deployment, so no account
 * ever needs an AccountPermissionUpdate.
 */
export const GOVERNANCE_ACCOUNT_MODE = 'governance-account';
export const MSIG_FIRST_MODE = 'msig-first';
export const DEPLOY_MODES = Object.freeze([GOVERNANCE_ACCOUNT_MODE, MSIG_FIRST_MODE]);
export const ACTIONS = Object.freeze(['create', 'upgrade-v2', 'upgrade-v3']);
/** Last governance-account action: hands the Timelock roles to the contract multisig. */
export const MIGRATE_ACTION = 'migrate-multisig';
export const TIMELOCK_ROLES = Object.freeze(['PROPOSER_ROLE', 'EXECUTOR_ROLE', 'CANCELLER_ROLE']);
export const PHASES = Object.freeze(['schedule', 'execute']);
export const OPERATION_STATES = Object.freeze(['Unset', 'Waiting', 'Ready', 'Done']);

const HEX41 = /^41[0-9a-f]{40}$/;
const strip0x = (hex) => String(hex ?? '').replace(/^0x/i, '').toLowerCase();

export function chainIdFromGenesisBlockId(blockId) {
  if (typeof blockId !== 'string' || !/^[0-9a-fA-F]{64}$/.test(blockId)) return null;
  return parseInt(blockId.slice(-8), 16);
}

export function hex41ToEvm(hex41) {
  const h = strip0x(hex41);
  if (!HEX41.test(h)) throw Error('Expected a 41-prefixed TRON hex address');
  return '0x' + h.slice(2);
}

export function hashOperationBatch(ethers, { targets, values, payloads, predecessor, salt }) {
  return ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(['address[]', 'uint256[]', 'bytes[]', 'bytes32', 'bytes32'], [targets, values, payloads, predecessor, salt]),
  );
}

/**
 * The governed batch for `action`, fully determined by the deployment manifest (hex41 addresses).
 * create → upgrade-v2 → upgrade-v3 must run in this order; the spender is the CREATE2-predicted node.
 */
export function governanceOperation(ethers, { manifest, action, abis }) {
  const factory = new ethers.Interface(abis.SyncNodeFactory);
  const v2 = new ethers.Interface(abis.SyncEngineV2);
  const v3 = new ethers.Interface(abis.SyncEngineV3);
  const m = manifest.hex41;
  let calls;
  if (action === 'create') {
    calls = [['createSpender', [hex41ToEvm(m.nodeOwner)]]];
  } else if (action === 'upgrade-v2') {
    calls = [
      ['approveImplementation', [hex41ToEvm(m.syncEngineV2), 2]],
      ['setImplementationTemplate', [hex41ToEvm(m.syncEngineV2)]],
      ['upgradeSpenderWithData', [hex41ToEvm(m.spender), v2.encodeFunctionData('initializeV2', [])]],
    ];
  } else if (action === 'upgrade-v3') {
    calls = [
      ['approveImplementation', [hex41ToEvm(m.syncEngineV3), 3]],
      ['setImplementationTemplate', [hex41ToEvm(m.syncEngineV3)]],
      ['upgradeSpenderWithData', [hex41ToEvm(m.spender), v3.encodeFunctionData('initializeV3', [])]],
    ];
  } else if (action === MIGRATE_ACTION) {
    return migrationOperation(ethers, { manifest, abis });
  } else {
    throw Error('Unknown governance action ' + action);
  }
  const op = {
    targets: calls.map(() => hex41ToEvm(m.factory)),
    values: calls.map(() => 0n),
    payloads: calls.map(([method, args]) => factory.encodeFunctionData(method, args)),
    predecessor: ethers.ZeroHash,
    salt: ethers.id(`sync-node-tron/${manifest.network}/${m.factory}/${action}`),
  };
  return { ...op, id: hashOperationBatch(ethers, op), calls: calls.map(([method]) => method) };
}

/**
 * Timelock batch on the Timelock itself: grant proposer/executor/canceller to the multisig, then revoke
 * them from the governance account. Requires `manifest.hex41.multisig`.
 */
export function migrationOperation(ethers, { manifest, abis }) {
  const t = new ethers.Interface(abis.TimelockController);
  const m = manifest.hex41;
  if (!m.multisig) throw Error('Multisig is not deployed yet');
  const calls = [
    ...TIMELOCK_ROLES.map((r) => ['grantRole', [ethers.id(r), hex41ToEvm(m.multisig)]]),
    ...TIMELOCK_ROLES.map((r) => ['revokeRole', [ethers.id(r), hex41ToEvm(m.governance)]]),
  ];
  const op = {
    targets: calls.map(() => hex41ToEvm(m.timelock)),
    values: calls.map(() => 0n),
    payloads: calls.map(([method, args]) => t.encodeFunctionData(method, args)),
    predecessor: ethers.ZeroHash,
    salt: ethers.id(`sync-node-tron/${manifest.network}/${m.factory}/${MIGRATE_ACTION}/${m.multisig}`),
  };
  return { ...op, id: hashOperationBatch(ethers, op), calls: calls.map(([method, [role]]) => `${method}(${TIMELOCK_ROLES.find((r) => ethers.id(r) === role)})`) };
}

/** Calldata the governance account sends to the Timelock for `phase`. */
export function governanceCalldata(ethers, { abis, op, phase, delay }) {
  const t = new ethers.Interface(abis.TimelockController);
  if (phase === 'schedule') return t.encodeFunctionData('scheduleBatch', [op.targets, op.values, op.payloads, op.predecessor, op.salt, delay]);
  if (phase === 'execute') return t.encodeFunctionData('executeBatch', [op.targets, op.values, op.payloads, op.predecessor, op.salt]);
  throw Error('Unknown phase ' + phase);
}

export function checkEnvelope(ethers, tx, { nowMs, windowMs, problems }) {
  const raw = tx?.raw_data;
  const rawHex = typeof tx?.raw_data_hex === 'string' ? strip0x(tx.raw_data_hex) : '';
  const txID = typeof tx?.txID === 'string' ? strip0x(tx.txID) : '';
  if (!/^[0-9a-f]{64}$/.test(txID) || !rawHex || ethers.sha256('0x' + rawHex).slice(2) !== txID) problems.push('txID is not sha256(raw_data_hex)');
  if (raw?.data !== undefined) problems.push('unexpected memo data');
  const remaining = Number(raw?.expiration) - nowMs;
  if (!(remaining > MIN_REMAINING_MS)) problems.push('transaction expired or about to expire; rebuild it');
  if (remaining > windowMs + 60_000) problems.push(`expiration is ${Math.round(remaining / 1000)} s out, beyond the ${windowMs / 1000} s signing window`);
  return rawHex;
}

/**
 * Problems with a governance TriggerSmartContract (Permission_id 2, from the governance account to the
 * Timelock, exact calldata). Signatures are checked by the caller; any problem means: do not sign.
 */
export function checkGovernanceTx(ethers, tx, { governanceHex41, timelockHex41, data, feeLimit, nowMs, windowMs = SIGNING_WINDOW_MS }) {
  const problems = [];
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1 || c[0]?.type !== 'TriggerSmartContract') return ['not a single TriggerSmartContract transaction'];
  const v = c[0].parameter?.value ?? {};
  const owner = strip0x(governanceHex41);
  const target = strip0x(timelockHex41);
  const calldata = strip0x(data);
  if (c[0].Permission_id !== GOVERNANCE_PERMISSION_ID) problems.push(`Permission_id is ${c[0].Permission_id ?? 0}, expected ${GOVERNANCE_PERMISSION_ID}`);
  if (strip0x(v.owner_address) !== owner) problems.push('owner_address is not the governance account');
  if (strip0x(v.contract_address) !== target) problems.push('contract_address is not the Timelock');
  if (strip0x(v.data) !== calldata) problems.push('calldata differs from the locally encoded governance call');
  if (v.call_value !== undefined && Number(v.call_value) !== 0) problems.push('call sends TRX');
  if (v.call_token_value !== undefined || v.token_id !== undefined) problems.push('call sends TRC-10');
  if (Number(tx.raw_data.fee_limit) !== feeLimit) problems.push('fee_limit differs');
  const rawHex = checkEnvelope(ethers, tx, { nowMs, windowMs, problems });
  if (!rawHex.includes(calldata) || !rawHex.includes(owner) || !rawHex.includes(target)) problems.push('raw_data_hex does not carry the checked call');
  return problems;
}

const keysOf = (p) => (p?.keys ?? []).map((k) => `${strip0x(k.address)}:${Number(k.weight)}`).sort();

/** Problems with an unsigned AccountPermissionUpdate that converts the governance account to threshold-of-N. */
export function checkPermissionUpdateTx(ethers, tx, { accountHex41, signersHex41, threshold, nowMs, windowMs = SIGNING_WINDOW_MS }) {
  const problems = [];
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1 || c[0]?.type !== 'AccountPermissionUpdateContract') return ['not a single AccountPermissionUpdateContract transaction'];
  if ((c[0].Permission_id ?? 0) !== 0) problems.push('permission update must be signed under the owner permission');
  const v = c[0].parameter?.value ?? {};
  const want = signersHex41.map((s) => `${strip0x(s)}:1`).sort();
  if (strip0x(v.owner_address) !== strip0x(accountHex41)) problems.push('owner_address is not the governance account');
  if (want.includes(`${strip0x(accountHex41)}:1`)) problems.push('governance account must not be its own signer');
  if (!v.owner || Number(v.owner.threshold) !== threshold || JSON.stringify(keysOf(v.owner)) !== JSON.stringify(want)) problems.push('owner permission is not the expected threshold-of-N');
  if (v.witness !== undefined) problems.push('unexpected witness permission');
  const actives = v.actives ?? [];
  if (actives.length !== 1) problems.push('expected exactly one active permission');
  const a = actives[0];
  if (!a || Number(a.threshold) !== threshold || JSON.stringify(keysOf(a)) !== JSON.stringify(want)) problems.push('active permission is not the expected threshold-of-N');
  if (a && strip0x(a.operations) !== TRIGGER_ONLY_OPERATIONS) problems.push('active permission must allow only TriggerSmartContract');
  if (a && a.type !== undefined && a.type !== 2 && a.type !== 'Active') problems.push('active permission type');
  if (Array.isArray(tx.signature) ? tx.signature.length > 0 : tx.signature !== undefined) problems.push('transaction is already signed');
  checkEnvelope(ethers, tx, { nowMs, windowMs, problems });
  return problems;
}

/** True when `next` is `prev` with exactly one more signature appended and an identical body. */
export function appendsOneSignature(prev, next) {
  const before = Array.isArray(prev?.signature) ? prev.signature : [];
  const after = Array.isArray(next?.signature) ? next.signature : [];
  return !!next && next.txID === prev.txID && next.raw_data_hex === prev.raw_data_hex
    && after.length === before.length + 1 && before.every((s, i) => s === after[i]) && /^[0-9a-fA-F]{130}$/.test(after.at(-1) ?? '');
}
