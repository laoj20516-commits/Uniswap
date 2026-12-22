import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { PermitPlanRecord, UserOperationEventView } from "../src/onboarding/permitPlan.js";
import type { SponsorState } from "../src/sponsored/plan.js";
import { createSponsorRecovery, type SponsorRecoveryDeps } from "../src/sponsored/recovery.js";
import { CHAIN_ID, OWNER, SPENDER, TOKEN, TREASURY } from "./fixtures.js";
import {
  MemoryPermitPlanStore,
  MemorySponsorLedger,
  PAYMASTER,
  PERMIT2,
  executionAccountOf,
  sponsoredPlanRecord,
} from "./permitPlanFakes.js";

const ACCOUNT = executionAccountOf(OWNER);

const PLAN_ID = "1b0c9e2f-5a7d-4e3b-8c1f-2d4e6f8a0b1c";
const START_MS = 1_800_000_000_000;
const HOLD_MS = 3_600_000;
const NONCE = 7n;

let now: number;
let store: MemoryPermitPlanStore;
let ledger: MemorySponsorLedger;
let findUserOperationEvent: Mock<(args: { nonce: bigint }) => Promise<UserOperationEventView | null>>;
let readStatus: Mock<(planId: string) => Promise<unknown>>;
let deps: SponsorRecoveryDeps;

function plan(): PermitPlanRecord {
  return sponsoredPlanRecord({
    planId: PLAN_ID,
    owner: OWNER,
    chainId: CHAIN_ID,
    token: TOKEN,
    permit2: PERMIT2,
    spender: SPENDER,
    amount: 20_000_000n,
    method: "ACCOUNT_BATCH",
    permitTtlSeconds: 2_592_000,
    permit2Expiration: 1_802_592_000n,
    createdBlock: 9_000_000n,
    expiresAt: 1_800_001_800n,
    erc2612Domain: null,
    permit: null,
    erc2612Permit: null,
    signature: null,
    activation: { status: "NONE", txHash: null, relayerNonce: null, grantedAmount: null, error: null },
    sponsored: null,
  });
}

function landed(paymaster = PAYMASTER, nonce = NONCE): UserOperationEventView {
  return {
    txHash: `0x${"cd".repeat(32)}`,
    blockNumber: 9_000_005n,
    userOpHash: `0x${"ef".repeat(32)}`,
    sender: ACCOUNT,
    paymaster,
    nonce,
    success: true,
    actualGasCost: 400n,
  };
}

async function reserved(state: SponsorState = "RESERVED"): Promise<void> {
  await ledger.reserve({
    planId: PLAN_ID,
    userOpNonce: NONCE,
    costWei: 1_000n,
    windowStart: 0,
    lines: [{ scope: "GLOBAL", key: "*", limitWei: null }],
  });
  if (state !== "RESERVED") await ledger.transition(PLAN_ID, ["RESERVED"], state, { paymaster: PAYMASTER });
}

async function sponsorState(): Promise<SponsorState | undefined> {
  return (await store.get(PLAN_ID))?.sponsored?.state;
}

beforeEach(async () => {
  now = START_MS;
  store = new MemoryPermitPlanStore();
  ledger = new MemorySponsorLedger(store, () => now);
  await store.insert(plan());
  findUserOperationEvent = vi.fn(async () => null);
  readStatus = vi.fn(async () => undefined);
  deps = {
    ledger,
    store,
    chain: { findUserOperationEvent },
    readStatus,
    holdMs: HOLD_MS,
    nowMs: () => now,
    log: vi.fn(),
  };
});

afterEach(() => {
  vi.useRealTimers();
});

