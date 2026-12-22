import { concat, decodeFunctionData, encodeFunctionData, keccak256, parseAbi, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { allowanceTransferAbi } from "../src/permit2/client.js";
import {
  PermitPlanError,
  activatePermitPlan,
  createPermitPlan,
  preparePlanPermit,
  readActivationStatus,
  reportWalletCallsStatus,
  sponsoredTermsOf,
  type Erc2612PermitView,
  type PermitPayloadView,
  type PermitPlanDeps,
  type PermitPlanErrorCode,
} from "../src/onboarding/permitPlan.js";
import { boundedSpenderAbi } from "../src/relayer/abi.js";
import { controlled4337AccountAbi, controlledAccountFactoryData } from "../src/sponsored/accounts.js";
import { buildActivateErc2612SponsoredCall } from "../src/sponsored/sponsoredErc2612Call.js";
import {
  ENTRY_POINT_V07,
  SPONSORED_PLAN_VERSION,
  computePlanHash,
  type SponsoredCall,
  type SponsoredPlanTerms,
} from "../src/sponsored/plan.js";
import type { PermitSingle } from "../src/types.js";
import { CHAIN_ID, OTHER_TOKEN, SPENDER, TOKEN, TREASURY } from "./fixtures.js";
import {
  ACCOUNT_CODE,
  ACCOUNT_FACTORY,
  ACCOUNT_IMPLEMENTATION,
  LEVEL2_BINDING,
  MemoryPermitPlanStore,
  MemorySponsorLedger,
  PAYMASTER,
  PERMIT2,
  PLAN_TOKEN,
  POLICY_ID,
  accountBatchActivationReceipt,
  activationReceipt,
  activationTransaction,
  defaultSpender,
  erc2612ActivationReceipt,
  erc2612ActivationTransaction,
  executionAccountOf,
  fakeChain,
  handleOpsTransaction,
  permitTypedData,
  testSponsorship,
  type FakeChainState,
} from "./permitPlanFakes.js";

const erc20Abi = parseAbi(["function approve(address spender,uint256 amount) returns (bool)"]);
const owner = privateKeyToAccount(generatePrivateKey());
const stranger = privateKeyToAccount(generatePrivateKey());
const RELAYER = "0x979e3c91D6e9B03BDD8bD269C5FD5af4E3535af6" as const;
const AMOUNT = 20_000_000n;
const NOW = 1_800_000_000n;
const BLOCK = 9_000_000n;
const TTL = 2_592_000;
const PLAN_ID = "4b0a3c47-7a8f-4c55-9c4d-6f2f1f6b1a10";
const ACTIVATION_HASH: Hex = `0x${"b2".repeat(32)}`;

let state: FakeChainState;
let store: MemoryPermitPlanStore;
let ledger: MemorySponsorLedger;
let submitActivation: ReturnType<typeof vi.fn<PermitPlanDeps["submitActivation"]>>;
let submitErc2612Activation: ReturnType<typeof vi.fn<PermitPlanDeps["submitErc2612Activation"]>>;
let deps: PermitPlanDeps;

beforeEach(() => {
  state = {
    block: { number: BLOCK, timestamp: NOW },
    allowance: () => 0n,
    permit2: { amount: 0n, expiration: 0n, nonce: 3n },
    spender: defaultSpender(),
    transactions: new Map(),
    receipts: new Map(),
    activationTx: null,
  };
  store = new MemoryPermitPlanStore();
  ledger = new MemorySponsorLedger(store);
  submitActivation = vi
    .fn<PermitPlanDeps["submitActivation"]>()
    .mockResolvedValue({ kind: "submitted", hash: ACTIVATION_HASH, nonce: 41 });
  submitErc2612Activation = vi
    .fn<PermitPlanDeps["submitErc2612Activation"]>()
    .mockResolvedValue({ kind: "submitted", hash: ACTIVATION_HASH, nonce: 42 });
  deps = {
    terms: {
      chainId: CHAIN_ID,
      permit2: PERMIT2,
      spender: SPENDER,
      treasury: TREASURY,
      permitTtlSeconds: TTL,
      planTtlSeconds: 1_800,
      sigDeadlineSeconds: 600,
      confirmations: 2,
      sponsorship: testSponsorship(),
      erc2612Enabled: true,
    },
    store,
    ledger,
    chain: fakeChain(state),
    isTokenSupported: (token) => token === TOKEN,
    newPlanId: () => PLAN_ID,
    newPlanToken: () => PLAN_TOKEN,
    submitActivation,
    submitErc2612Activation,
    sponsoredErc2612: { enabled: false, warning: null, recovery: null },
    submitSponsoredErc2612Activation: vi.fn().mockRejectedValue(new Error("sponsored ERC2612 not enabled in this test")),
  };
});

async function codeOf(promise: Promise<unknown>): Promise<PermitPlanErrorCode> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof PermitPlanError) return error.code;
    throw error;
  }
  throw new Error("expected a PermitPlanError");
}

function permit2Payload(view: PermitPayloadView): Extract<PermitPayloadView, { method: "PERMIT2" }> {
  if (view.method !== "PERMIT2") throw new Error(`expected a PERMIT2 payload, got ${view.method}`);
  return view;
}

function erc2612Payload(view: PermitPayloadView): Extract<PermitPayloadView, { method: "ERC2612" }> {
  if (view.method !== "ERC2612") throw new Error(`expected an ERC2612 payload, got ${view.method}`);
  return view;
}

/** Plan with enough allowance and a prepared PermitSingle signed by the owner. */
async function signedPlan(): Promise<{ permit: PermitSingle; signature: Hex }> {
  state.allowance = () => AMOUNT;
  await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });
  await preparePlanPermit(deps, { planId: PLAN_ID, owner: owner.address });
  const permit = (await store.get(PLAN_ID))?.permit;
  if (!permit) throw new Error("permit not saved");
  return { permit, signature: await owner.signTypedData(permitTypedData(permit)) };
}

