import { encodeFunctionData, maxUint256, parseAbi, recoverMessageAddress, size, slice, toHex, type Address, type Hex } from "viem";
import { getUserOperationHash } from "viem/account-abstraction";
import { privateKeyToAccount } from "viem/accounts";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import type { PermitPlanRecord } from "../src/onboarding/permitPlan.js";
import { controlled4337AccountAbi, controlledAccountFactoryData, type Level2Binding } from "../src/sponsored/accounts.js";
import { createPaymasterGate, type PaymasterGateDeps } from "../src/sponsored/paymasterGate.js";
import { ENTRY_POINT_V07, type SponsoredCall } from "../src/sponsored/plan.js";
import { STUB_SIGNATURE, parseUserOperation, signableUserOperation, sponsorPaymasterHash } from "../src/sponsored/userOperation.js";
import { CHAIN_ID, OWNER, SPENDER, TOKEN, TREASURY } from "./fixtures.js";
import {
  ACCOUNT_CODE,
  ACCOUNT_FACTORY,
  LEVEL2_BINDING,
  MemoryPermitPlanStore,
  MemorySponsorLedger,
  PAYMASTER,
  PAYMASTER_SIGNER,
  PAYMASTER_SIGNER_KEY,
  PERMIT2,
  PLAN_TOKEN,
  POLICY_ID,
  executionAccountOf,
  sponsoredPlanRecord,
} from "./permitPlanFakes.js";

const PLAN_ID = "7e2a0c47-7a8f-4c55-9c4d-6f2f1f6b1a10";
const NOW = 1_800_000_000n;
const VALIDITY = 600;
const PM_VERIFICATION_GAS = 60_000n;
const GWEI = 1_000_000_000n;
const ACCOUNT = executionAccountOf(OWNER);
const OTHER: Address = "0x1111111111111111111111111111111111111111";
const erc20Abi = parseAbi(["function approve(address spender,uint256 amount) returns (bool)"]);
const signer = privateKeyToAccount(PAYMASTER_SIGNER_KEY);

interface Call {
  to: Address;
  value: bigint;
  data: Hex;
}

function executeBatch(calls: readonly Call[]): Hex {
  return encodeFunctionData({
    abi: controlled4337AccountAbi,
    functionName: "executeBatch",
    args: [calls.map((c) => ({ target: c.to, value: c.value, data: c.data }))],
  });
}

let store: MemoryPermitPlanStore;
let ledger: MemorySponsorLedger;
let code: Hex | undefined;
let controller: Address;
let latest: { number: bigint; timestamp: bigint };
let baseFee: () => Promise<bigint>;
let deps: PaymasterGateDeps;
let fetchSpy: MockInstance<typeof fetch>;
let planCalls: readonly SponsoredCall[];

function issuedPlan(): PermitPlanRecord {
  return sponsoredPlanRecord(
    {
      planId: PLAN_ID,
      owner: OWNER,
      chainId: CHAIN_ID,
      token: TOKEN,
      permit2: PERMIT2,
      spender: SPENDER,
      amount: 20_000_000n,
      method: "ACCOUNT_BATCH",
      permitTtlSeconds: 2_592_000,
      permit2Expiration: NOW + 2_592_000n,
      createdBlock: 9_000_000n,
      expiresAt: NOW + 1_800n,
      erc2612Domain: null,
      permit: null,
      erc2612Permit: null,
      signature: null,
      activation: { status: "NONE", txHash: null, relayerNonce: null, grantedAmount: null, error: null },
      sponsored: null,
    },
    5n,
  );
}

/** The plan's first operation: the account is not deployed yet, so it carries the factory call. */
function userOp(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sender: ACCOUNT,
    nonce: "0x0",
    factory: ACCOUNT_FACTORY,
    factoryData: controlledAccountFactoryData(OWNER),
    callData: executeBatch(planCalls),
    callGasLimit: "0x30000",
    verificationGasLimit: "0x20000",
    preVerificationGas: "0x10000",
    maxFeePerGas: "0x3b9aca00",
    maxPriorityFeePerGas: "0x3b9aca00",
    paymaster: PAYMASTER,
    paymasterVerificationGasLimit: "0xea60",
    paymasterPostOpGasLimit: "0x0",
    signature: "0x",
    ...overrides,
  };
}

/** Max cost of `userOp()`: (0x10000 + 0x20000 + 0x30000 + 60000 + 0) gas × 1 gwei. */
const OP_COST = (0x10000n + 0x20000n + 0x30000n + PM_VERIFICATION_GAS) * 1_000_000_000n;

