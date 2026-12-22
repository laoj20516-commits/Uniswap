/**
 * R5.66 — Independent Signer S activation gate.
 * Rejects ZIP-style activate(proof) that only checked ready + permissionId.
 * Requires binding: Nile network, txid, account, signer, planHash, chain Active #3 readback.
 */
import { GateError, assertAddress } from './gate.mjs';
import { R565_ACTIVE_ID } from './plan.mjs';

const fail = (code) => {
  throw new GateError(code);
};
const isTxid = (v) => typeof v === 'string' && /^[0-9a-fA-F]{64}$/.test(v);
const isPlanHash = (v) => typeof v === 'string' && /^[0-9a-fA-F]{64}$/.test(v);

/**
 * @param {object} proof — must come from chain + workflow evidence, not a caller label
 * @param {{ account: string, signer: string, planHash: string, permissionId?: number, isAddress?: Function }} expected
 */
export function assertSignerActivationProof(proof, expected = {}) {
  if (!expected || typeof expected.account !== 'string' || typeof expected.signer !== 'string') {
    fail('ACTIVATION_EXPECTED_INCOMPLETE');
  }
  assertAddress(expected.account, expected.isAddress);
  assertAddress(expected.signer, expected.isAddress);
  if (!isPlanHash(expected.planHash)) fail('PLAN_HASH_REQUIRED');

  if (!proof || typeof proof !== 'object') fail('ACTIVATION_PROOF_REQUIRED');
  if (proof.ready !== true) fail('ACTIVATION_NOT_READY');
  if (proof.network !== 'nile') fail('NETWORK_NOT_NILE');

  const permissionId = Number(proof.permissionId ?? expected.permissionId ?? R565_ACTIVE_ID);
  if (permissionId !== R565_ACTIVE_ID) fail('WRONG_PERMISSION_ID');

  // REUSE path may use sentinel only when chain already has Active #3 and explicit reuse flag.
  const reuseOk = proof.reuse === true && proof.txid === 'ACTIVE3_ALREADY';
  if (!reuseOk && !isTxid(proof.txid)) fail('INVALID_TXID');

  if (proof.account !== expected.account) fail('ACCOUNT_MISMATCH');
  if (proof.signer !== expected.signer) fail('SIGNER_ADDRESS_MISMATCH');
  if (proof.planHash !== expected.planHash) fail('PLAN_HASH_MISMATCH');
  if (proof.chainActive3 !== true) fail('ACTIVE_3_NOT_CONFIRMED');

  return {
    activated: true,
    network: 'nile',
    permissionId: R565_ACTIVE_ID,
    txid: proof.txid,
    account: proof.account,
    signer: proof.signer,
    planHash: proof.planHash,
    reuse: proof.reuse === true,
    PRODUCTION_E2E_SUCCESS: false,
  };
}

/**
 * Bridge that stays inert until a full activation proof is accepted.
 * signTransaction remains blocked until activate succeeds.
 */
export function createIndependentSignerActivationBridge({
  getAddress,
  signTransaction,
  inspectTransaction,
  policyCheck,
  isAddress,
} = {}) {
  for (const fn of [getAddress, signTransaction, inspectTransaction, policyCheck]) {
    if (typeof fn !== 'function') fail('SIGNER_BRIDGE_INCOMPLETE');
  }
  let activated = null;
  return {
    status() {
      return {
        activated: Boolean(activated),
        proof: activated
          ? {
              txid: activated.txid,
              account: activated.account,
              signer: activated.signer,
              planHash: activated.planHash,
              permissionId: activated.permissionId,
            }
          : null,
        PRODUCTION_E2E_SUCCESS: false,
      };
    },
    activate(proof, expected) {
      activated = assertSignerActivationProof(proof, { ...expected, isAddress });
      return activated;
    },
    async signApprovedTransfer(transaction) {
      if (!activated) fail('ACTIVE_3_NOT_READY');
      const facts = await inspectTransaction(transaction);
      if (
        facts?.owner !== activated.account
        || facts?.permissionId !== R565_ACTIVE_ID
        || facts?.contractType !== 'TriggerSmartContract'
      ) {
        fail('SIGNER_TRANSACTION_MISMATCH');
      }
      if ((await policyCheck(facts)) !== true) fail('SIGNER_POLICY_REJECTED');
      if ((await getAddress()) !== activated.signer) fail('SIGNER_ADDRESS_MISMATCH');
      return signTransaction(transaction);
    },
  };
}
