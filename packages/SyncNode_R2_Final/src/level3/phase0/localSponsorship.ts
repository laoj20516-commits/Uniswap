/**
 * Phase 0 **local harness** sponsorship checks.
 *
 * Mirrors formal `validateLevel3Sponsorship` shape rules for adapter tests, but accepts
 * `PHASE0_HARNESS_DELEGATE` instead of `LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS`.
 * Never opens the formal Stub→estimate→Final→send path.
 */
import { getAddress, isAddressEqual, type Address, type Hex } from "viem";
import { ACTIVATE_BY_OWNER_SELECTOR, decodeActivateByOwnerPolicyHash } from "../activation.js";
import {
  assertOwnerIsExecutionAccount,
  type CanonicalCall,
} from "../accountAdapter.js";
import { Level3GateRefusal } from "../level3PaymasterValidator.js";
import { PHASE0_HARNESS_DELEGATE, encodePhase0HarnessCalls } from "./localHarnessAdapter.js";

export interface Phase0HarnessPlanView {
  owner: Address;
  executionAccount: Address;
  chainId: number;
  delegateImplementation: Address;
  expectedPaymaster: Address;
  spender: Address;
  policyHash: Hex;
  calls: readonly CanonicalCall[];
  expiresAt: number;
  authorizationNonce: bigint;
}

export interface Phase0HarnessUserOpView {
  sender: Address;
  callData: Hex;
  decodedCalls?: readonly CanonicalCall[];
  paymaster: Address | null;
  authorizationNonce: bigint;
}

export type Phase0LocalOutcome = "SUCCESS" | "FAILED" | "UNKNOWN";

/**
 * Local-only sponsorship binding checks (exact calls, paymaster, owner==execution).
 * Does **not** consult or mutate the formal MetaMask allowlist.
 */
export function validatePhase0HarnessSponsorship(args: {
  plan: Phase0HarnessPlanView;
  userOp: Phase0HarnessUserOpView;
  nowMs: number;
}): void {
  const { plan, userOp } = args;
  if (args.nowMs / 1000 >= plan.expiresAt) {
    throw new Level3GateRefusal("PLAN_EXPIRED", "Phase 0 harness plan expired");
  }
  assertOwnerIsExecutionAccount(plan.owner, plan.executionAccount);
  if (!isAddressEqual(userOp.sender, plan.executionAccount)) {
    throw new Level3GateRefusal("SENDER_MISMATCH", "userOp.sender is not the harness owner EOA");
  }
  if (!isAddressEqual(plan.delegateImplementation, PHASE0_HARNESS_DELEGATE)) {
    throw new Level3GateRefusal(
      "DELEGATE_NOT_HARNESS",
      "Local harness only accepts PHASE0_HARNESS_DELEGATE (formal allowlist untouched)",
    );
  }
  if (userOp.paymaster === null) {
    throw new Level3GateRefusal("PAYMASTER_MISSING", "Paymaster is required for harness sponsorship");
  }
  if (!isAddressEqual(userOp.paymaster, plan.expectedPaymaster)) {
    throw new Level3GateRefusal("PAYMASTER_MISMATCH", "Paymaster does not match the harness plan");
  }
  if (userOp.authorizationNonce !== plan.authorizationNonce) {
    throw new Level3GateRefusal("NONCE_MISMATCH", "Authorization nonce does not match the harness plan");
  }
  if (userOp.decodedCalls !== undefined) {
    assertSameCalls(plan.calls, userOp.decodedCalls);
  } else {
    const encoded = encodePhase0HarnessCalls(plan.calls);
    if (userOp.callData.toLowerCase() !== encoded.toLowerCase()) {
      throw new Level3GateRefusal("CALLDATA_MISMATCH", "userOp.callData does not match harness plan calls");
    }
  }
  assertActivationBatchShape(plan.calls, plan.spender, plan.policyHash);
}

function assertSameCalls(expected: readonly CanonicalCall[], actual: readonly CanonicalCall[]): void {
  if (expected.length !== actual.length) {
    throw new Level3GateRefusal("CALL_COUNT", "Decoded call count does not match the harness plan");
  }
  for (let i = 0; i < expected.length; i++) {
    const left = expected[i];
    const right = actual[i];
    if (
      left === undefined ||
      right === undefined ||
      !isAddressEqual(left.to, right.to) ||
      left.value !== right.value ||
      left.data.toLowerCase() !== right.data.toLowerCase()
    ) {
      throw new Level3GateRefusal("CALL_MISMATCH", `Call ${i} does not match the harness plan`);
    }
  }
}

function assertActivationBatchShape(calls: readonly CanonicalCall[], spender: Address, policyHash: Hex): void {
  if (calls.length !== 3) {
    throw new Level3GateRefusal("CALL_COUNT", "Harness activation batch must be exactly 3 calls");
  }
  for (const call of calls) {
    if (call.value !== 0n) {
      throw new Level3GateRefusal("ETH_VALUE", "Harness activation calls must not send ETH");
    }
  }
  const activate = calls[2];
  if (activate === undefined) {
    throw new Level3GateRefusal("ACTIVATE_MISSING", "Third call missing");
  }
  if (!isAddressEqual(activate.to, getAddress(spender))) {
    throw new Level3GateRefusal("ACTIVATE_TARGET", "Third call must target the plan spender");
  }
  if (activate.data.slice(0, 10).toLowerCase() !== ACTIVATE_BY_OWNER_SELECTOR.toLowerCase()) {
    throw new Level3GateRefusal("ACTIVATE_SELECTOR", "Third call must be activateByOwner(bytes32)");
  }
  const namedPolicyHash = decodeActivateByOwnerPolicyHash(activate.data);
  if (namedPolicyHash === null || namedPolicyHash.toLowerCase() !== policyHash.toLowerCase()) {
    throw new Level3GateRefusal("ACTIVATE_POLICY_HASH", "activateByOwner must name the plan policyHash");
  }
}

/**
 * Backend-style outcome classification for local harness evidence (no broadcast).
 * Ambiguous receipt → UNKNOWN; never treat as success.
 */
export function classifyPhase0LocalOutcome(args: {
  receiptKnown: boolean;
  executionSuccess: boolean | null;
  evidenceOk: boolean;
}): Phase0LocalOutcome {
  if (!args.receiptKnown || args.executionSuccess === null) {
    return "UNKNOWN";
  }
  if (args.executionSuccess && args.evidenceOk) {
    return "SUCCESS";
  }
  return "FAILED";
}