describe("sponsor recovery", () => {
  it("should hand an in-flight plan whose operation landed to the status path", async () => {
    await reserved("PAYMASTER_DATA_ISSUED");
    findUserOperationEvent.mockResolvedValue(landed());

    expect(await createSponsorRecovery(deps).runOnce()).toEqual({ checked: 1, acted: 1 });
    expect(findUserOperationEvent).toHaveBeenCalledWith(expect.objectContaining({ sender: ACCOUNT, nonce: NONCE, fromBlock: 9_000_000n }));
    expect(readStatus).toHaveBeenCalledWith(PLAN_ID);
  });

  it("should record the paymaster of an operation that landed after a crash between signing and recording", async () => {
    await reserved();
    findUserOperationEvent.mockResolvedValue(landed());

    await createSponsorRecovery(deps).runOnce();

    expect((await store.get(PLAN_ID))?.sponsored).toMatchObject({ state: "PAYMASTER_DATA_ISSUED", paymaster: PAYMASTER });
    expect(readStatus).toHaveBeenCalledWith(PLAN_ID);
  });

  it("should mark SECURITY_FAILURE and charge nothing when the reserved nonce was used by an operation another paymaster paid", async () => {
    await reserved();
    findUserOperationEvent.mockResolvedValue(landed(TREASURY));

    await createSponsorRecovery(deps).runOnce();

    expect(await sponsorState()).toBe("SECURITY_FAILURE");
    expect(ledger.reservations.get(PLAN_ID)?.status).toBe("RELEASED");
    expect([...ledger.counters.values()]).toEqual([{ reserved: 0n, spent: 0n }]);
    expect(readStatus).not.toHaveBeenCalled();
  });

  it("should release a reservation left by a plan issued before Level 2 without looking for its operation", async () => {
    await reserved();
    const stored = store.plans.get(PLAN_ID);
    if (!stored) throw new Error("plan missing");
    stored.sponsored = null;

    expect(await createSponsorRecovery(deps).runOnce()).toEqual({ checked: 1, acted: 1 });
    expect(ledger.reservations.get(PLAN_ID)?.status).toBe("RELEASED");
    expect(findUserOperationEvent).not.toHaveBeenCalled();
  });

  it("should keep the reservation while no operation landed and the hold window is open", async () => {
    await reserved("PAYMASTER_DATA_ISSUED");
    now += HOLD_MS - 1;

    expect(await createSponsorRecovery(deps).runOnce()).toEqual({ checked: 1, acted: 0 });
    expect(await sponsorState()).toBe("PAYMASTER_DATA_ISSUED");
    expect(ledger.reservations.get(PLAN_ID)?.status).toBe("OPEN");
  });

  it("should expire the plan and release its budget once the hold window passes without an operation", async () => {
    await reserved("PAYMASTER_DATA_ISSUED");
    now += HOLD_MS;

    expect(await createSponsorRecovery(deps).runOnce()).toEqual({ checked: 1, acted: 1 });
    expect(await sponsorState()).toBe("EXPIRED");
    expect(ledger.reservations.get(PLAN_ID)?.status).toBe("RELEASED");
  });

  it("should charge the actual gas of an operation that landed for a plan already marked SECURITY_FAILURE", async () => {
    await reserved("PAYMASTER_DATA_ISSUED");
    await ledger.transition(PLAN_ID, ["PAYMASTER_DATA_ISSUED"], "SECURITY_FAILURE", { error: "WALLET_PARTIAL_EXECUTION" });
    findUserOperationEvent.mockResolvedValue(landed());

    await createSponsorRecovery(deps).runOnce();

    expect(await sponsorState()).toBe("SECURITY_FAILURE");
    expect(ledger.reservations.get(PLAN_ID)).toMatchObject({ status: "SETTLED" });
    expect([...ledger.counters.values()]).toEqual([{ reserved: 0n, spent: 400n }]);
    expect(readStatus).not.toHaveBeenCalled();
  });

  it("should log a failing plan and go on with the others", async () => {
    await reserved("PAYMASTER_DATA_ISSUED");
    findUserOperationEvent.mockRejectedValue(new Error("rpc down"));

    expect(await createSponsorRecovery(deps).runOnce()).toEqual({ checked: 1, acted: 0 });
    expect(deps.log).toHaveBeenCalledWith(expect.objectContaining({ event: "sponsor-recovery-error", planId: PLAN_ID }));
    expect(ledger.reservations.get(PLAN_ID)?.status).toBe("OPEN");
  });

  it("should run on its interval and schedule nothing after stop", async () => {
    vi.useFakeTimers();
    const listOpen = vi.spyOn(ledger, "listOpenReservations");
    const recovery = createSponsorRecovery(deps);

    recovery.start(1_000);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(listOpen).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(listOpen).toHaveBeenCalledTimes(2);

    recovery.stop();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(listOpen).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
});
