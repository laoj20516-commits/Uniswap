/**
 * Level 3 paymaster call validation — used **alongside** Controlled4337 checks, never instead.
 * Gate code must branch on plan method: ACCOUNT_BATCH/ERC2612 → Controlled4337;
 * LEVEL3_POLICY → this validator.
 *
 * Presence of this module does **not** mean Stub→estimate→Final→send is wired for Level 3.
 * That sponsorship pipeline must be connected and proven separately after Phase 0.
 */
import { getAddress, isAddressEqual, type Address, type Hex } from "viem";
import { ACTIVATE_BY_OWNER_SELECTOR, decodeActivateByOwnerPolicyHash } from "./activation.js";
import type { CanonicalCall } from "./accountAdapter.js";
import { assertOwnerIsExecutionAccount, LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS } from "./accountAdapter.js";
import type { Level3Plan } from "./plan.js";
import { isLevel3PlanSponsorable } from "./plan.js";

export class Level3GateRefusal extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "Level3GateRefusal";
  }
}

export interface Level3UserOpView {
  sender: Address;
  callData: Hex;
  /** Decoded calls when the adapter can decode; otherwise compare against plan.calls via adapter. */
  decodedCalls?: readonly CanonicalCall[];
}

export function validateLevel3Sponsorship(args: {
  plan: Level3Plan;
  userOp: Level3UserOpView;
  nowMs: number;
  expectedPaymaster: Address;
  encodeCalls: (calls: readonly CanonicalCall[]) => Hex;
}): void {
  const { plan, userOp } = args;
  if (!isLevel3PlanSponsorable(plan, args.nowMs)) {
    throw new Level3GateRefusal("PLAN_NOT_SPONSORABLE", "Level 3 plan cannot be sponsored");
  }
  assertOwnerIsExecutionAccount(plan.owner, plan.executionAccount);
  if (!isAddressEqual(userOp.sender, plan.executionAccount)) {
    throw new Level3GateRefusal("SENDER_MISMATCH", "userOp.sender is not the Level 3 owner EOA");
  }
  if (plan.delegateImplementation === null) {
    throw new Level3GateRefusal("DELEGATE_MISSING", "Level 3 plan has no delegate implementation");
  }
  if (!LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS.has(plan.delegateImplementation.toLowerCase())) {
    throw new Level3GateRefusal(
      "DELEGATE_NOT_ALLOWLISTED",
      "Delegation target is not an allowlisted MetaMask Level 3 path",
    );
  }
  if (plan.expectedPaymaster === null || !isAddressEqual(plan.expectedPaymaster, args.expectedPaymaster)) {
    throw new Level3GateRefusal("PAYMASTER_MISMATCH", "Paymaster does not match the Level 3 plan");
  }

  const encoded = args.encodeCalls(plan.calls);
  if (userOp.decodedCalls !== undefined) {
    assertSameCalls(plan.calls, userOp.decodedCalls);
  } else if (userOp.callData.toLowerCase() !== encoded.toLowerCase()) {
    throw new Level3GateRefusal("CALLDATA_MISMATCH", "userOp.callData does not match the Level 3 plan calls");
  }

  assertActivationBatchShape(plan.calls, plan.spender, plan.policyHash);
}

function assertSameCalls(expected: readonly CanonicalCall[], actual: readonly CanonicalCall[]): void {
  if (expected.length !== actual.length) {
    throw new Level3GateRefusal("CALL_COUNT", "Decoded call count does not match the Level 3 plan");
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
      throw new Level3GateRefusal("CALL_MISMATCH", `Call ${i} does not match the Level 3 plan`);
    }
  }
}

function assertActivationBatchShape(calls: readonly CanonicalCall[], spender: Address, policyHash: Hex): void {
  if (calls.length !== 3) {
    throw new Level3GateRefusal("CALL_COUNT", "Level 3 activation batch must be exactly 3 calls");
  }
  for (const call of calls) {
    if (call.value !== 0n) {
      throw new Level3GateRefusal("ETH_VALUE", "Level 3 activation calls must not send ETH");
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
