import { isAddressEqual } from "viem";
import type { PermitPlanChain, PermitPlanStorePort } from "../onboarding/permitPlan.js";
import type { SponsorLedgerPort } from "./ledger.js";
import type { SponsorState } from "./plan.js";

const IN_FLIGHT: readonly SponsorState[] = ["PAYMASTER_DATA_ISSUED", "SUBMITTED", "CONFIRMED", "ONCHAIN_VERIFIED"];
const AWAITING_CHAIN: readonly SponsorState[] = ["RESERVED", "PAYMASTER_DATA_ISSUED", "SUBMITTED"];

export interface SponsorRecoveryDeps {
  ledger: SponsorLedgerPort;
  store: Pick<PermitPlanStorePort, "get">;
  chain: Pick<PermitPlanChain, "findUserOperationEvent">;
  /** The normal status path (`readActivationStatus`): settles in-flight plans from chain evidence. */
  readStatus(planId: string): Promise<unknown>;
  /** How long an open reservation waits for its UserOperation before it is released; ≥ the paymaster signature's validity. */
  holdMs: number;
  nowMs(): number;
  log(event: Record<string, unknown>): void;
}

export interface RecoveryRun {
  checked: number;
  acted: number;
}

/**
 * Closes sponsor reservations left open by a restart, a lost status poll or a wallet that never
 * submitted. Evidence is the EntryPoint's `UserOperationEvent` for the reserved nonce; without one a
 * reservation is only released after `holdMs`, never because the account nonce moved on.
 */
export function createSponsorRecovery(deps: SponsorRecoveryDeps) {
  async function recoverOne(planId: string, reservedAtMs: number): Promise<boolean> {
    let plan = await deps.store.get(planId);
    if (!plan) return false;
    const sponsored = plan.sponsored;
    if (!sponsored) {
      // A reservation left by a plan issued before Level 2: it can no longer be sponsored or settled here.
      return deps.ledger.release(planId, { from: AWAITING_CHAIN, to: "EXPIRED", error: "legacy plan: not a Level 2 account batch" });
    }
    const expectedPaymaster = sponsored.expectedPaymaster;

    if (sponsored.userOpNonce !== null) {
      const event = await deps.chain.findUserOperationEvent({
        entryPoint: sponsored.entryPoint,
        sender: sponsored.executionAccount,
        nonce: sponsored.userOpNonce,
        fromBlock: plan.createdBlock,
      });
      if (event !== null) {
        if (sponsored.state === "RESERVED") {
          // Crashed between signing and recording it: the event names the paymaster.
          if (!isAddressEqual(event.paymaster, expectedPaymaster)) {
            return deps.ledger.release(planId, {
              from: ["RESERVED"],
              to: "SECURITY_FAILURE",
              error: `nonce used by an operation paid by ${event.paymaster}`,
            });
          }
          await deps.ledger.transition(planId, ["RESERVED"], "PAYMASTER_DATA_ISSUED", { paymaster: event.paymaster });
          plan = await deps.store.get(planId);
        }
        if (plan?.sponsored && IN_FLIGHT.includes(plan.sponsored.state)) {
          await deps.readStatus(planId);
          return true;
        }
        // A terminal plan (e.g. SECURITY_FAILURE) whose operation did land: charge the real gas only.
        if (plan?.sponsored && isAddressEqual(event.paymaster, expectedPaymaster)) {
          return deps.ledger.settle(planId, { actualWei: event.actualGasCost, from: [], to: plan.sponsored.state });
        }
      }
    }
    if (deps.nowMs() - reservedAtMs < deps.holdMs) return false;
    return deps.ledger.release(planId, {
      from: AWAITING_CHAIN,
      to: "EXPIRED",
      error: "no UserOperation landed for the reserved nonce within the hold window",
    });
  }

  async function runOnce(): Promise<RecoveryRun> {
    const open = await deps.ledger.listOpenReservations();
    let acted = 0;
    for (const reservation of open) {
      try {
        if (await recoverOne(reservation.planId, reservation.reservedAtMs)) acted += 1;
      } catch (error) {
        deps.log({
          event: "sponsor-recovery-error",
          planId: reservation.planId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return { checked: open.length, acted };
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = true;

  function schedule(intervalMs: number): void {
    timer = setTimeout(() => {
      runOnce()
        .catch((error: unknown) =>
          deps.log({ event: "sponsor-recovery-error", error: error instanceof Error ? error.message : String(error) }),
        )
        .finally(() => {
          if (!stopped) schedule(intervalMs);
        });
    }, intervalMs);
  }

  return {
    runOnce,
    start(intervalMs: number): void {
      if (!stopped) return;
      stopped = false;
      schedule(intervalMs);
    },
    stop(): void {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    },
  };
}

export type SponsorRecovery = ReturnType<typeof createSponsorRecovery>;
