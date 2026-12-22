import type { Address, Hex } from "viem";
import type { SponsorState } from "./plan.js";

export type BudgetScope = "GLOBAL" | "POLICY" | "OWNER" | "TOKEN";

/** One budget a sponsored UserOperation draws on; `limitWei` null means unlimited (still counted). */
export interface BudgetLine {
  scope: BudgetScope;
  key: string;
  limitWei: bigint | null;
}

export interface SponsorBudgetLimits {
  globalDailyWei: bigint | null;
  policyDailyWei: bigint | null;
  ownerDailyWei: bigint | null;
  tokenDailyWei: bigint | null;
}

const DAY_SECONDS = 86_400;

/** UTC day the budget counters of a reservation made at `nowMs` belong to. */
export function budgetWindowStart(nowMs: number): number {
  return Math.floor(nowMs / 1000 / DAY_SECONDS) * DAY_SECONDS;
}

/** Budget lines in a fixed order, so concurrent reservations lock counters in the same order. */
export function budgetLines(
  limits: SponsorBudgetLimits,
  plan: { policyId: string; controller: Address; token: Address },
): BudgetLine[] {
  return [
    { scope: "GLOBAL", key: "*", limitWei: limits.globalDailyWei },
    { scope: "POLICY", key: plan.policyId, limitWei: limits.policyDailyWei },
    { scope: "OWNER", key: plan.controller.toLowerCase(), limitWei: limits.ownerDailyWei },
    { scope: "TOKEN", key: plan.token.toLowerCase(), limitWei: limits.tokenDailyWei },
  ];
}

export type StubOutcome = "OK" | "NOT_SPONSORABLE" | "STUB_LIMIT";

export type ReserveSponsorOutcome =
  | { kind: "RESERVED" }
  | { kind: "NOT_SPONSORABLE" }
  | { kind: "BUDGET_EXCEEDED"; scope: BudgetScope };

export interface OpenReservation {
  planId: string;
  costWei: bigint;
  reservedAtMs: number;
}

/** Fields a sponsor-state transition may record on the plan. */
export interface SponsorPatch {
  txHash?: Hex;
  paymaster?: Address;
  userOpHash?: Hex;
  grantedAmount?: bigint;
  actualGasCost?: bigint;
  error?: string;
}

/**
 * Plan sponsor state and the budget reservation live in one database, so a final paymaster request
 * reserves both in one transaction or neither. Every transition is a compare-and-set on the current
 * state: a concurrent request that loses sees its expected state gone and gets a refusal.
 */
export interface SponsorLedgerPort {
  /** ISSUED | STUB_VALIDATED → STUB_VALIDATED while fewer than `maxStubs` stub requests were served. */
  markStubValidated(planId: string, maxStubs: number): Promise<StubOutcome>;
  /** The first line that cannot absorb `costWei` more in `windowStart`, or null when all can. */
  budgetShortfall(lines: readonly BudgetLine[], windowStart: number, costWei: bigint): Promise<BudgetScope | null>;
  /**
   * ISSUED | STUB_VALIDATED → RESERVED, recording the UserOperation nonce and its maximum cost, and
   * adds `costWei` to every budget line; nothing changes unless all of it succeeds.
   */
  reserve(args: {
    planId: string;
    userOpNonce: bigint;
    costWei: bigint;
    windowStart: number;
    lines: readonly BudgetLine[];
  }): Promise<ReserveSponsorOutcome>;
  /** Plan-only compare-and-set: `from` → `to` with `patch`. False when the plan was not in `from`. */
  transition(planId: string, from: readonly SponsorState[], to: SponsorState, patch?: SponsorPatch): Promise<boolean>;
  /**
   * Gives an open reservation back to every budget line (nothing was or will be charged) and, when
   * the plan is in `from`, moves it to `to`. Each half applies independently, in one transaction;
   * true when either did.
   */
  release(planId: string, args: { from: readonly SponsorState[]; to: SponsorState; error: string }): Promise<boolean>;
  /**
   * Replaces an open reservation by the gas the EntryPoint actually charged and, when the plan is
   * in `from`, moves it to `to`. Each half applies independently, in one transaction; true when
   * either did.
   */
  settle(
    planId: string,
    args: { actualWei: bigint; from: readonly SponsorState[]; to: SponsorState; patch?: SponsorPatch },
  ): Promise<boolean>;
  listOpenReservations(): Promise<OpenReservation[]>;
}
