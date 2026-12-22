import { getAddress, type Address, type Hex } from "viem";
import {
  assertOwnerIsExecutionAccount,
  type CanonicalCall,
  type Level3WalletSupport,
} from "./accountAdapter.js";
import type { Level3AuthorizationMode } from "./policy.js";

/** Independent plan family — never reuse ACCOUNT_BATCH / ERC2612 V2 interpretation. */
export const LEVEL3_PLAN_VERSION = 3 as const;
export const LEVEL3_PLAN_METHOD = "LEVEL3_POLICY" as const;

export type Level3PlanStatus =
  | "ISSUED"
  | "WALLET_UNSUPPORTED"
  | "AUTHORIZED"
  | "SUBMITTED"
  | "CONFIRMED"
  | "FAILED"
  | "EXPIRED"
  | "UNKNOWN";

export interface Level3Plan {
  planId: string;
  version: typeof LEVEL3_PLAN_VERSION;
  method: typeof LEVEL3_PLAN_METHOD;
  chainId: number;
  owner: Address;
  executionAccount: Address;
  delegateImplementation: Address | null;
  entryPoint: Address | null;
  expectedPaymaster: Address | null;
  spender: Address;
  policyHash: Hex;
  mode: Level3AuthorizationMode;
  calls: readonly CanonicalCall[];
  expiresAt: number;
  walletSupport: Level3WalletSupport;
  status: Level3PlanStatus;
  createdAt: number;
  /** Opaque client token hash for gate auth (same pattern as V2 plan token). */
  clientTokenHash: Hex | null;
}

export function createLevel3PlanDraft(args: {
  planId: string;
  chainId: number;
  owner: Address;
  spender: Address;
  policyHash: Hex;
  mode: Level3AuthorizationMode;
  calls: readonly CanonicalCall[];
  expiresAt: number;
  nowMs: number;
  walletSupport: Level3WalletSupport;
  delegateImplementation: Address | null;
  entryPoint: Address | null;
  expectedPaymaster: Address | null;
}): Level3Plan {
  const owner = getAddress(args.owner);
  assertOwnerIsExecutionAccount(owner, owner);
  if (args.walletSupport !== "supported") {
    return {
      planId: args.planId,
      version: LEVEL3_PLAN_VERSION,
      method: LEVEL3_PLAN_METHOD,
      chainId: args.chainId,
      owner,
      executionAccount: owner,
      delegateImplementation: null,
      entryPoint: null,
      expectedPaymaster: null,
      spender: getAddress(args.spender),
      policyHash: args.policyHash,
      mode: args.mode,
      calls: args.calls,
      expiresAt: args.expiresAt,
      walletSupport: args.walletSupport,
      status: "WALLET_UNSUPPORTED",
      createdAt: args.nowMs,
      clientTokenHash: null,
    };
  }
  if (
    args.delegateImplementation === null ||
    args.entryPoint === null ||
    args.expectedPaymaster === null
  ) {
    throw new Error("Supported Level 3 plan requires delegate, entryPoint and paymaster");
  }
  return {
    planId: args.planId,
    version: LEVEL3_PLAN_VERSION,
    method: LEVEL3_PLAN_METHOD,
    chainId: args.chainId,
    owner,
    executionAccount: owner,
    delegateImplementation: getAddress(args.delegateImplementation),
    entryPoint: getAddress(args.entryPoint),
    expectedPaymaster: getAddress(args.expectedPaymaster),
    spender: getAddress(args.spender),
    policyHash: args.policyHash,
    mode: args.mode,
    calls: args.calls,
    expiresAt: args.expiresAt,
    walletSupport: "supported",
    status: "ISSUED",
    createdAt: args.nowMs,
    clientTokenHash: null,
  };
}

export function isLevel3PlanSponsorable(plan: Level3Plan, nowMs: number): boolean {
  return (
    plan.walletSupport === "supported" &&
    plan.status === "ISSUED" &&
    nowMs / 1000 < plan.expiresAt &&
    plan.delegateImplementation !== null &&
    plan.entryPoint !== null &&
    plan.expectedPaymaster !== null
  );
}