describe("createPermitPlan", () => {
  it("should plan no approve and persist fixed terms when the allowance already covers the amount", async () => {
    state.allowance = () => AMOUNT;

    const plan = await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });

    expect(plan).toMatchObject({
      id: PLAN_ID,
      chainId: CHAIN_ID,
      token: TOKEN,
      permit2: PERMIT2,
      spender: SPENDER,
      treasury: TREASURY,
      amount: AMOUNT.toString(),
      maxPerPull: "1000000",
      maxPerDay: "5000000",
      permitTtlSeconds: TTL,
      planExpiresAt: Number(NOW) + 1_800,
      method: "PERMIT2",
      accountBatch: null,
      lifetime: { frozenBudget: null, grantable: AMOUNT.toString() },
      alreadyAuthorized: false,
    });
    expect(await store.get(PLAN_ID)).toMatchObject({ amount: AMOUNT, permit: null, createdBlock: BLOCK });
  });

  it("should refuse NO_SPONSORED_PATH and store nothing when the allowance is short, the token takes no permit and Level 2 is not configured", async () => {
    deps.terms = { ...deps.terms, sponsorship: null };

    expect(await codeOf(createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT }))).toBe("NO_SPONSORED_PATH");
    expect(store.plans.size).toBe(0);
  });

  it("should refuse SPONSOR_UNAVAILABLE and store nothing while the account generation cannot be verified on chain", async () => {
    deps.terms = {
      ...deps.terms,
      sponsorship: { policyId: POLICY_ID, binding: async () => Promise.reject(new Error("factory has no code")) },
    };

    expect(await codeOf(createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT }))).toBe("SPONSOR_UNAVAILABLE");
    expect(store.plans.size).toBe(0);
  });

  it("should issue an exact-amount Level 2 plan for the controller's undeployed Controlled4337Account", async () => {
    const plan = await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });

    const expiration = NOW + BigInt(TTL);
    expect(plan).toMatchObject({ method: "ACCOUNT_BATCH", permitTtlSeconds: TTL, alreadyAuthorized: false });
    const stored = await store.get(PLAN_ID);
    if (!stored) throw new Error("plan not stored");
    expect(plan.accountBatch).toEqual({
      version: 2,
      planHash: computePlanHash(sponsoredTermsOf(stored)),
      policyId: POLICY_ID,
      controller: owner.address,
      executionAccount: executionAccountOf(owner.address),
      accountFamily: "ERC4337",
      accountImplementation: ACCOUNT_IMPLEMENTATION,
      accountFactory: ACCOUNT_FACTORY,
      accountFactoryData: controlledAccountFactoryData(owner.address),
      accountCodeHash: LEVEL2_BINDING.codeHash,
      entryPoint: ENTRY_POINT_V07,
      expectedPaymaster: PAYMASTER,
      expiration: Number(expiration),
      createdAt: Number(NOW),
      expiresAt: Number(NOW) + 1_800,
      calls: expect.any(Array),
      accountDeployed: false,
      accountTokenBalance: "0",
      planToken: PLAN_TOKEN,
    });
    expect(stored.sponsored).toMatchObject({ state: "ISSUED", stubCount: 0, userOpNonce: null, expectedPaymaster: PAYMASTER });
    // Only the hash is kept: the token itself is returned to the creator once.
    expect(stored.sponsored?.clientTokenHash).toBe(keccak256(PLAN_TOKEN));
    expect(JSON.stringify(stored, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v))).not.toContain(
      PLAN_TOKEN.slice(2),
    );
    const calls = plan.accountBatch?.calls ?? [];
    expect(calls.map((c) => [c.to, c.value, c.kind])).toEqual([
      [TOKEN, "0x0", "ERC20_APPROVE_PERMIT2"],
      [PERMIT2, "0x0", "PERMIT2_APPROVE"],
      [SPENDER, "0x0", "ACTIVATE"],
    ]);
    const [approve, permit2Approve, activate] = calls;
    if (!approve || !permit2Approve || !activate) throw new Error("expected three calls");
    expect(decodeFunctionData({ abi: erc20Abi, data: approve.data }).args).toEqual([PERMIT2, AMOUNT]);
    expect(decodeFunctionData({ abi: allowanceTransferAbi, data: permit2Approve.data })).toMatchObject({
      functionName: "approve",
      args: [TOKEN, SPENDER, AMOUNT, Number(expiration)],
    });
    expect(decodeFunctionData({ abi: boundedSpenderAbi, data: activate.data })).toMatchObject({
      functionName: "activatePermit2Allowance",
      args: [TOKEN],
    });
    expect(stored).toMatchObject({ method: "ACCOUNT_BATCH", owner: owner.address, permit2Expiration: expiration });
  });

  it("should disclose a deployed account and the token balance the spender would pull from", async () => {
    state.code = ACCOUNT_CODE;
    state.tokenBalance = 100_000_000n;

    const plan = await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });

    expect(plan.accountBatch).toMatchObject({ accountDeployed: true, accountTokenBalance: "100000000" });
  });

  it("should key every read that decides the batch by the execution account, not the controller", async () => {
    const account = executionAccountOf(owner.address);
    const base = fakeChain(state);
    const reads: string[] = [];
    deps.chain = {
      ...base,
      // The EOA has nothing; the account already holds exactly the amount.
      erc20Allowance: async (who) => {
        reads.push(who);
        return who === account ? AMOUNT : 0n;
      },
      erc20Balance: async (who, token) => {
        reads.push(who);
        return base.erc20Balance(who, token);
      },
    };

    const plan = await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });

    expect(reads).toEqual([owner.address, account, account]);
    expect(plan.allowance).toBe(AMOUNT.toString());
    expect(plan.accountBatch?.calls.map((c) => c.kind)).toEqual(["PERMIT2_APPROVE", "ACTIVATE"]);
  });

  it.each<[string, bigint]>([
    ["short non-zero", 5n],
    ["larger than the amount", AMOUNT + 1n],
  ])("should reset a %s allowance to 0 inside the batch before approving exactly the amount", async (_label, current) => {
    const account = executionAccountOf(owner.address);
    deps.chain = { ...fakeChain(state), erc20Allowance: async (who) => (who === account ? current : 0n) };

    const plan = await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });

    const calls = plan.accountBatch?.calls ?? [];
    expect(calls.map((c) => c.kind)).toEqual(["ERC20_APPROVE_ZERO", "ERC20_APPROVE_PERMIT2", "PERMIT2_APPROVE", "ACTIVATE"]);
    const [reset, approve] = calls;
    if (!reset || !approve) throw new Error("expected the reset and the approve");
    expect(decodeFunctionData({ abi: erc20Abi, data: reset.data }).args).toEqual([PERMIT2, 0n]);
    expect(decodeFunctionData({ abi: erc20Abi, data: approve.data }).args).toEqual([PERMIT2, AMOUNT]);
  });

  it("should keep offering the EIP-2612 permit to the EOA ahead of a sponsored account", async () => {
    state.erc2612 = { domain: { name: "USDC", version: "2" }, nonce: 0n, ttl: 604_800n };

    const plan = await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });

    expect(plan).toMatchObject({ method: "ERC2612", accountBatch: null });
  });

  it("should prefer the relayed PermitSingle over a batch when the allowance already covers the amount", async () => {
    state.allowance = () => AMOUNT;

    const plan = await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });

    expect(plan).toMatchObject({ method: "PERMIT2", accountBatch: null });
  });

  it("should refuse unsupported tokens, disabled tokens and an exhausted lifetime budget", async () => {
    expect(await codeOf(createPermitPlan(deps, { owner: owner.address, token: OTHER_TOKEN, amount: AMOUNT }))).toBe(
      "TOKEN_NOT_SUPPORTED",
    );
    state.spender = defaultSpender({ tokenDisabled: true });
    expect(await codeOf(createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT }))).toBe(
      "TOKEN_DISABLED",
    );
    state.spender = defaultSpender({ lifetimeBudget: 10n, spentLifetime: 10n });
    expect(await codeOf(createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT }))).toBe(
      "LIFETIME_BUDGET_EXHAUSTED",
    );
    expect(store.plans.size).toBe(0);
  });

  it("should report alreadyAuthorized only while the ERC-20 allowance to Permit2 still covers the live authorization", async () => {
    state.spender = defaultSpender({ source: "PERMIT2", lifetimeBudget: AMOUNT, spentLifetime: 3_000_000n, remainingLifetime: 17_000_000n });
    state.permit2 = { amount: 17_000_000n, expiration: NOW + 86_400n, nonce: 4n };
    state.allowance = () => 17_000_000n;
    // Short of the new amount and no sponsored path, but already authorized: a plan with nothing to do.
    expect(
      await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT }),
    ).toMatchObject({ alreadyAuthorized: true, method: "PERMIT2", accountBatch: null });

    deps.newPlanId = () => "5c1b4d58-8b9a-4d66-8d5e-7a3a2a7c2b21";
    state.allowance = () => 0n;
    const sponsorship = deps.terms.sponsorship;
    deps.terms = { ...deps.terms, sponsorship: null };
    expect(
      await codeOf(createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT })),
    ).toBe("NO_SPONSORED_PATH");
    deps.terms = { ...deps.terms, sponsorship };
    const revokedApprove = await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });
    expect(revokedApprove).toMatchObject({ alreadyAuthorized: false, method: "ACCOUNT_BATCH" });
  });

  it("should not report alreadyAuthorized for an expired or emptied Permit2 allowance", async () => {
    state.spender = defaultSpender({ source: "PERMIT2", lifetimeBudget: AMOUNT, remainingLifetime: AMOUNT });
    state.allowance = () => AMOUNT;
    state.permit2 = { amount: AMOUNT, expiration: NOW, nonce: 4n };
    expect((await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT })).alreadyAuthorized).toBe(false);

    deps.newPlanId = () => "5c1b4d58-8b9a-4d66-8d5e-7a3a2a7c2b21";
    state.permit2 = { amount: 0n, expiration: NOW + 86_400n, nonce: 4n };
    expect((await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT })).alreadyAuthorized).toBe(false);
  });

  it("should disclose a frozen lifetime budget smaller than the amount", async () => {
    state.spender = defaultSpender({ lifetimeBudget: 15_000_000n, spentLifetime: 5_000_000n });
    state.allowance = () => AMOUNT;

    const plan = await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });

    expect(plan.lifetime).toEqual({ frozenBudget: "15000000", grantable: "10000000" });
  });

  it("should read the EIP-2612 domain in the same round trip as the allowances", async () => {
    const base = fakeChain(state);
    const started: string[] = [];
    let releaseAllowance = (): void => undefined;
    const allowanceAnswered = new Promise<void>((resolve) => (releaseAllowance = resolve));
    deps.chain = {
      ...base,
      erc20Allowance: async (...args) => {
        await allowanceAnswered;
        return base.erc20Allowance(...args);
      },
      erc2612Domain: async (...args) => {
        started.push("erc2612Domain");
        return base.erc2612Domain(...args);
      },
    };

    const plan = createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });
    await vi.waitFor(() => expect(started).toEqual(["erc2612Domain"]));
    releaseAllowance();

    await expect(plan).resolves.toMatchObject({ method: "ACCOUNT_BATCH" });
  });

  it("should refuse a disabled token without leaving a failed early read unhandled", async () => {
    // The allowance covers the amount, so the (failed) domain read is never awaited.
    state.allowance = () => AMOUNT;
    state.spender = defaultSpender({ tokenDisabled: true });
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      deps.chain = {
        ...fakeChain(state),
        erc2612Domain: async () => Promise.reject(new Error("RPC unavailable")),
      };

      expect(await codeOf(createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT }))).toBe(
        "TOKEN_DISABLED",
      );
      await new Promise((resolve) => setTimeout(resolve, 10));

      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("should still fail the plan when an early read it needs failed", async () => {
    deps.chain = { ...fakeChain(state), erc2612Domain: async () => Promise.reject(new Error("RPC unavailable")) };

    await expect(
      createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT }),
    ).rejects.toThrow("RPC unavailable");
  });
});