/** The context the plan's creator sends: plan id plus the token it was issued. */
function ctx(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { planId: PLAN_ID, planToken: PLAN_TOKEN, ...extra };
}

function request(
  method: string,
  op: Record<string, unknown> = userOp(),
  context: unknown = ctx(),
  entryPoint: string = ENTRY_POINT_V07,
  chainId = "0xaa36a7",
) {
  return { jsonrpc: "2.0", id: 1, method, params: [op, entryPoint, chainId, context] };
}

const stub = (...args: Parameters<typeof request> extends [string, ...infer R] ? R : never) =>
  request("pm_getPaymasterStubData", ...args);
const final = (...args: Parameters<typeof request> extends [string, ...infer R] ? R : never) =>
  request("pm_getPaymasterData", ...args);

function refusal(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null || !("error" in body)) return undefined;
  const error: unknown = body.error;
  if (typeof error !== "object" || error === null || !("data" in error)) return undefined;
  const data: unknown = error.data;
  return typeof data === "object" && data !== null && "reason" in data ? String(data.reason) : undefined;
}

function resultOf(body: unknown): Record<string, unknown> {
  if (typeof body !== "object" || body === null || !("result" in body)) throw new Error(`no result: ${JSON.stringify(body)}`);
  const result: unknown = body.result;
  if (typeof result !== "object" || result === null) throw new Error("result is not an object");
  return { ...result };
}

beforeEach(async () => {
  store = new MemoryPermitPlanStore();
  ledger = new MemorySponsorLedger(store, () => Number(NOW) * 1000);
  const plan = issuedPlan();
  planCalls = plan.sponsored?.calls ?? [];
  await store.insert(plan);
  code = undefined;
  controller = OWNER;
  latest = { number: 9_000_010n, timestamp: NOW + 30n };
  baseFee = async () => GWEI;
  deps = {
    chainId: CHAIN_ID,
    policyId: POLICY_ID,
    binding: async () => LEVEL2_BINDING,
    signPaymasterHash: (hash) => signer.signMessage({ message: { raw: hash } }),
    validitySeconds: VALIDITY,
    paymasterVerificationGasLimit: PM_VERIFICATION_GAS,
    maxStubsPerPlan: 3,
    maxOpCostWei: 10n ** 16n,
    maxPriorityFeeWei: 3n * GWEI,
    baseFeeMultiplier: 3n,
    maxPreVerificationGas: 200_000n,
    maxOpGas: 2_500_000n,
    budget: { globalDailyWei: null, policyDailyWei: null, ownerDailyWei: null, tokenDailyWei: null },
    ratePerMinute: 100,
    store,
    ledger,
    chain: {
      latestBlock: async () => ({ ...latest }),
      baseFeePerGas: () => baseFee(),
      getCode: async () => code,
      accountController: async () => controller,
    },
    nowMs: () => Number(NOW) * 1000,
    log: vi.fn(),
    logUserOperationSamples: false,
  };
  // The gate signs locally: no request may leave the process.
  fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected network call"));
});

afterEach(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
});

async function sponsorState(): Promise<string | undefined> {
  return (await store.get(PLAN_ID))?.sponsored?.state;
}

describe("paymaster gate: stub stage", () => {
  it("should return the project paymaster with a non-final, unsigned stub of the final data's exact length", async () => {
    const response = await createPaymasterGate(deps)(stub(userOp(), ctx({ policyId: POLICY_ID })));

    const result = resultOf(response.body);
    expect(result).toMatchObject({
      paymaster: PAYMASTER,
      paymasterVerificationGasLimit: "0xea60",
      paymasterPostOpGasLimit: "0x0",
      isFinal: false,
    });
    const paymasterData = result.paymasterData as Hex;
    expect(size(paymasterData)).toBe(64 + 65);
    expect(slice(paymasterData, 64)).toBe(STUB_SIGNATURE);
    expect(await sponsorState()).toBe("STUB_VALIDATED");
    expect(ledger.reservations.size).toBe(0);
  });

  it("should accept the first stub without paymaster gas fields (they come from the stub)", async () => {
    const op = userOp({ paymaster: undefined, paymasterVerificationGasLimit: undefined, paymasterPostOpGasLimit: undefined });
    expect(refusal((await createPaymasterGate(deps)(stub(op))).body)).toBeUndefined();
  });

  it("should accept a deployed account controlled by the plan's controller, without a factory", async () => {
    code = ACCOUNT_CODE;
    const response = await createPaymasterGate(deps)(stub(userOp({ factory: undefined, factoryData: undefined })));
    expect(refusal(response.body)).toBeUndefined();
  });

  it("should stop serving stubs for a plan after the configured count", async () => {
    const gate = createPaymasterGate(deps);
    for (let i = 0; i < 3; i += 1) expect(refusal((await gate(stub())).body)).toBeUndefined();
    expect(refusal((await gate(stub())).body)).toBe("STUB_LIMIT");
  });

  it("should refuse a stub the owner's daily budget cannot cover", async () => {
    deps.budget = { ...deps.budget, ownerDailyWei: OP_COST - 1n };
    expect(refusal((await createPaymasterGate(deps)(stub())).body)).toBe("BUDGET_EXCEEDED:OWNER");
  });
});

