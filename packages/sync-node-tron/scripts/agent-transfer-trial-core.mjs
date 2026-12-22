// Pure helpers for nile-agent-transfer-trial.mjs: one controlled A → USDT.transfer(B) inside LocalAgentRegistry
// grant #1, signed by the Local Wallet Agent with per-transaction confirmation (signTransfer, not autoSignTransfer).
// No network, no keys. Persistence helpers are reused from account-v11-create-core.
import { AGENT_BIND } from './agent-bind-core.mjs';
import { appendsOneSignature } from './gov-core.mjs';
import { checkNativeTransferTx, txSigners } from './native-permission-core.mjs';
import { AGENT_AUTHORIZATION_STATUS } from './local-agent-registry.mjs';
import { archiveState, resumeDecision, writeJsonAtomic } from './account-v11-create-core.mjs';

export { archiveState, resumeDecision, writeJsonAtomic };

export const AGENT_TRANSFER_TRIAL = Object.freeze({
  chainId: 3448148188,
  owner: AGENT_BIND.owner,
  ownerHex41: AGENT_BIND.ownerHex41,
  registryHex41: AGENT_BIND.registryHex41,
  registryRuntimeHash: AGENT_BIND.registryRuntimeHash,
  controllerHex41: AGENT_BIND.controllerHex41,
  agentId: '0xbac51ea632538e9447597b86e15148ea2954fc6c857fa420f5b6b8a36b7a93ea',
  grantId: 1n,
  tokenHex41: '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f',
  recipient: 'TXX5AmtQzq8BAo9yny31hAWXmgoHK5CUyx',
  recipientHex41: '41ec6169fc3f3b66246eb695372928cbc9ea922cc1',
  amount: 1_000_000n,
  // The agent refuses fee_limit above 100 TRX; 50 TRX matches the bind's hard cap.
  feeLimitSun: 50_000_000,
  // The agent accepts expiration at most signing window + 60 s out (inspectAgentTransfer windowMs 300000).
  signingWindowMs: 300_000,
  minRemainingMs: 15_000,
});

const TXID = /^[0-9a-f]{64}$/;
const evm = (hex41) => '0x' + String(hex41).slice(2).toLowerCase();
const lower = (v) => String(v ?? '').toLowerCase();

/**
 * Accepts the Local Wallet Agent reply / demo-page download `{ signedTransaction, txID, … }` or a bare signed TRON tx.
 * @returns {{ signedTransaction: object, txID: string, exportShape: 'agent'|'bare' }}
 */
export function parseSignedTransferExport(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('signed transfer export must be a JSON object');
  let signed;
  let exportShape;
  if (raw.signedTransaction && typeof raw.signedTransaction === 'object') {
    exportShape = 'agent';
    signed = raw.signedTransaction;
    if (raw.broadcast === true) throw Error('export claims broadcast:true; this submitter only accepts sign-only exports');
    if (raw.automatic === true) throw Error('export came from autoSignTransfer; the controlled trial requires per-transaction confirmation');
    if (typeof raw.txID === 'string' && lower(raw.txID) !== lower(signed.txID)) throw Error('export txID does not match signedTransaction.txID');
  } else if (raw.raw_data && raw.txID && raw.signature) {
    exportShape = 'bare';
    signed = raw;
  } else {
    throw Error('expected agent export {signedTransaction,…} or a bare signed TRON transaction');
  }
  const txID = lower(signed.txID);
  if (!TXID.test(txID)) throw Error('signed transaction txID must be 64 hex characters');
  if (!Array.isArray(signed.signature) || signed.signature.length !== 1) throw Error('signed transfer must carry exactly one signature');
  return { signedTransaction: signed, txID, exportShape };
}

/** Problems with the agent-signed copy of the prepared unsigned trial transfer. Empty = acceptable to submit. */
export function trialTransferProblems(ethers, { unsigned, signed, nowMs, scope = AGENT_TRANSFER_TRIAL }) {
  const problems = [];
  if (!appendsOneSignature(unsigned, signed)) problems.push('signed transaction is not the prepared unsigned transaction plus one signature');
  problems.push(...checkNativeTransferTx(ethers, signed, {
    ownerHex41: scope.ownerHex41,
    tokenHex41: scope.tokenHex41,
    toHex41: scope.recipientHex41,
    amount: scope.amount,
    permissionId: 0,
    ownerSigned: true,
    feeLimit: scope.feeLimitSun,
    nowMs: null,
  }));
  const signers = txSigners(ethers, signed);
  if (signers.length !== 1 || signers[0] !== scope.ownerHex41) problems.push(`signature recovers to ${signers[0] ?? 'nothing'}, not A`);
  const remaining = Number(signed?.raw_data?.expiration) - nowMs;
  if (!(remaining > scope.minRemainingMs)) problems.push('signed transaction expired or about to expire; prepare and sign again');
  return problems;
}

/**
 * Live Registry state for the trial. `grant` is the getGrant(grantId) tuple; `status` the raw authorizationStatus
 * uint8 for (A, agentId, token, B, amount). Empty = the agent may sign and the transfer is inside grant #1.
 */
export function grantProblems({ grant, controllerOfEvm, epochOf, status, nowSec, scope = AGENT_TRANSFER_TRIAL }) {
  const problems = [];
  if (!grant) return ['getGrant returned nothing'];
  if (lower(grant.owner) !== evm(scope.ownerHex41)) problems.push('grant owner is not A');
  if (lower(grant.controller) !== evm(scope.controllerHex41)) problems.push('grant controller is not the reviewed SyncAccount');
  if (lower(grant.agentId) !== lower(scope.agentId)) problems.push('grant agentId differs');
  if (lower(grant.token) !== evm(scope.tokenHex41)) problems.push('grant token is not Nile USDT');
  if (lower(grant.recipient) !== evm(scope.recipientHex41)) problems.push('grant recipient is not B');
  if (BigInt(grant.maxAmount) < scope.amount) problems.push(`grant maxAmount ${grant.maxAmount} is below the trial amount ${scope.amount}`);
  if (grant.revoked === true) problems.push('grant is revoked');
  const now = BigInt(nowSec);
  if (now < BigInt(grant.notBefore)) problems.push('grant is not yet valid');
  if (now >= BigInt(grant.notAfter)) problems.push('grant has expired');
  if (BigInt(grant.epoch) !== BigInt(epochOf)) problems.push(`grant epoch ${grant.epoch} differs from epochOf(A) ${epochOf}`);
  if (lower(controllerOfEvm) !== evm(scope.controllerHex41)) problems.push('controllerOf(A) is not the reviewed SyncAccount');
  const name = AGENT_AUTHORIZATION_STATUS[Number(status)];
  if (name !== 'OK') problems.push(`authorizationStatus is ${name ?? status}`);
  return problems;
}

/** Same resume contract as the bind submitter: only a provably dead txID allows a new submission. */
export function trialSubmitPhase({ state, status, nowMs }) {
  if (!state) return { phase: 'new-submit', decision: null };
  const decision = resumeDecision({ state, status, nowMs });
  if (decision.action === 'rebuild') return { phase: 'new-submit', decision };
  return { phase: 'resume', decision };
}