describe("ACCOUNT_BATCH plans (Sponsored Approval Plan V2)", () => {
  const EXPIRATION = NOW + BigInt(TTL);
  const MINED_AT = BLOCK + 1n;
  const NONCE = 7n;
  const COST = 2_000_000_000_000_000n;
  const GAS_USED_COST = 400_000_000_000_000n;
  const ACCOUNT = executionAccountOf(owner.address);

  beforeEach(async () => {
    await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });
  });

  function planCalls(): readonly SponsoredCall[] {
    const calls = store.plans.get(PLAN_ID)?.sponsored?.calls;
    if (!calls) throw new Error("plan not stored");
    return calls;
  }

  function executeBatch(calls: readonly SponsoredCall[]): Hex {
    return encodeFunctionData({
      abi: controlled4337AccountAbi,
      functionName: "executeBatch",
      args: [calls.map((c) => ({ target: c.to, value: c.value, data: c.data }))],
    });
  }

  /** The bundle that deployed the account and ran the plan's operation (or a tampered one). */
  function bundle(overrides: { callData?: Hex; initCode?: Hex; paymaster?: `0x${string}`; sender?: `0x${string}` } = {}) {
    return handleOpsTransaction({
      sender: overrides.sender ?? ACCOUNT,
      nonce: NONCE,
      callData: overrides.callData ?? executeBatch(planCalls()),
      initCode: overrides.initCode ?? concat([ACCOUNT_FACTORY, controlledAccountFactoryData(owner.address)]),
      ...(overrides.paymaster ? { paymaster: overrides.paymaster } : {}),
    });
  }

  /** What the paymaster gate leaves behind after a signed final request (`userOpHash` omitted: a plan from before it was recorded). */
  async function paymasterDataIssued(userOpHash?: Hex): Promise<void> {
    const reserved = await ledger.reserve({
      planId: PLAN_ID,
      userOpNonce: NONCE,
      costWei: COST,
      windowStart: 0,
      lines: [{ scope: "GLOBAL", key: "*", limitWei: null }],
    });
    expect(reserved).toEqual({ kind: "RESERVED" });
    expect(
      await ledger.transition(PLAN_ID, ["RESERVED"], "PAYMASTER_DATA_ISSUED", { paymaster: PAYMASTER, ...(userOpHash ? { userOpHash } : {}) }),
    ).toBe(true);
  }

  /** The operation mined: its bundle, the EntryPoint event, the receipt and the account's state after it. */
  function landed(
    event: { success?: boolean; paymaster?: `0x${string}` } = {},
    receipt: Partial<Parameters<typeof accountBatchActivationReceipt>[3]> & { amount?: bigint } = {},
    executed: ReturnType<typeof bundle> = bundle(event.paymaster ? { paymaster: event.paymaster } : {}),
  ): void {
    state.transactions.set(ACTIVATION_HASH, executed.tx);
    state.userOperationEvents = [
      {
        txHash: ACTIVATION_HASH,
        blockNumber: MINED_AT,
        userOpHash: executed.userOpHash,
        sender: ACCOUNT,
        paymaster: event.paymaster ?? PAYMASTER,
        nonce: NONCE,
        success: event.success ?? true,
        actualGasCost: GAS_USED_COST,
      },
    ];
    state.receipts.set(
      ACTIVATION_HASH,
      accountBatchActivationReceipt(ACCOUNT, TOKEN, receipt.amount ?? AMOUNT, {
        blockNumber: MINED_AT,
        expiration: EXPIRATION,
        ...receipt,
      }),
    );
    state.code = (blockNumber) => (blockNumber !== undefined && blockNumber >= MINED_AT ? ACCOUNT_CODE : undefined);
    state.accountController = owner.address;
    state.block = { number: MINED_AT + 1n, timestamp: NOW + 24n };
    state.allowance = () => AMOUNT;
    state.permit2 = { amount: AMOUNT, expiration: EXPIRATION, nonce: 0n };
    state.spender = defaultSpender({ source: "PERMIT2", lifetimeBudget: AMOUNT, remainingLifetime: AMOUNT });
  }

  it("should have no signature step: prepare and activate refuse without broadcasting", async () => {
    expect(await codeOf(preparePlanPermit(deps, { planId: PLAN_ID, owner: owner.address }))).toBe("NO_SIGNATURE_STEP");
    expect(
      await codeOf(activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature: `0x${"11".repeat(65)}` })),
    ).toBe("NO_SIGNATURE_STEP");
    expect(submitActivation).not.toHaveBeenCalled();
    expect(submitErc2612Activation).not.toHaveBeenCalled();
  });

  it("should read NOT_STARTED while issued, then EXPIRED once chain time passes the plan expiry", async () => {
    expect(await readActivationStatus(deps, PLAN_ID)).toEqual({ status: "NOT_STARTED" });

    state.block = { number: BLOCK + 200n, timestamp: NOW + 1_801n };
    expect(await readActivationStatus(deps, PLAN_ID)).toMatchObject({ status: "FAILED", message: expect.stringMatching(/^EXPIRED/) });
  });

  it("should read QUEUED while reserved or signed and nothing landed for the nonce", async () => {
    await ledger.reserve({ planId: PLAN_ID, userOpNonce: NONCE, costWei: COST, windowStart: 0, lines: [] });
    expect(await readActivationStatus(deps, PLAN_ID)).toEqual({ status: "QUEUED" });
    await ledger.transition(PLAN_ID, ["RESERVED"], "PAYMASTER_DATA_ISSUED", { paymaster: PAYMASTER });
    expect(await readActivationStatus(deps, PLAN_ID)).toEqual({ status: "QUEUED" });
  });

  it("should report SUBMITTED until the UserOperation has enough confirmations", async () => {
    await paymasterDataIssued();
    landed();
    state.block = { number: MINED_AT, timestamp: NOW + 12n };

    expect(await readActivationStatus(deps, PLAN_ID)).toEqual({
      status: "SUBMITTED",
      hash: ACTIVATION_HASH,
      confirmations: 1,
      requiredConfirmations: 2,
    });
    expect((await store.get(PLAN_ID))?.sponsored).toMatchObject({ state: "SUBMITTED", txHash: ACTIVATION_HASH });
  });

  it("should make the plan ACTIVE only after the readback at the UserOperation block, and charge the actual gas", async () => {
    await paymasterDataIssued();
    landed();
    state.pinnedReads = [];
    const allowanceReads: Array<bigint | undefined> = [];
    state.allowance = (blockNumber) => {
      allowanceReads.push(blockNumber);
      return AMOUNT;
    };

    expect(await readActivationStatus(deps, PLAN_ID)).toEqual({
      status: "CONFIRMED",
      hash: ACTIVATION_HASH,
      grantedAmount: AMOUNT.toString(),
    });
    expect(allowanceReads).toEqual([MINED_AT]);
    expect(state.pinnedReads).toEqual([MINED_AT, MINED_AT]);
    expect((await store.get(PLAN_ID))?.sponsored).toMatchObject({
      state: "CONSUMED",
      grantedAmount: AMOUNT,
      actualGasCost: GAS_USED_COST,
    });
    expect(ledger.reservations.get(PLAN_ID)).toMatchObject({ status: "SETTLED", actualWei: GAS_USED_COST });
    expect(ledger.counters.get("GLOBAL|*|0")).toEqual({ reserved: 0n, spent: GAS_USED_COST });
  });

  it("should stay CONFIRMED after the owner later stops transfers", async () => {
    await paymasterDataIssued();
    landed();
    await readActivationStatus(deps, PLAN_ID);
    state.spender = defaultSpender({ source: "PERMIT2", tokenDisabled: true });
    state.allowance = () => 0n;

    expect(await readActivationStatus(deps, PLAN_ID)).toMatchObject({ status: "CONFIRMED" });
  });

  it.each<[string, () => void]>([
    ["the ERC-20 allowance to Permit2 is below the amount", () => (state.allowance = () => AMOUNT - 1n)],
    ["the ERC-20 allowance to Permit2 is above the amount (not exact)", () => (state.allowance = () => AMOUNT + 1n)],
    ["the account's code is not the plan's generation", () => (state.code = "0x6080604052")],
    ["the account's controller is not the plan's", () => (state.accountController = stranger.address)],
    ["the bundle transaction is unknown to the node", () => state.transactions.clear()],
    ["the Permit2 amount differs", () => (state.permit2 = { amount: AMOUNT + 1n, expiration: EXPIRATION, nonce: 0n })],
    ["the Permit2 expiration differs", () => (state.permit2 = { amount: AMOUNT, expiration: EXPIRATION + 1n, nonce: 0n })],
    ["the pull source is not PERMIT2", () => (state.spender = defaultSpender({ source: "ERC20_ALLOWANCE", lifetimeBudget: AMOUNT, remainingLifetime: AMOUNT }))],
    ["the token is disabled", () => (state.spender = defaultSpender({ source: "PERMIT2", tokenDisabled: true, lifetimeBudget: AMOUNT, remainingLifetime: AMOUNT }))],
    ["no lifetime budget is frozen", () => (state.spender = defaultSpender({ source: "PERMIT2" }))],
  ])("should end VERIFICATION_FAILED and never ACTIVE when %s", async (_label, breakReadback) => {
    await paymasterDataIssued();
    landed();
    breakReadback();

    expect(await readActivationStatus(deps, PLAN_ID)).toMatchObject({
      status: "FAILED",
      hash: ACTIVATION_HASH,
      message: expect.stringMatching(/^VERIFICATION_FAILED/),
    });
    expect(ledger.reservations.get(PLAN_ID)).toMatchObject({ status: "SETTLED", actualWei: GAS_USED_COST });
  });

  it.each<[string, Partial<Parameters<typeof accountBatchActivationReceipt>[3]> & { amount?: bigint }]>([
    ["another Permit2 expiration", { expiration: EXPIRATION + 1n }],
    ["another amount", { amount: AMOUNT - 1n }],
    ["the EIP-2612 source", { source: 2 }],
    ["another emitter", { emitter: TOKEN }],
  ])("should end VERIFICATION_FAILED when the receipt's activation has %s", async (_label, receipt) => {
    await paymasterDataIssued();
    landed({}, receipt);

    expect(await readActivationStatus(deps, PLAN_ID)).toMatchObject({ status: "FAILED", message: expect.stringMatching(/^VERIFICATION_FAILED/) });
  });

  it.each<[string, () => ReturnType<typeof bundle>]>([
    ["calls other than the plan's", () => bundle({ callData: executeBatch(planCalls().slice(0, -1)) })],
    ["another factory call in initCode", () => bundle({ initCode: concat([ACCOUNT_FACTORY, controlledAccountFactoryData(stranger.address)]) })],
    ["no operation for the execution account", () => bundle({ sender: stranger.address })],
  ])("should end VERIFICATION_FAILED when the mined bundle carries %s", async (_label, build) => {
    await paymasterDataIssued();
    landed({}, {}, build());

    expect(await readActivationStatus(deps, PLAN_ID)).toMatchObject({ status: "FAILED", message: expect.stringMatching(/^VERIFICATION_FAILED/) });
    expect((await store.get(PLAN_ID))?.sponsored?.grantedAmount).toBeNull();
  });

  it("should end REVERTED and charge the gas when the UserOperation reverted", async () => {
    await paymasterDataIssued();
    landed({ success: false });

    expect(await readActivationStatus(deps, PLAN_ID)).toMatchObject({ status: "FAILED", message: expect.stringMatching(/^REVERTED/) });
    expect(ledger.counters.get("GLOBAL|*|0")).toEqual({ reserved: 0n, spent: GAS_USED_COST });
  });

  it("should mark SECURITY_FAILURE, charging nothing, when the nonce was used by an operation another paymaster paid", async () => {
    await paymasterDataIssued();
    landed({ paymaster: "0x2222222222222222222222222222222222222222" });

    expect(await readActivationStatus(deps, PLAN_ID)).toMatchObject({
      status: "FAILED",
      message: expect.stringMatching(/^SECURITY_FAILURE: .*paid by/),
    });
    expect(ledger.counters.get("GLOBAL|*|0")).toEqual({ reserved: 0n, spent: 0n });
  });

  it("should settle the plan whose recorded UserOperation is the one that landed", async () => {
    const executed = bundle();
    await paymasterDataIssued(executed.userOpHash);
    landed({}, {}, executed);

    expect(await readActivationStatus(deps, PLAN_ID)).toMatchObject({ status: "CONFIRMED", hash: ACTIVATION_HASH });
    expect(ledger.counters.get("GLOBAL|*|0")).toEqual({ reserved: 0n, spent: GAS_USED_COST });
  });

  it("should release the reservation, charging nothing, when another sponsored operation used the reserved nonce", async () => {
    await paymasterDataIssued(`0x${"ee".repeat(32)}`);
    landed();

    expect(await readActivationStatus(deps, PLAN_ID)).toMatchObject({
      status: "FAILED",
      message: expect.stringMatching(/^RELEASED: .*another sponsored operation/),
    });
    expect((await store.get(PLAN_ID))?.sponsored).toMatchObject({ grantedAmount: null, txHash: null });
    expect(ledger.reservations.get(PLAN_ID)).toMatchObject({ status: "RELEASED" });
    expect(ledger.counters.get("GLOBAL|*|0")).toEqual({ reserved: 0n, spent: 0n });
  });

  it("should mark SECURITY_FAILURE when the stored terms no longer hash to the issued planHash", async () => {
    const stored = store.plans.get(PLAN_ID);
    if (!stored) throw new Error("plan not stored");
    stored.amount = AMOUNT * 2n;

    expect(await readActivationStatus(deps, PLAN_ID)).toMatchObject({
      status: "FAILED",
      message: "SECURITY_FAILURE: PLAN_HASH_MISMATCH",
    });
  });

  it("should refuse a plan from before V2 instead of reading it as authorized", async () => {
    const stored = store.plans.get(PLAN_ID);
    if (!stored) throw new Error("plan not stored");
    stored.sponsored = null;

    expect(await codeOf(readActivationStatus(deps, PLAN_ID))).toBe("PLAN_EXPIRED");
  });

  describe("reportWalletCallsStatus", () => {
    it.each<[string, { status: number; atomic: boolean | null }]>([
      ["600 (partial execution)", { status: 600, atomic: true }],
      ["200 without atomic: true", { status: 200, atomic: false }],
      ["200 with atomic: null", { status: 200, atomic: null }],
    ])("should fail the plan for good on %s, even when the chain later shows the activation", async (_label, report) => {
      await paymasterDataIssued();

      await reportWalletCallsStatus(deps, {
        planId: PLAN_ID,
        owner: owner.address,
        planToken: PLAN_TOKEN,
        report: { ...report, receipts: [] },
      });
      landed();

      expect(await readActivationStatus(deps, PLAN_ID)).toMatchObject({
        status: "FAILED",
        message: expect.stringMatching(/^SECURITY_FAILURE/),
      });
    });

    it("should treat an atomic 200 as a hint and decide ACTIVE from chain", async () => {
      await paymasterDataIssued();
      landed();

      expect(
        await reportWalletCallsStatus(deps, {
          planId: PLAN_ID,
          owner: owner.address,
          planToken: PLAN_TOKEN,
          report: { status: 200, atomic: true, receipts: [{ status: "0x1", transactionHash: ACTIVATION_HASH }] },
        }),
      ).toMatchObject({ status: "CONFIRMED" });
    });

    it("should refuse a report from another owner", async () => {
      expect(
        await codeOf(
          reportWalletCallsStatus(deps, {
            planId: PLAN_ID,
            owner: stranger.address,
            planToken: PLAN_TOKEN,
            report: { status: 600, atomic: true, receipts: [] },
          }),
        ),
      ).toBe("PLAN_OWNER_MISMATCH");
      expect((await store.get(PLAN_ID))?.sponsored?.state).toBe("ISSUED");
    });

    it.each<[string, string]>([
      ["another token", `0x${"7b".repeat(32)}`],
      ["no token", ""],
    ])("should refuse a 600 report with %s and leave the plan sponsorable", async (_label, planToken) => {
      expect(
        await codeOf(
          reportWalletCallsStatus(deps, {
            planId: PLAN_ID,
            owner: owner.address,
            planToken,
            report: { status: 600, atomic: true, receipts: [] },
          }),
        ),
      ).toBe("PLAN_TOKEN_MISMATCH");
      expect((await store.get(PLAN_ID))?.sponsored?.state).toBe("ISSUED");
    });
  });
});

