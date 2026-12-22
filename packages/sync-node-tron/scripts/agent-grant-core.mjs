/**
 * LocalAgentRegistry grant / revoke plans executed by a SyncAccount controller via executeWithSignatures.
 * Pure builders — no network, no keys. The passkey server wires AGENT_GRANT / AGENT_REVOKE around these.
 */
import { createRequire } from 'node:module';
import { AGENT_REGISTRY_ABI } from './local-agent-registry.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

export const AGENT_GRANT_ACTION = 'AGENT_GRANT';
export const AGENT_REVOKE_ACTION = 'AGENT_REVOKE';
export const AGENT_REVOKE_ALL_ACTION = 'AGENT_REVOKE_ALL';
export const AGENT_ACTIONS = Object.freeze([AGENT_GRANT_ACTION, AGENT_REVOKE_ACTION, AGENT_REVOKE_ALL_ACTION]);

const REG = new ethers.Interface(AGENT_REGISTRY_ABI);
const EXECUTE_ABI = Object.freeze([
  'function executeWithSignatures((address target,uint256 value,bytes data)[] calls,(address target,bytes data,bytes32 resultHash)[] checks,uint256 nonce,uint256 deadline,(uint8 scheme,bytes32 signerId,bytes data)[] signatures)',
]);
const strip0x = (hex) => String(hex ?? '').replace(/^0x/i, '').toLowerCase();
const fromEvm = (address) => '41' + strip0x(address);

const requireHex41 = (hex41, label) => {
  const h = String(hex41 ?? '').toLowerCase();
  if (!/^41[0-9a-f]{40}$/.test(h)) throw Error(`${label} must be hex41`);
  return h;
};
const evm = (hex41, label) => '0x' + requireHex41(hex41, label).slice(2);
const finiteUint = (v, label) => {
  const n = typeof v === 'bigint' ? v : BigInt(v);
  if (n <= 0n) throw Error(`${label} must be positive`);
  return n;
};

/** One Call: registry.grant(...). Post-check: getGrant(expectedGrantId) equals the exact Grant struct. */
export function buildAgentGrantPlan(ethersLib, {
  registryHex41,
  ownerHex41,
  controllerHex41,
  agentId,
  tokenHex41,
  recipientHex41,
  maxAmount,
  notBefore,
  notAfter,
  epochAfterBinding,
  expectedGrantId,
}) {
  const e = ethersLib ?? ethers;
  if (!/^0x[0-9a-f]{64}$/i.test(agentId)) throw Error('agentId must be bytes32 hex');
  const registry = requireHex41(registryHex41, 'registry');
  const owner = requireHex41(ownerHex41, 'owner');
  const controller = requireHex41(controllerHex41, 'controller');
  const token = requireHex41(tokenHex41, 'token');
  const recipient = requireHex41(recipientHex41, 'recipient');
  if (owner === controller) throw Error('controller must differ from owner');
  if (recipient === owner) throw Error('recipient must differ from owner');
  const amount = finiteUint(maxAmount, 'maxAmount');
  const before = BigInt(notBefore);
  const after = BigInt(notAfter);
  if (after <= before) throw Error('notAfter must be > notBefore');
  const epoch = BigInt(epochAfterBinding);
  const grantId = finiteUint(expectedGrantId, 'expectedGrantId');

  const grantArgs = [evm(owner, 'owner'), agentId, evm(token, 'token'), evm(recipient, 'recipient'), amount, before, after];
  const calls = [{
    kind: 'AGENT_REGISTRY_GRANT',
    targetHex41: registry,
    value: 0n,
    data: REG.encodeFunctionData('grant', grantArgs),
    ownerHex41: owner,
    agentId,
    tokenHex41: token,
    recipientHex41: recipient,
    maxAmount: amount,
    notBefore: before,
    notAfter: after,
  }];
  const expectedGrant = [
    evm(owner, 'owner'),
    evm(controller, 'controller'),
    agentId,
    evm(token, 'token'),
    evm(recipient, 'recipient'),
    amount,
    before,
    after,
    epoch,
    false,
  ];
  const checks = [{
    kind: 'AGENT_REGISTRY_GET_GRANT',
    targetHex41: registry,
    data: REG.encodeFunctionData('getGrant', [grantId]),
    resultHash: e.keccak256(REG.encodeFunctionResult('getGrant', [expectedGrant])),
    expectedGrantId: grantId,
  }];
  return { action: AGENT_GRANT_ACTION, calls, checks, expectedGrantId: grantId };
}