describe("paymaster gate: refusals (nothing is signed, the plan does not move)", () => {
  const plain = (): Call[] => planCalls.map((c) => ({ to: c.to, value: c.value, data: c.data }));

  it.each<[string, () => ReturnType<typeof request>, string]>([
    ["a non-ERC-7677 method", () => request("eth_sendUserOperation"), "METHOD_NOT_ALLOWED"],
    ["an EntryPoint v0.6 address", () => stub(userOp(), ctx(), "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789"), "ENTRYPOINT_UNSUPPORTED"],
    ["a v0.6 UserOperation (initCode)", () => stub(userOp({ initCode: "0x" })), "ENTRYPOINT_FORMAT_UNSUPPORTED"],
    ["an EIP-7702 eip7702Auth", () => stub(userOp({ eip7702Auth: { address: OTHER, chainId: "0xaa36a7" } })), "ENTRYPOINT_FORMAT_UNSUPPORTED"],
    ["a raw authorization list", () => stub(userOp({ authorization: {} })), "ENTRYPOINT_FORMAT_UNSUPPORTED"],
    ["another chain", () => stub(userOp(), ctx(), ENTRY_POINT_V07, "0x1"), "CHAIN_MISMATCH"],
    ["no plan context", () => stub(userOp(), null), "PLAN_CONTEXT_REQUIRED"],
    ["a plan id that is not a uuid", () => stub(userOp(), { planId: "1" }), "PLAN_CONTEXT_REQUIRED"],
    ["an unknown plan", () => stub(userOp(), { planId: "7e2a0c47-7a8f-4c55-9c4d-6f2f1f6b1a11" }), "PLAN_NOT_FOUND"],
    ["a client policyId that is not the plan's", () => stub(userOp(), ctx({ policyId: "other" })), "POLICY_MISMATCH"],
    ["a client planHash that is not the plan's", () => stub(userOp(), ctx({ planHash: `0x${"ee".repeat(32)}` })), "PLAN_HASH_MISMATCH"],
    ["a plan id without its token", () => stub(userOp(), { planId: PLAN_ID }), "PLAN_TOKEN_MISMATCH"],
    ["another plan's token", () => stub(userOp(), ctx({ planToken: `0x${"7b".repeat(32)}` })), "PLAN_TOKEN_MISMATCH"],
    ["a malformed token", () => stub(userOp(), ctx({ planToken: "7a".repeat(32) })), "PLAN_TOKEN_MISMATCH"],
    ["another paymaster in the operation", () => stub(userOp({ paymaster: OTHER })), "PAYMASTER_MISMATCH"],
    ["another sender", () => stub(userOp({ sender: TREASURY })), "SENDER_MISMATCH"],
    ["the controller's EOA as sender", () => stub(userOp({ sender: OWNER })), "SENDER_MISMATCH"],
    ["another factory", () => stub(userOp({ factory: OTHER })), "ACCOUNT_FACTORY_NOT_ALLOWED"],
    ["createAccount for another controller", () => stub(userOp({ factoryData: controlledAccountFactoryData(TREASURY) })), "FACTORY_DATA_MISMATCH"],
    ["no factory for an undeployed account", () => stub(userOp({ factory: undefined, factoryData: undefined })), "ACCOUNT_IMPLEMENTATION_MISMATCH"],
    ["an unknown selector", () => stub(userOp({ callData: "0xdeadbeef" })), "UNDECODABLE_CALLDATA"],
    [
      "the escape hatch",
      () => stub(userOp({ callData: encodeFunctionData({ abi: controlled4337AccountAbi, functionName: "emergencyExit", args: [[TOKEN], [SPENDER]] }) })),
      "UNSUPPORTED_EXECUTION_MODE",
    ],
    ["an extra call", () => stub(userOp({ callData: executeBatch([...plain(), { to: TOKEN, value: 0n, data: "0x" }]) })), "CALL_COUNT_MISMATCH"],
    [
      "the Permit2 approve ahead of the token approve",
      () => {
        const [reset, approve, permit2Approve, activate] = plain();
        if (!reset || !approve || !permit2Approve || !activate) throw new Error("plan has four calls");
        return stub(userOp({ callData: executeBatch([reset, permit2Approve, approve, activate]) }));
      },
      "TARGET_MISMATCH:1",
    ],
    ["ETH value on a call", () => stub(userOp({ callData: executeBatch(plain().map((c, i) => (i === 2 ? { ...c, value: 1n } : c))) })), "ETH_VALUE_NOT_ALLOWED"],
    [
      "an unlimited approve in place of the exact one",
      () => {
        const unlimited = encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [PERMIT2, maxUint256] });
        return stub(userOp({ callData: executeBatch(plain().map((c, i) => (i === 1 ? { ...c, data: unlimited } : c))) }));
      },
      "CALLDATA_MISMATCH:1",
    ],
  ])("should refuse %s", async (_label, build, reason) => {
    const response = await createPaymasterGate(deps)(build());

    expect(refusal(response.body)).toBe(reason);
    expect(await sponsorState()).toBe("ISSUED");
  });

  it("should refuse a deployed account with a factory call, other code, or another controller", async () => {
    code = ACCOUNT_CODE;
    expect(refusal((await createPaymasterGate(deps)(stub())).body)).toBe("ACCOUNT_FACTORY_NOT_ALLOWED");
    const noFactory = userOp({ factory: undefined, factoryData: undefined });
    controller = TREASURY;
    expect(refusal((await createPaymasterGate(deps)(stub(noFactory))).body)).toBe("CONTROLLER_MISMATCH");
    code = "0x6080604052";
    expect(refusal((await createPaymasterGate(deps)(stub(noFactory))).body)).toBe("ACCOUNT_IMPLEMENTATION_MISMATCH");
  });

  it("should refuse while the account generation cannot be verified on chain", async () => {
    deps.binding = async () => {
      throw new Error("rpc down");
    };
    expect(refusal((await createPaymasterGate(deps)(stub())).body)).toBe("SPONSOR_UNAVAILABLE");
  });

  it("should refuse a plan issued for another account generation or paymaster", async () => {
    const rotated: Level2Binding = { ...LEVEL2_BINDING, paymaster: OTHER };
    deps.binding = async () => rotated;
    expect(refusal((await createPaymasterGate(deps)(stub(userOp({ paymaster: OTHER })))).body)).toBe("PLAN_NOT_SPONSORABLE");
  });

  it("should mark the plan EXPIRED and refuse once chain time passed its expiry", async () => {
    latest = { number: 9_000_200n, timestamp: NOW + 1_801n };
    expect(refusal((await createPaymasterGate(deps)(stub())).body)).toBe("PLAN_EXPIRED");
    expect(await sponsorState()).toBe("EXPIRED");
  });

  it("should mark SECURITY_FAILURE when the stored terms no longer hash to the issued planHash", async () => {
    const stored = store.plans.get(PLAN_ID);
    if (!stored) throw new Error("plan missing");
    stored.spender = TREASURY;

    expect(refusal((await createPaymasterGate(deps)(stub())).body)).toBe("PLAN_HASH_MISMATCH");
    expect(await sponsorState()).toBe("SECURITY_FAILURE");
  });

  it("should rate-limit paymaster requests per execution account", async () => {
    deps.ratePerMinute = 1;
    const gate = createPaymasterGate(deps);
    expect(refusal((await gate(stub())).body)).toBeUndefined();
    expect(refusal((await gate(stub())).body)).toBe("RATE_LIMITED");
  });
});