describe("preparePlanPermit (PERMIT2)", () => {
  it("should not hand out a PermitSingle once the allowance dropped below the amount", async () => {
    state.allowance = () => AMOUNT;
    await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });
    state.allowance = () => AMOUNT - 1n;

    expect(await codeOf(preparePlanPermit(deps, { planId: PLAN_ID, owner: owner.address }))).toBe("APPROVAL_REQUIRED");
    expect((await store.get(PLAN_ID))?.permit).toBeNull();
  });

  it("should build the PermitSingle from the Permit2 nonce and chain time and keep handing out the saved one", async () => {
    state.allowance = () => AMOUNT;
    await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });

    const first = await preparePlanPermit(deps, { planId: PLAN_ID, owner: owner.address });
    state.block = { number: BLOCK + 5n, timestamp: NOW + 60n };
    const again = await preparePlanPermit(deps, { planId: PLAN_ID, owner: owner.address });

    expect(first).toEqual({
      method: "PERMIT2",
      planId: PLAN_ID,
      chainId: CHAIN_ID,
      permit2: PERMIT2,
      permit: {
        details: { token: TOKEN, amount: AMOUNT.toString(), expiration: Number(NOW) + TTL, nonce: 3 },
        spender: SPENDER,
        sigDeadline: (NOW + 600n).toString(),
      },
    });
    expect(again).toEqual(first);
  });

  it("should rebuild the PermitSingle when the saved one is about to expire", async () => {
    state.allowance = () => AMOUNT;
    await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });
    const first = permit2Payload(await preparePlanPermit(deps, { planId: PLAN_ID, owner: owner.address }));

    state.block = { number: BLOCK + 50n, timestamp: NOW + 500n };
    const rebuilt = permit2Payload(await preparePlanPermit(deps, { planId: PLAN_ID, owner: owner.address }));

    expect(rebuilt.permit.sigDeadline).toBe((NOW + 1_100n).toString());
    expect(rebuilt.permit.sigDeadline).not.toBe(first.permit.sigDeadline);
  });

  it("should return the saved PermitSingle unchanged once activation started", async () => {
    const { permit, signature } = await signedPlan();
    await activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature });
    state.block = { number: BLOCK + 50n, timestamp: NOW + 590n };
    state.allowance = () => 0n;

    const payload = permit2Payload(await preparePlanPermit(deps, { planId: PLAN_ID, owner: owner.address }));

    expect(payload.permit.sigDeadline).toBe(permit.sigDeadline.toString());
  });

  it("should refuse an expired plan", async () => {
    state.allowance = () => AMOUNT;
    await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });
    state.block = { number: BLOCK + 200n, timestamp: NOW + 1_801n };
    expect(await codeOf(preparePlanPermit(deps, { planId: PLAN_ID, owner: owner.address }))).toBe("PLAN_EXPIRED");
  });
});