export function buildAgentRevokePlan({ registryHex41, grantId }) {
  const registry = requireHex41(registryHex41, 'registry');
  const id = finiteUint(grantId, 'grantId');
  return {
    action: AGENT_REVOKE_ACTION,
    calls: [{
      kind: 'AGENT_REGISTRY_REVOKE',
      targetHex41: registry,
      value: 0n,
      data: REG.encodeFunctionData('revoke', [id]),
      grantId: id,
    }],
    checks: [{
      kind: 'AGENT_REGISTRY_GET_GRANT_REVOKED',
      targetHex41: registry,
      data: REG.encodeFunctionData('getGrant', [id]),
      // Only the revoked flag is asserted via a full-struct hash at prepare time by the server,
      // which re-reads getGrant and flips revoked=true in the expected tuple.
      resultHash: null,
      expectedGrantId: id,
    }],
  };
}

export function buildAgentRevokeAllPlan({ registryHex41, ownerHex41 }) {
  const registry = requireHex41(registryHex41, 'registry');
  const owner = requireHex41(ownerHex41, 'owner');
  return {
    action: AGENT_REVOKE_ALL_ACTION,
    calls: [{
      kind: 'AGENT_REGISTRY_REVOKE_ALL',
      targetHex41: registry,
      value: 0n,
      data: REG.encodeFunctionData('revokeAll', [evm(owner, 'owner')]),
      ownerHex41: owner,
    }],
    checks: [],
  };
}

export function computeAgentGrantPlanHash(ethersLib, terms) {
  const e = ethersLib ?? ethers;
  return e.keccak256(e.toUtf8Bytes(JSON.stringify({
    action: terms.action,
    chainId: String(terms.chainId),
    accountHex41: terms.accountHex41,
    registryHex41: terms.registryHex41,
    ownerHex41: terms.ownerHex41 ?? null,
    agentId: terms.agentId ?? null,
    tokenHex41: terms.tokenHex41 ?? null,
    recipientHex41: terms.recipientHex41 ?? null,
    maxAmount: terms.maxAmount == null ? null : String(terms.maxAmount),
    notBefore: terms.notBefore == null ? null : String(terms.notBefore),
    notAfter: terms.notAfter == null ? null : String(terms.notAfter),
    expectedGrantId: terms.expectedGrantId == null ? null : String(terms.expectedGrantId),
    grantId: terms.grantId == null ? null : String(terms.grantId),
    nonce: String(terms.nonce),
    deadline: Number(terms.deadline),
    planId: terms.planId,
  })));
}

/** Fill revoke post-check resultHash from the current on-chain grant tuple with revoked=true. */
export function revokeCheckHashFromGrant(ethersLib, grantTuple) {
  const e = ethersLib ?? ethers;
  const g = [...grantTuple];
  g[9] = true;
  return e.keccak256(REG.encodeFunctionResult('getGrant', [g]));
}

/**
 * Confirmed tx must be a single relayer → account executeWithSignatures carrying exactly this plan.
 * Returns null on match, else a mismatch code.
 */
