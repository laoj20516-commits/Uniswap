import { decodeFunctionData, getAddress, isAddressEqual, type Address, type Hex } from "viem";
import { boundedSpenderAbi } from "../relayer/abi.js";
import { decodeControlledAccountCalls } from "./accounts.js";
import { compareCanonicalCalls } from "./callsEquality.js";
import type { SponsoredCall } from "./plan.js";
import { buildActivateErc2612SponsoredCall } from "./sponsoredErc2612Call.js";

export type EvidenceMismatch =
  | { code: string; message: string };

/**
 * Binds the owner's Permit signature to the plan's exact activate calldata and the Executor
 * UserOperation callData. Used before send and when verifying on-chain execution evidence.
 */
export function bindErc2612ActivationEvidence(args: {
  owner: Address;
  token: Address;
  spender: Address;
  value: bigint;
  deadline: bigint;
  permitSignature: Hex;
  plannedCalls: readonly SponsoredCall[];
  executor: Address;
  userOpSender: Address;
  userOpCallData: Hex;
  boundUserOpHash: Hex;
  computedUserOpHash: Hex;
}): EvidenceMismatch | null {
  if (!isAddressEqual(args.userOpSender, args.executor)) {
    return {
      code: "EXECUTOR_SENDER_MISMATCH",
      message: `userOp.sender ${args.userOpSender} is not the project Executor ${args.executor}`,
    };
  }
  if (args.boundUserOpHash.toLowerCase() !== args.computedUserOpHash.toLowerCase()) {
    return {
      code: "USEROP_HASH_MISMATCH",
      message: `bound userOpHash ${args.boundUserOpHash} != computed ${args.computedUserOpHash}`,
    };
  }
  const expected = buildActivateErc2612SponsoredCall({
    spender: args.spender,
    owner: args.owner,
    token: args.token,
    value: args.value,
    deadline: args.deadline,
    signature: args.permitSignature,
  });
  if (args.plannedCalls.length !== 1) {
    return { code: "CALL_COUNT_MISMATCH", message: `plan has ${args.plannedCalls.length} calls, expected 1` };
  }
  const planned = args.plannedCalls[0]!;
  if (planned.kind !== "ACTIVATE_ERC2612") {
    return { code: "CALL_KIND_MISMATCH", message: `plan call kind is ${planned.kind}` };
  }
  if (planned.data.toLowerCase() !== expected.data.toLowerCase() || !isAddressEqual(planned.to, expected.to)) {
    return { code: "PLAN_CALLDATA_MISMATCH", message: "plan call does not match Permit-derived activateErc2612Permit" };
  }
  const decoded = decodeControlledAccountCalls(args.userOpCallData);
  const mismatch = compareCanonicalCalls(args.plannedCalls, decoded);
  if (mismatch !== null) return { code: mismatch.code, message: mismatch.message };

  const activate = decodeFunctionData({ abi: boundedSpenderAbi, data: planned.data });
  if (activate.functionName !== "activateErc2612Permit") {
    return { code: "ACTIVATE_SELECTOR_MISMATCH", message: activate.functionName };
  }
  const [owner, token, value, deadline] = activate.args;
  if (!isAddressEqual(owner, args.owner) || !isAddressEqual(token, args.token)) {
    return { code: "PERMIT_SUBJECT_MISMATCH", message: "activate owner/token do not match the Permit owner" };
  }
  if (value !== args.value || deadline !== args.deadline) {
    return { code: "PERMIT_AMOUNT_MISMATCH", message: "activate value/deadline do not match the plan Permit" };
  }
  return null;
}

/** Post-inclusion readback on the **asset owner** EOA (never the Executor). */
export function assertOwnerActivationReadback(args: {
  owner: Address;
  token: Address;
  spender: Address;
  /** ERC-20 allowance(owner → spender). */
  allowance: bigint;
  expectedAmount: bigint;
  /** BoundedSpender pullSource for (owner, token). */
  pullSource: string;
  remainingLifetime: bigint;
  erc2612Expiry: bigint;
  nowSeconds: bigint;
}): EvidenceMismatch | null {
  if (args.allowance < args.expectedAmount) {
    return {
      code: "OWNER_ALLOWANCE_TOO_LOW",
      message: `owner ${args.owner} allowance to spender is ${args.allowance}, need ≥ ${args.expectedAmount}`,
    };
  }
  if (args.pullSource !== "ERC20_ALLOWANCE") {
    return {
      code: "OWNER_SOURCE_NOT_ERC20",
      message: `pullSource is ${args.pullSource}, expected ERC20_ALLOWANCE`,
    };
  }
  if (args.remainingLifetime < args.expectedAmount) {
    return {
      code: "OWNER_BUDGET_EXHAUSTED",
      message: `remainingLifetime ${args.remainingLifetime} < ${args.expectedAmount}`,
    };
  }
  if (args.erc2612Expiry <= args.nowSeconds) {
    return {
      code: "OWNER_AUTH_EXPIRED",
      message: `erc2612AuthorizationExpiry ${args.erc2612Expiry} is not after now`,
    };
  }
  // Sanity: addresses are checksummed for log correlation.
  getAddress(args.owner);
  getAddress(args.token);
  getAddress(args.spender);
  return null;
}