describe("activatePermitPlan", () => {
  it("should broadcast once and return SUBMITTED for the owner's signature over the saved PermitSingle", async () => {
    const { permit, signature } = await signedPlan();

    const view = await activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature });

    expect(view).toEqual({ status: "SUBMITTED", hash: ACTIVATION_HASH, requiredConfirmations: 2 });
    expect(submitActivation).toHaveBeenCalledTimes(1);
    expect(submitActivation).toHaveBeenCalledWith(owner.address, permit, signature);
    expect((await store.get(PLAN_ID))?.activation).toMatchObject({ status: "SUBMITTED", relayerNonce: 41 });
  });

  it("should not broadcast again for a retried or concurrent activate", async () => {
    const { signature } = await signedPlan();

    const results = await Promise.all([
      activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature }),
      activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature }),
    ]);
    const retry = await activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature });

    expect(submitActivation).toHaveBeenCalledTimes(1);
    expect(results.map((r) => r.status)).toContain("SUBMITTED");
    expect(results.every((r) => r.status === "SUBMITTED" || r.status === "QUEUED")).toBe(true);
    expect(retry.status).toBe("SUBMITTED");
  });

  it("should reject a signature from another key", async () => {
    const { permit } = await signedPlan();
    const signature = await stranger.signTypedData(permitTypedData(permit));
    expect(await codeOf(activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature }))).toBe(
      "INVALID_SIGNATURE",
    );
    expect(submitActivation).not.toHaveBeenCalled();
  });

  it.each<[string, (permit: PermitSingle) => PermitSingle]>([
    ["spender", (p) => ({ ...p, spender: TREASURY })],
    ["token", (p) => ({ ...p, details: { ...p.details, token: OTHER_TOKEN } })],
    ["amount", (p) => ({ ...p, details: { ...p.details, amount: p.details.amount * 10n } })],
    ["nonce", (p) => ({ ...p, details: { ...p.details, nonce: p.details.nonce + 1n } })],
    ["expiration", (p) => ({ ...p, details: { ...p.details, expiration: p.details.expiration + 1n } })],
  ])("should reject a signature over a PermitSingle with another %s", async (_field, mutate) => {
    const { permit } = await signedPlan();
    const signature = await owner.signTypedData(permitTypedData(mutate(permit)));
    expect(await codeOf(activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature }))).toBe(
      "INVALID_SIGNATURE",
    );
    expect(submitActivation).not.toHaveBeenCalled();
  });

  it("should refuse when the Permit2 nonce moved, the deadline passed or the allowance dropped", async () => {
    const { signature } = await signedPlan();
    const activate = () => activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature });

    state.permit2 = { ...state.permit2, nonce: 4n };
    expect(await codeOf(activate())).toBe("PERMIT_NONCE_CHANGED");
    state.permit2 = { ...state.permit2, nonce: 3n };

    state.block = { number: BLOCK + 60n, timestamp: NOW + 571n };
    expect(await codeOf(activate())).toBe("PERMIT_EXPIRED");
    state.block = { number: BLOCK, timestamp: NOW };

    state.allowance = () => AMOUNT - 1n;
    expect(await codeOf(activate())).toBe("APPROVAL_REQUIRED");
    expect(submitActivation).not.toHaveBeenCalled();
    expect((await store.get(PLAN_ID))?.activation.status).toBe("NONE");
  });

  it("should not relay an already signed PermitSingle once the owner stopped transfers", async () => {
    const { signature } = await signedPlan();
    state.spender = defaultSpender({ tokenDisabled: true });

    expect(await codeOf(activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature }))).toBe(
      "TOKEN_DISABLED",
    );
    expect(submitActivation).not.toHaveBeenCalled();
    expect((await store.get(PLAN_ID))?.activation.status).toBe("NONE");
  });

  it("should refuse a second signature once the plan is activating", async () => {
    const { permit, signature } = await signedPlan();
    await activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature });
    const other = await owner.signTypedData(permitTypedData({ ...permit, sigDeadline: permit.sigDeadline + 1n }));
    expect(await codeOf(activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature: other }))).toBe(
      "SIGNATURE_MISMATCH",
    );
  });

  it("should record UNKNOWN for an uncertain broadcast and FAILED for a rejected simulation", async () => {
    const { signature } = await signedPlan();
    submitActivation.mockResolvedValueOnce({ kind: "uncertain", error: "timeout", nonce: 41 });
    expect(await activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature })).toEqual({
      status: "UNKNOWN",
      message: "timeout",
    });

    store.plans.clear();
    const second = await signedPlan();
    submitActivation.mockResolvedValueOnce({ kind: "rejected", error: "WrongSpender" });
    expect(await activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature: second.signature })).toEqual({
      status: "FAILED",
      message: "Activation simulation failed: WrongSpender",
    });
  });
});