describe("paymaster gate: final stage", () => {
  it("should reserve the plan and budget before signing, sign exactly this operation, and record PAYMASTER_DATA_ISSUED", async () => {
    deps.budget = { ...deps.budget, ownerDailyWei: OP_COST };
    let stateWhileSigning: string | undefined;
    deps.signPaymasterHash = async (hash) => {
      stateWhileSigning = await sponsorState();
      return signer.signMessage({ message: { raw: hash } });
    };
    const op = userOp();

    const result = resultOf((await createPaymasterGate(deps)(final(op))).body);

    expect(stateWhileSigning).toBe("RESERVED");
    expect(result).toMatchObject({ paymaster: PAYMASTER, paymasterVerificationGasLimit: "0xea60", paymasterPostOpGasLimit: "0x0" });
    expect(result).not.toHaveProperty("isFinal");
    const paymasterData = result.paymasterData as Hex;
    const validUntil = Number(BigInt(slice(paymasterData, 0, 32)));
    expect(validUntil).toBe(Number(latest.timestamp) + VALIDITY);
    expect(BigInt(slice(paymasterData, 32, 64))).toBe(0n);
    const parsed = parseUserOperation(op);
    const signable = parsed.ok ? signableUserOperation(parsed.userOp) : null;
    if (signable === null) throw new Error("op not signable");
    const hash = sponsorPaymasterHash({ op: signable, chainId: CHAIN_ID, paymaster: PAYMASTER, validUntil, validAfter: 0 });
    expect(await recoverMessageAddress({ message: { raw: hash }, signature: slice(paymasterData, 64) })).toBe(PAYMASTER_SIGNER);

    expect((await store.get(PLAN_ID))?.sponsored).toMatchObject({
      state: "PAYMASTER_DATA_ISSUED",
      paymaster: PAYMASTER,
      userOpNonce: 0n,
      costWei: OP_COST,
      userOpHash: getUserOperationHash({
        chainId: CHAIN_ID,
        entryPointAddress: ENTRY_POINT_V07,
        entryPointVersion: "0.7",
        userOperation: {
          sender: signable.sender,
          nonce: signable.nonce,
          ...(signable.deployment ? { factory: signable.deployment.factory, factoryData: signable.deployment.data } : {}),
          callData: signable.callData,
          callGasLimit: signable.callGasLimit,
          verificationGasLimit: signable.verificationGasLimit,
          preVerificationGas: signable.preVerificationGas,
          maxFeePerGas: signable.maxFeePerGas,
          maxPriorityFeePerGas: signable.maxPriorityFeePerGas,
          paymaster: PAYMASTER,
          paymasterVerificationGasLimit: signable.paymasterVerificationGasLimit,
          paymasterPostOpGasLimit: signable.paymasterPostOpGasLimit,
          paymasterData,
          signature: "0x",
        },
      }),
    });
    expect(ledger.reservations.get(PLAN_ID)).toMatchObject({ status: "OPEN", costWei: OP_COST });
  });

  it("should cap the signature's validity at the plan's expiry", async () => {
    latest = { number: 9_000_100n, timestamp: NOW + 1_700n };
    const result = resultOf((await createPaymasterGate(deps)(final())).body);
    expect(Number(BigInt(slice(result.paymasterData as Hex, 0, 32)))).toBe(Number(NOW + 1_800n));
  });

  it("should sign exactly one of two concurrent final requests", async () => {
    const sign = vi.fn((hash: Hex) => signer.signMessage({ message: { raw: hash } }));
    deps.signPaymasterHash = sign;
    const gate = createPaymasterGate(deps);

    const [a, b] = await Promise.all([gate(final()), gate(final())]);

    expect([refusal(a.body), refusal(b.body)].sort()).toEqual(["PLAN_STATE", undefined].sort());
    expect(sign).toHaveBeenCalledTimes(1);
  });

  it("should not let a final request without the plan token take the plan's one reservation", async () => {
    const gate = createPaymasterGate(deps);

    expect(refusal((await gate(final(userOp(), { planId: PLAN_ID }))).body)).toBe("PLAN_TOKEN_MISMATCH");
    expect(ledger.reservations.size).toBe(0);
    expect(await sponsorState()).toBe("ISSUED");
    expect(refusal((await gate(final())).body)).toBeUndefined();
  });

  it("should never sponsor a plan issued before plan tokens", async () => {
    const stored = store.plans.get(PLAN_ID);
    if (!stored?.sponsored) throw new Error("plan missing");
    stored.sponsored.clientTokenHash = null;

    expect(refusal((await createPaymasterGate(deps)(final())).body)).toBe("PLAN_TOKEN_MISMATCH");
    expect(ledger.reservations.size).toBe(0);
  });

  it("should never sign the same plan twice", async () => {
    const gate = createPaymasterGate(deps);
    await gate(final());

    expect(refusal((await gate(final(userOp({ nonce: "0x1" })))).body)).toBe("PLAN_STATE:PAYMASTER_DATA_ISSUED");
    expect(refusal((await gate(stub())).body)).toBe("PLAN_STATE:PAYMASTER_DATA_ISSUED");
  });

  it.each<[string, Record<string, unknown>, string]>([
    ["a missing gas field", { callGasLimit: undefined }, "GAS_FIELDS_REQUIRED"],
    ["a missing priority fee", { maxPriorityFeePerGas: undefined }, "GAS_FIELDS_REQUIRED"],
    ["paymaster gas other than the stub's", { paymasterVerificationGasLimit: "0x30d40" }, "PAYMASTER_GAS_MISMATCH"],
    ["a postOp gas limit", { paymasterPostOpGasLimit: "0x1" }, "PAYMASTER_GAS_MISMATCH"],
    ["a preVerificationGas above the cap", { preVerificationGas: toHex(200_001n) }, "PRE_VERIFICATION_GAS_TOO_HIGH"],
    ["gas limits summing above the cap", { callGasLimit: toHex(2_500_000n) }, "OP_GAS_TOO_HIGH"],
    [
      "a priority fee above the cap",
      { maxPriorityFeePerGas: toHex(3n * GWEI + 1n), maxFeePerGas: toHex(3n * GWEI + 1n) },
      "PRIORITY_FEE_TOO_HIGH",
    ],
    // 1 gwei base fee × 3 + 1 gwei priority = 4 gwei.
    ["a maxFeePerGas more than 3× the base fee above the priority fee", { maxFeePerGas: toHex(4n * GWEI + 1n) }, "MAX_FEE_TOO_HIGH"],
  ])("should refuse %s without reserving", async (_label, overrides, reason) => {
    expect(refusal((await createPaymasterGate(deps)(final(userOp(overrides)))).body)).toBe(reason);
    expect(await sponsorState()).toBe("ISSUED");
    expect(ledger.reservations.size).toBe(0);
  });

  it("should refuse a cost above the per-operation ceiling without reserving", async () => {
    deps.maxOpCostWei = OP_COST - 1n;
    expect(refusal((await createPaymasterGate(deps)(final())).body)).toBe("OP_COST_TOO_HIGH");
    expect(ledger.reservations.size).toBe(0);
  });

  it("should refuse without reserving when the base fee cannot be read", async () => {
    baseFee = async () => {
      throw new Error("rpc down");
    };
    expect(refusal((await createPaymasterGate(deps)(final())).body)).toBe("BASE_FEE_UNAVAILABLE");
    expect(await sponsorState()).toBe("ISSUED");
    expect(ledger.reservations.size).toBe(0);
  });

  it("should sign a maxFeePerGas exactly at 3× the base fee plus the priority fee", async () => {
    const result = resultOf((await createPaymasterGate(deps)(final(userOp({ maxFeePerGas: toHex(4n * GWEI) })))).body);
    expect(result.paymaster).toBe(PAYMASTER);
  });

  it("should sign bundler-quoted fees on a near-zero base fee (Sepolia: 17 wei base, 1.21 gwei priority)", async () => {
    baseFee = async () => 17n;
    const op = userOp({ maxPriorityFeePerGas: toHex(1_209_999_979n), maxFeePerGas: toHex(1_210_000_003n) });
    expect(refusal((await createPaymasterGate(deps)(final(op))).body)).toBeUndefined();
  });

  it("should refuse when a budget line is exhausted and leave the plan sponsorable", async () => {
    deps.budget = { ...deps.budget, globalDailyWei: OP_COST - 1n };
    expect(refusal((await createPaymasterGate(deps)(final())).body)).toBe("BUDGET_EXCEEDED:GLOBAL");
    expect(await sponsorState()).toBe("ISSUED");
  });

  it("should release the plan and the budget when the signer fails", async () => {
    deps.signPaymasterHash = async () => {
      throw new Error("kms unavailable");
    };

    const response = await createPaymasterGate(deps)(final());

    expect(refusal(response.body)).toBe("PAYMASTER_SIGNING_FAILED");
    expect(JSON.stringify(response.body)).not.toContain("kms");
    expect(await sponsorState()).toBe("RELEASED");
    expect(ledger.reservations.get(PLAN_ID)?.status).toBe("RELEASED");
    for (const counter of ledger.counters.values()) expect(counter).toEqual({ reserved: 0n, spent: 0n });
  });
});