export function compareAgentGrantTransaction(ethersLib, tx, plan, { relayerHex41, signatures }) {
  const e = ethersLib ?? ethers;
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1 || c[0]?.type !== 'TriggerSmartContract') return 'NOT_A_SINGLE_TRIGGER';
  const v = c[0].parameter?.value ?? {};
  const sender = strip0x(v.owner_address);
  const target = strip0x(v.contract_address);
  if (sender !== requireHex41(relayerHex41, 'relayer')) return 'SENDER_MISMATCH';
  if (target !== requireHex41(plan.accountHex41, 'account')) return 'TARGET_MISMATCH';
  if (v.call_value !== undefined && Number(v.call_value) !== 0) return 'TRX_VALUE_NOT_ALLOWED';
  let d;
  try {
    d = new e.Interface(EXECUTE_ABI).parseTransaction({ data: '0x' + strip0x(v.data) });
  } catch {
    d = null;
  }
  if (!d || d.name !== 'executeWithSignatures') return 'NOT_EXECUTE_WITH_SIGNATURES';
  const [calls, checks, nonce, deadline, sigs] = d.args;
  if (calls.length !== plan.calls.length) return 'CALL_COUNT_MISMATCH';
  for (let i = 0; i < calls.length; i += 1) {
    const want = plan.calls[i];
    if (fromEvm(calls[i].target) !== requireHex41(want.targetHex41, 'call.target')) return `CALL_TARGET_MISMATCH:${i}`;
    if (BigInt(calls[i].value) !== 0n) return `CALL_VALUE_NOT_ALLOWED:${i}`;
    if (strip0x(calls[i].data) !== strip0x(want.data)) return `CALLDATA_MISMATCH:${i}`;
  }
  if (checks.length !== plan.checks.length) return 'CHECK_COUNT_MISMATCH';
  for (let i = 0; i < checks.length; i += 1) {
    const want = plan.checks[i];
    if (fromEvm(checks[i].target) !== requireHex41(want.targetHex41, 'check.target')) return `CHECK_TARGET_MISMATCH:${i}`;
    if (strip0x(checks[i].data) !== strip0x(want.data)) return `CHECK_DATA_MISMATCH:${i}`;
    if (want.resultHash != null && strip0x(checks[i].resultHash) !== strip0x(want.resultHash)) return `CHECK_HASH_MISMATCH:${i}`;
  }
  if (BigInt(nonce) !== BigInt(plan.nonce)) return 'NONCE_MISMATCH';
  if (BigInt(deadline) !== BigInt(plan.deadline)) return 'DEADLINE_MISMATCH';
  if (sigs.length !== signatures.length) return 'SIG_COUNT_MISMATCH';
  for (let i = 0; i < signatures.length; i += 1) {
    if (Number(sigs[i].scheme) !== Number(signatures[i].scheme)) return `SIG_SCHEME_MISMATCH:${i}`;
    if (strip0x(sigs[i].signerId) !== strip0x(signatures[i].signerId)) return `SIG_SIGNER_MISMATCH:${i}`;
  }
  return null;
}

/**
 * Granted(grantId, owner, agentId, …) emitted by `registryHex41` for the planned grant, or null.
 * Delivery treats the event as authoritative for the actual grantId; getGrant remains the structural check.
 * @returns {{ grantId: string, epoch: string } | null}
 */
export function findGrantedEvent({ REG, logs, registryHex41, ownerEvm, agentId, controllerEvm, tokenEvm, recipientEvm, maxAmount }) {
  const event = REG.getEvent('Granted');
  const wantAgent = String(agentId).toLowerCase();
  for (const log of logs ?? []) {
    if (('41' + String(log.address ?? '').toLowerCase()) !== registryHex41) continue;
    const topics = (log.topics ?? []).map((t) => '0x' + String(t).toLowerCase().replace(/^0x/, ''));
    if (topics[0] !== event.topicHash) continue;
    const parsed = REG.parseLog({ topics, data: '0x' + String(log.data ?? '').replace(/^0x/, '') });
    if (String(parsed.args.owner).toLowerCase() !== ownerEvm.toLowerCase()) continue;
    if (String(parsed.args.agentId).toLowerCase() !== wantAgent) continue;
    if (controllerEvm && String(parsed.args.controller).toLowerCase() !== controllerEvm.toLowerCase()) continue;
    if (tokenEvm && String(parsed.args.token).toLowerCase() !== tokenEvm.toLowerCase()) continue;
    if (recipientEvm && String(parsed.args.recipient).toLowerCase() !== recipientEvm.toLowerCase()) continue;
    if (maxAmount != null && BigInt(parsed.args.maxAmount) !== BigInt(maxAmount)) continue;
    return { grantId: String(parsed.args.grantId), epoch: String(parsed.args.epoch) };
  }
  return null;
}