describe("readActivationStatus", () => {
  async function submitted(): Promise<{ permit: PermitSingle; signature: Hex }> {
    const signed = await signedPlan();
    await activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature: signed.signature });
    return signed;
  }

  function activatedChain(permit: PermitSingle) {
    state.permit2 = { amount: AMOUNT, expiration: permit.details.expiration, nonce: permit.details.nonce + 1n };
    state.spender = defaultSpender({ source: "PERMIT2", lifetimeBudget: AMOUNT, remainingLifetime: AMOUNT });
  }

  it("should report SUBMITTED with confirmations before the activation is deep enough", async () => {
    const { permit, signature } = await submitted();
    state.transactions.set(ACTIVATION_HASH, activationTransaction(owner.address, permit, signature, RELAYER));
    state.receipts.set(ACTIVATION_HASH, activationReceipt(owner.address, permit, { blockNumber: BLOCK }));

    expect(await readActivationStatus(deps, PLAN_ID)).toEqual({
      status: "SUBMITTED",
      hash: ACTIVATION_HASH,
      confirmations: 1,
      requiredConfirmations: 2,
    });
  });

  it("should confirm only after the receipt, calldata, event and chain state all match the plan", async () => {
    const { permit, signature } = await submitted();
    state.transactions.set(ACTIVATION_HASH, activationTransaction(owner.address, permit, signature, RELAYER));
    state.receipts.set(ACTIVATION_HASH, activationReceipt(owner.address, permit, { blockNumber: BLOCK - 1n }));
    activatedChain(permit);

    expect(await readActivationStatus(deps, PLAN_ID)).toEqual({
      status: "CONFIRMED",
      hash: ACTIVATION_HASH,
      grantedAmount: AMOUNT.toString(),
    });
    expect(submitActivation).toHaveBeenCalledTimes(1);
  });

  it.each<[string, () => void, string]>([
    ["pull source", () => (state.spender = defaultSpender({ source: "NONE" })), "spender pull source is NONE, not PERMIT2"],
    [
      "disabled token",
      () => (state.spender = defaultSpender({ source: "PERMIT2", tokenDisabled: true, remainingLifetime: AMOUNT })),
      "the token is disabled for the spender",
    ],
    [
      "Permit2 expiration",
      () => (state.permit2 = { ...state.permit2, expiration: state.permit2.expiration + 1n }),
      "Permit2 allowance to the spender is not the signed one",
    ],
  ])("should fail a mined activation whose %s does not match", async (_label, breakState, reason) => {
    const { permit, signature } = await submitted();
    state.transactions.set(ACTIVATION_HASH, activationTransaction(owner.address, permit, signature, RELAYER));
    state.receipts.set(ACTIVATION_HASH, activationReceipt(owner.address, permit, { blockNumber: BLOCK - 1n }));
    activatedChain(permit);
    breakState();

    expect(await readActivationStatus(deps, PLAN_ID)).toEqual({
      status: "FAILED",
      hash: ACTIVATION_HASH,
      message: `Activation mined but ${reason}`,
    });
  });

  it("should fail a mined activation without the plan's AuthorizationActivated event", async () => {
    const { permit, signature } = await submitted();
    state.transactions.set(ACTIVATION_HASH, activationTransaction(owner.address, permit, signature, RELAYER));
    state.receipts.set(ACTIVATION_HASH, activationReceipt(owner.address, permit, { blockNumber: BLOCK - 1n, emitter: TOKEN }));
    activatedChain(permit);

    expect(await readActivationStatus(deps, PLAN_ID)).toMatchObject({
      status: "FAILED",
      message: "Activation mined but no AuthorizationActivated event for the plan",
    });
  });

  it("should fail a reverted activation", async () => {
    const { permit } = await submitted();
    state.receipts.set(
      ACTIVATION_HASH,
      activationReceipt(owner.address, permit, { blockNumber: BLOCK - 1n, status: "reverted" }),
    );
    expect(await readActivationStatus(deps, PLAN_ID)).toEqual({
      status: "FAILED",
      hash: ACTIVATION_HASH,
      message: "The activation reverted",
    });
  });

  it("should keep an UNKNOWN activation unknown without rebroadcasting while the signature is still valid", async () => {
    const { signature } = await signedPlan();
    submitActivation.mockResolvedValueOnce({ kind: "uncertain", error: "timeout", nonce: 41 });
    await activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature });

    expect(await readActivationStatus(deps, PLAN_ID)).toEqual({ status: "UNKNOWN", message: "timeout" });
    expect(await activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature })).toEqual({
      status: "UNKNOWN",
      message: "timeout",
    });
    expect(submitActivation).toHaveBeenCalledTimes(1);
  });

  it("should settle an UNKNOWN activation from the activation event when the permit was consumed", async () => {
    const { signature } = await signedPlan();
    submitActivation.mockResolvedValueOnce({ kind: "uncertain", error: "timeout" });
    await activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature });
    const permit = (await store.get(PLAN_ID))!.permit!;
    state.activationTx = ACTIVATION_HASH;
    state.transactions.set(ACTIVATION_HASH, activationTransaction(owner.address, permit, signature, RELAYER));
    state.receipts.set(ACTIVATION_HASH, activationReceipt(owner.address, permit, { blockNumber: BLOCK - 1n }));
    activatedChain(permit);

    expect(await readActivationStatus(deps, PLAN_ID)).toEqual({
      status: "CONFIRMED",
      hash: ACTIVATION_HASH,
      grantedAmount: AMOUNT.toString(),
    });
  });

  it("should fail an unmined activation once the signature deadline passed and the nonce is unused", async () => {
    const { permit } = await submitted();
    state.block = { number: BLOCK + 100n, timestamp: permit.sigDeadline + 1n };

    expect(await readActivationStatus(deps, PLAN_ID)).toEqual({
      status: "FAILED",
      hash: ACTIVATION_HASH,
      message: "The signature expired before an activation was mined",
    });
  });
});

describe("ERC2612 plans", () => {
  const DOMAIN = { name: "USDC", version: "2" };
  const ERC2612_TTL = 604_800n;
  const TOKEN_NONCE = 7n;

  beforeEach(() => {
    state.erc2612 = { domain: DOMAIN, nonce: TOKEN_NONCE, ttl: ERC2612_TTL };
  });

  /** What a wallet signs for the payload: built from the wire view, not from the server's helper. */
  function walletTypedData(view: Erc2612PermitView) {
    return {
      domain: view.domain,
      types: {
        Permit: [
          { name: "owner", type: "address" },
          { name: "spender", type: "address" },
          { name: "value", type: "uint256" },
          { name: "nonce", type: "uint256" },
          { name: "deadline", type: "uint256" },
        ],
      },
      primaryType: "Permit",
      message: {
        owner: view.owner,
        spender: view.spender,
        value: BigInt(view.value),
        nonce: BigInt(view.nonce),
        deadline: BigInt(view.deadline),
      },
    } as const;
  }

  async function signedErc2612Plan(): Promise<{ view: Erc2612PermitView; signature: Hex }> {
    await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });
    const view = erc2612Payload(await preparePlanPermit(deps, { planId: PLAN_ID, owner: owner.address })).erc2612;
    return { view, signature: await owner.signTypedData(walletTypedData(view)) };
  }

  const activate = (signature: Hex) => activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature });

  describe("createPermitPlan", () => {
    it("should plan one gas-free EIP-2612 permit instead of an approve when the allowance to Permit2 is short", async () => {
      const plan = await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });

      expect(plan).toMatchObject({
        method: "ERC2612",
        accountBatch: null,
        permitTtlSeconds: Number(ERC2612_TTL),
        alreadyAuthorized: false,
      });
      expect(await store.get(PLAN_ID)).toMatchObject({ method: "ERC2612", erc2612Domain: DOMAIN, permit2Expiration: null });
    });

    it("should prefer the relayed EIP-2612 permit over an account batch the wallet could send", async () => {
      const plan = await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });

      expect(plan).toMatchObject({ method: "ERC2612", accountBatch: null });
    });

    it("should plan the account batch the wallet reports, not the permit, when ERC2612 is disabled", async () => {
      deps.terms = { ...deps.terms, erc2612Enabled: false };

      const plan = await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });

      expect(plan).toMatchObject({ method: "ACCOUNT_BATCH" });
      expect((await store.get(PLAN_ID))?.erc2612Domain).toBeNull();
    });

    it("should refuse NO_SPONSORED_PATH, not fall back to the permit, when ERC2612 is disabled and Level 2 is not configured", async () => {
      deps.terms = { ...deps.terms, erc2612Enabled: false, sponsorship: null };

      expect(
        await codeOf(createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT })),
      ).toBe("NO_SPONSORED_PATH");
      expect(store.plans.size).toBe(0);
    });

    it("should keep PERMIT2 when the allowance to Permit2 already covers the amount", async () => {
      state.allowance = () => AMOUNT;

      const plan = await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });

      expect(plan).toMatchObject({ method: "PERMIT2", accountBatch: null, permitTtlSeconds: TTL });
      expect((await store.get(PLAN_ID))?.erc2612Domain).toBeNull();
    });

    it("should move on to an account batch, never an owner-paid approve, when the token takes no permit from the owner", async () => {
      state.erc2612 = { domain: null, nonce: 0n, ttl: ERC2612_TTL };
      const sponsorship = deps.terms.sponsorship;
      deps.terms = { ...deps.terms, sponsorship: null };

      expect(
        await codeOf(createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT })),
      ).toBe("NO_SPONSORED_PATH");
      deps.terms = { ...deps.terms, sponsorship };
      const plan = await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });
      expect(plan.method).toBe("ACCOUNT_BATCH");
    });

    it("should report alreadyAuthorized only while the ERC-20 allowance to the spender covers an unexpired authorization", async () => {
      state.spender = defaultSpender({
        source: "ERC20_ALLOWANCE",
        lifetimeBudget: AMOUNT,
        spentLifetime: 3_000_000n,
        remainingLifetime: 17_000_000n,
        erc2612Expiry: NOW + 86_400n,
      });
      state.spenderAllowance = 17_000_000n;
      expect((await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT })).alreadyAuthorized).toBe(true);

      deps.newPlanId = () => "5c1b4d58-8b9a-4d66-8d5e-7a3a2a7c2b21";
      state.spenderAllowance = 16_999_999n;
      expect((await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT })).alreadyAuthorized).toBe(false);

      deps.newPlanId = () => "6d2c5e69-9cab-4e77-9e6f-8b4b3b8d3c32";
      state.spenderAllowance = 17_000_000n;
      state.spender = { ...state.spender, erc2612Expiry: NOW };
      expect((await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT })).alreadyAuthorized).toBe(false);
    });
  });

  describe("preparePlanPermit", () => {
    it("should build the permit from the token nonce and chain time and keep handing out the saved one", async () => {
      await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });

      const first = await preparePlanPermit(deps, { planId: PLAN_ID, owner: owner.address });
      state.block = { number: BLOCK + 5n, timestamp: NOW + 60n };
      const again = await preparePlanPermit(deps, { planId: PLAN_ID, owner: owner.address });

      expect(first).toEqual({
        method: "ERC2612",
        planId: PLAN_ID,
        chainId: CHAIN_ID,
        erc2612: {
          domain: { ...DOMAIN, chainId: CHAIN_ID, verifyingContract: TOKEN },
          owner: owner.address,
          spender: SPENDER,
          value: AMOUNT.toString(),
          nonce: TOKEN_NONCE.toString(),
          deadline: (NOW + 600n).toString(),
        },
      });
      expect(again).toEqual(first);
      expect((await store.get(PLAN_ID))?.permit).toBeNull();
    });

    it("should rebuild the permit when the token nonce moved", async () => {
      await createPermitPlan(deps, { owner: owner.address, token: TOKEN, amount: AMOUNT });
      await preparePlanPermit(deps, { planId: PLAN_ID, owner: owner.address });
      state.erc2612 = { domain: DOMAIN, nonce: TOKEN_NONCE + 1n, ttl: ERC2612_TTL };

      const rebuilt = erc2612Payload(await preparePlanPermit(deps, { planId: PLAN_ID, owner: owner.address }));

      expect(rebuilt.erc2612.nonce).toBe((TOKEN_NONCE + 1n).toString());
    });
  });

  describe("activatePermitPlan", () => {
    it("should relay the owner's permit once through activateErc2612Permit", async () => {
      const { view, signature } = await signedErc2612Plan();

      const first = await activate(signature);
      const retry = await activate(signature);

      expect(first).toEqual({ status: "SUBMITTED", hash: ACTIVATION_HASH, requiredConfirmations: 2 });
      expect(retry.status).toBe("SUBMITTED");
      expect(submitErc2612Activation).toHaveBeenCalledTimes(1);
      expect(submitErc2612Activation).toHaveBeenCalledWith({
        token: TOKEN,
        owner: owner.address,
        value: AMOUNT,
        deadline: BigInt(view.deadline),
        signature,
      });
      expect(submitActivation).not.toHaveBeenCalled();
    });

    it.each<[string, (view: Erc2612PermitView) => Erc2612PermitView]>([
      ["spender", (v) => ({ ...v, spender: TREASURY })],
      ["value", (v) => ({ ...v, value: (AMOUNT * 10n).toString() })],
      ["nonce", (v) => ({ ...v, nonce: (TOKEN_NONCE + 1n).toString() })],
      ["deadline", (v) => ({ ...v, deadline: (BigInt(v.deadline) + 1n).toString() })],
      ["token", (v) => ({ ...v, domain: { ...v.domain, verifyingContract: OTHER_TOKEN } })],
    ])("should reject a signature over a permit with another %s", async (_field, mutate) => {
      const { view } = await signedErc2612Plan();
      const signature = await owner.signTypedData(walletTypedData(mutate(view)));

      expect(await codeOf(activate(signature))).toBe("INVALID_SIGNATURE");
      expect(submitErc2612Activation).not.toHaveBeenCalled();
    });

    it("should reject another key's signature and a malformed one without broadcasting", async () => {
      const { view } = await signedErc2612Plan();

      expect(await codeOf(activate(await stranger.signTypedData(walletTypedData(view))))).toBe("INVALID_SIGNATURE");
      expect(await codeOf(activate(`0x${"11".repeat(64)}`))).toBe("INVALID_SIGNATURE");
      expect(submitErc2612Activation).not.toHaveBeenCalled();
    });

    it("should refuse when the token nonce moved, the deadline passed or the owner stopped transfers", async () => {
      const { signature } = await signedErc2612Plan();

      state.erc2612 = { domain: DOMAIN, nonce: TOKEN_NONCE + 1n, ttl: ERC2612_TTL };
      expect(await codeOf(activate(signature))).toBe("PERMIT_NONCE_CHANGED");
      state.erc2612 = { domain: DOMAIN, nonce: TOKEN_NONCE, ttl: ERC2612_TTL };

      state.block = { number: BLOCK + 60n, timestamp: NOW + 571n };
      expect(await codeOf(activate(signature))).toBe("PERMIT_EXPIRED");
      state.block = { number: BLOCK, timestamp: NOW };

      state.spender = defaultSpender({ tokenDisabled: true });
      expect(await codeOf(activate(signature))).toBe("TOKEN_DISABLED");

      expect(submitErc2612Activation).not.toHaveBeenCalled();
      expect((await store.get(PLAN_ID))?.activation.status).toBe("NONE");
    });
  });

  describe("readActivationStatus", () => {
    async function submittedErc2612(): Promise<{ view: Erc2612PermitView; signature: Hex }> {
      const signed = await signedErc2612Plan();
      await activate(signed.signature);
      return signed;
    }

    function minedActivation(view: Erc2612PermitView, signature: Hex) {
      state.transactions.set(
        ACTIVATION_HASH,
        erc2612ActivationTransaction(
          { owner: owner.address, token: TOKEN, value: AMOUNT, deadline: BigInt(view.deadline), signature },
          RELAYER,
        ),
      );
      state.receipts.set(
        ACTIVATION_HASH,
        erc2612ActivationReceipt(owner.address, TOKEN, AMOUNT, { blockNumber: BLOCK - 1n, expiration: NOW + ERC2612_TTL }),
      );
    }

    function activatedChain() {
      state.erc2612 = { domain: DOMAIN, nonce: TOKEN_NONCE + 1n, ttl: ERC2612_TTL };
      state.spender = defaultSpender({
        source: "ERC20_ALLOWANCE",
        lifetimeBudget: AMOUNT,
        remainingLifetime: AMOUNT,
        erc2612Expiry: NOW + ERC2612_TTL,
      });
      state.spenderAllowance = AMOUNT;
    }

    it("should confirm only after the calldata, event and chain state all match the plan", async () => {
      const { view, signature } = await submittedErc2612();
      minedActivation(view, signature);
      activatedChain();

      expect(await readActivationStatus(deps, PLAN_ID)).toEqual({
        status: "CONFIRMED",
        hash: ACTIVATION_HASH,
        grantedAmount: AMOUNT.toString(),
      });
    });

    it.each<[string, (view: Erc2612PermitView) => Promise<void> | void, string]>([
      [
        "pull source",
        () => {
          state.spender = { ...state.spender, source: "PERMIT2" };
        },
        "spender pull source is PERMIT2, not ERC20_ALLOWANCE",
      ],
      [
        "authorization expiry",
        () => {
          state.spender = { ...state.spender, erc2612Expiry: NOW };
        },
        "the EIP-2612 authorization already expired",
      ],
      [
        "allowance to the spender",
        () => {
          state.spenderAllowance = AMOUNT - 1n;
        },
        `ERC-20 allowance to the spender (${AMOUNT - 1n}) no longer covers the authorization`,
      ],
      [
        "signature",
        async (view) => minedActivation(view, await stranger.signTypedData(walletTypedData(view))),
        "activation carried another signature than the owner's",
      ],
      [
        "event source",
        () => {
          state.receipts.set(
            ACTIVATION_HASH,
            erc2612ActivationReceipt(owner.address, TOKEN, AMOUNT, {
              blockNumber: BLOCK - 1n,
              expiration: NOW + ERC2612_TTL,
              source: 1,
            }),
          );
        },
        "no AuthorizationActivated event for the plan",
      ],
    ])("should fail a mined activation whose %s does not match", async (_label, breakState, reason) => {
      const { view, signature } = await submittedErc2612();
      minedActivation(view, signature);
      activatedChain();
      await breakState(view);

      expect(await readActivationStatus(deps, PLAN_ID)).toEqual({
        status: "FAILED",
        hash: ACTIVATION_HASH,
        message: `Activation mined but ${reason}`,
      });
    });

    it("should settle an UNKNOWN activation from the activation event once the token nonce was consumed", async () => {
      submitErc2612Activation.mockResolvedValueOnce({ kind: "uncertain", error: "timeout" });
      const { view, signature } = await submittedErc2612();
      state.activationTx = ACTIVATION_HASH;
      minedActivation(view, signature);
      activatedChain();

      expect(await readActivationStatus(deps, PLAN_ID)).toEqual({
        status: "CONFIRMED",
        hash: ACTIVATION_HASH,
        grantedAmount: AMOUNT.toString(),
      });
      expect(submitErc2612Activation).toHaveBeenCalledTimes(1);
    });

    it("should fail once the deadline passed when the nonce was consumed outside an activation", async () => {
      submitErc2612Activation.mockResolvedValueOnce({ kind: "uncertain", error: "timeout" });
      const { view } = await submittedErc2612();
      state.erc2612 = { domain: DOMAIN, nonce: TOKEN_NONCE + 1n, ttl: ERC2612_TTL };
      state.block = { number: BLOCK + 100n, timestamp: BigInt(view.deadline) + 1n };

      expect(await readActivationStatus(deps, PLAN_ID)).toEqual({
        status: "FAILED",
        message: "The permit nonce was consumed without activating the spender",
      });
    });

    it("should fail an unmined activation once the deadline passed and the token nonce is unused", async () => {
      const { view } = await submittedErc2612();
      state.block = { number: BLOCK + 100n, timestamp: BigInt(view.deadline) + 1n };

      expect(await readActivationStatus(deps, PLAN_ID)).toEqual({
        status: "FAILED",
        hash: ACTIVATION_HASH,
        message: "The signature expired before an activation was mined",
      });
    });
  });

  /**
   * Sponsored Executor path: activation is an EntryPoint.handleOps bundle, not a direct spender call.
   * Covers confirm, evidence rejection, FAILED heal only with full evidence, and UNKNOWN without re-sign.
   */
  describe("sponsored Executor readActivationStatus", () => {
    const CONTROLLER = privateKeyToAccount(generatePrivateKey());
    const EXECUTOR = executionAccountOf(CONTROLLER.address);
    const USER_OP_NONCE = 9n;
    const AUTH_EXPIRATION = NOW + ERC2612_TTL;
    const MINED_AT = BLOCK - 1n;

    async function sponsoredSubmitted(signature: Hex, view: Erc2612PermitView): Promise<Hex> {
      const call = buildActivateErc2612SponsoredCall({
        spender: SPENDER,
        owner: owner.address,
        token: TOKEN,
        value: AMOUNT,
        deadline: BigInt(view.deadline),
        signature,
      });
      const plan = store.plans.get(PLAN_ID);
      if (!plan) throw new Error("plan missing");
      const issued: SponsoredPlanTerms = {
        version: SPONSORED_PLAN_VERSION,
        planId: PLAN_ID,
        policyId: POLICY_ID,
        chainId: CHAIN_ID,
        controller: CONTROLLER.address,
        executionAccount: EXECUTOR,
        accountFamily: "ERC4337" as const,
        accountImplementation: ACCOUNT_IMPLEMENTATION,
        accountFactory: ACCOUNT_FACTORY,
        accountCodeHash: LEVEL2_BINDING.codeHash,
        entryPoint: ENTRY_POINT_V07,
        expectedPaymaster: PAYMASTER,
        token: TOKEN,
        permit2: PERMIT2,
        spender: SPENDER,
        amount: AMOUNT,
        expiration: AUTH_EXPIRATION,
        createdAt: NOW,
        expiresAt: plan.expiresAt,
        calls: [call],
      };
      plan.permit2Expiration = AUTH_EXPIRATION;
      plan.signature = signature;
      plan.sponsored = {
        version: SPONSORED_PLAN_VERSION,
        policyId: POLICY_ID,
        controller: CONTROLLER.address,
        executionAccount: EXECUTOR,
        accountFamily: "ERC4337",
        accountImplementation: ACCOUNT_IMPLEMENTATION,
        accountFactory: ACCOUNT_FACTORY,
        accountCodeHash: LEVEL2_BINDING.codeHash,
        entryPoint: ENTRY_POINT_V07,
        expectedPaymaster: PAYMASTER,
        createdAt: NOW,
        calls: [call],
        planHash: computePlanHash(issued),
        clientTokenHash: keccak256(PLAN_TOKEN),
        state: "SUBMITTED",
        stubCount: 1,
        userOpNonce: USER_OP_NONCE,
        costWei: 1_000_000_000_000_000n,
        paymaster: PAYMASTER,
        userOpHash: `0x${"00".repeat(32)}`,
        signedUserOp: null,
        planToken: PLAN_TOKEN,
        txHash: null,
        grantedAmount: null,
        actualGasCost: null,
        error: null,
      };
      plan.activation = {
        status: "SUBMITTED",
        txHash: ACTIVATION_HASH,
        relayerNonce: null,
        grantedAmount: null,
        error: null,
      };
      return call.data;
    }

    function executorBundle(signature: Hex, view: Erc2612PermitView, overrides: { paymaster?: `0x${string}`; callData?: Hex } = {}) {
      const call = buildActivateErc2612SponsoredCall({
        spender: SPENDER,
        owner: owner.address,
        token: TOKEN,
        value: AMOUNT,
        deadline: BigInt(view.deadline),
        signature,
      });
      const callData =
        overrides.callData ??
        encodeFunctionData({
          abi: controlled4337AccountAbi,
          functionName: "execute",
          args: [call.to, call.value, call.data],
        });
      return handleOpsTransaction({
        sender: EXECUTOR,
        nonce: USER_OP_NONCE,
        callData,
        ...(overrides.paymaster ? { paymaster: overrides.paymaster } : {}),
      });
    }

    function landSponsored(signature: Hex, view: Erc2612PermitView, executed = executorBundle(signature, view)) {
      const plan = store.plans.get(PLAN_ID);
      if (!plan?.sponsored) throw new Error("sponsored plan missing");
      plan.sponsored.userOpHash = executed.userOpHash;
      state.transactions.set(ACTIVATION_HASH, executed.tx);
      state.receipts.set(
        ACTIVATION_HASH,
        erc2612ActivationReceipt(owner.address, TOKEN, AMOUNT, {
          blockNumber: MINED_AT,
          expiration: AUTH_EXPIRATION,
        }),
      );
      state.userOperationEvents = [
        {
          txHash: ACTIVATION_HASH,
          blockNumber: MINED_AT,
          userOpHash: executed.userOpHash,
          sender: EXECUTOR,
          paymaster: PAYMASTER,
          nonce: USER_OP_NONCE,
          success: true,
          actualGasCost: 400_000_000_000_000n,
        },
      ];
      state.block = { number: MINED_AT + 2n, timestamp: NOW + 24n };
      state.erc2612 = { domain: DOMAIN, nonce: TOKEN_NONCE + 1n, ttl: ERC2612_TTL };
      state.spender = defaultSpender({
        source: "ERC20_ALLOWANCE",
        lifetimeBudget: AMOUNT,
        remainingLifetime: AMOUNT,
        erc2612Expiry: AUTH_EXPIRATION,
      });
      state.spenderAllowance = AMOUNT;
    }

    it("should confirm a mined EntryPoint handleOps activation when UserOp and spender readback match", async () => {
      const { view, signature } = await signedErc2612Plan();
      await sponsoredSubmitted(signature, view);
      landSponsored(signature, view);

      expect(await readActivationStatus(deps, PLAN_ID)).toEqual({
        status: "CONFIRMED",
        hash: ACTIVATION_HASH,
        grantedAmount: AMOUNT.toString(),
      });
      expect((await store.get(PLAN_ID))?.sponsored?.state).toBe("CONSUMED");
    });

    it.each<[string, (signature: Hex, view: Erc2612PermitView) => void]>([
      [
        "another paymaster",
        (signature, view) => {
          landSponsored(signature, view, executorBundle(signature, view, { paymaster: TREASURY }));
        },
      ],
      [
        "another Executor call",
        (signature, view) => {
          landSponsored(
            signature,
            view,
            executorBundle(signature, view, {
              callData: encodeFunctionData({
                abi: controlled4337AccountAbi,
                functionName: "execute",
                args: [TREASURY, 0n, "0x"],
              }),
            }),
          );
        },
      ],
      [
        "AuthorizationActivated for another owner",
        (signature, view) => {
          landSponsored(signature, view);
          state.receipts.set(
            ACTIVATION_HASH,
            erc2612ActivationReceipt(stranger.address, TOKEN, AMOUNT, {
              blockNumber: MINED_AT,
              expiration: AUTH_EXPIRATION,
            }),
          );
        },
      ],
    ])("should fail when the EntryPoint evidence has %s", async (_label, breakEvidence) => {
      const { view, signature } = await signedErc2612Plan();
      await sponsoredSubmitted(signature, view);
      breakEvidence(signature, view);

      expect(await readActivationStatus(deps, PLAN_ID)).toMatchObject({
        status: "FAILED",
        hash: ACTIVATION_HASH,
        message: expect.stringMatching(/^Activation mined but /),
      });
    });

    it("should heal a prior EntryPoint misclassification only when full evidence passes", async () => {
      const { view, signature } = await signedErc2612Plan();
      await sponsoredSubmitted(signature, view);
      const plan = store.plans.get(PLAN_ID)!;
      plan.activation = {
        status: "FAILED",
        txHash: ACTIVATION_HASH,
        relayerNonce: null,
        grantedAmount: null,
        error: "Activation mined but activation was not sent to the spender",
      };

      // Incomplete evidence: stay FAILED (no heal).
      expect(await readActivationStatus(deps, PLAN_ID)).toMatchObject({
        status: "FAILED",
        message: "Activation mined but activation was not sent to the spender",
      });

      landSponsored(signature, view);
      expect(await readActivationStatus(deps, PLAN_ID)).toEqual({
        status: "CONFIRMED",
        hash: ACTIVATION_HASH,
        grantedAmount: AMOUNT.toString(),
      });
    });

    it("should keep UNKNOWN without rebroadcasting while the signature is still valid", async () => {
      const { view, signature } = await signedErc2612Plan();
      await sponsoredSubmitted(signature, view);
      const plan = store.plans.get(PLAN_ID)!;
      plan.activation = {
        status: "UNKNOWN",
        txHash: null,
        relayerNonce: null,
        grantedAmount: null,
        error: "timeout",
      };
      const submitSponsored = vi.mocked(deps.submitSponsoredErc2612Activation);

      expect(await readActivationStatus(deps, PLAN_ID)).toEqual({ status: "UNKNOWN", message: "timeout" });
      expect(
        await activatePermitPlan(deps, { planId: PLAN_ID, owner: owner.address, signature }),
      ).toEqual({ status: "UNKNOWN", message: "timeout" });
      expect(submitSponsored).not.toHaveBeenCalled();
      expect(submitErc2612Activation).not.toHaveBeenCalled();
    });
  });
});
