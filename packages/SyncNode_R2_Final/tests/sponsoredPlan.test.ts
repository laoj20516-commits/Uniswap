import { concat, encodeFunctionData, getAddress, maxUint160, parseAbi, type Address, type Hex } from "viem";
import { describe, expect, it, vi } from "vitest";
import {
  AccountRefusal,
  assertControlledAccount,
  cachedLevel2Binding,
  controlled4337AccountAbi,
  controlledAccountFactoryData,
  decodeControlledAccountCalls,
  verifyLevel2Binding,
  type ControlledAccountReads,
  type Level2BindingReads,
} from "../src/sponsored/accounts.js";
import { compareCanonicalCalls } from "../src/sponsored/callsEquality.js";
import { verifyExecutedUserOperation, type ExecutionExpectation } from "../src/sponsored/executionEvidence.js";
import {
  ENTRY_POINT_V07,
  buildSponsoredCalls,
  computePlanHash,
  parseSponsoredCalls,
  serializeSponsoredCalls,
  type SponsoredPlanTerms,
} from "../src/sponsored/plan.js";
import { maxUserOperationCost, parseUserOperation, signableUserOperation } from "../src/sponsored/userOperation.js";
import { CHAIN_ID, OWNER, SPENDER, TOKEN, TREASURY } from "./fixtures.js";
import {
  ACCOUNT_CODE,
  ACCOUNT_FACTORY,
  ACCOUNT_IMPLEMENTATION,
  LEVEL2_BINDING,
  PAYMASTER,
  PAYMASTER_SIGNER,
  PERMIT2,
  executionAccountOf,
  handleOpsTransaction,
} from "./permitPlanFakes.js";

const OTHER: Address = "0x2222222222222222222222222222222222222222";
const ACCOUNT = executionAccountOf(OWNER);

function terms(overrides: Partial<SponsoredPlanTerms> = {}): SponsoredPlanTerms {
  return {
    version: 2,
    planId: "7e2a0c47-7a8f-4c55-9c4d-6f2f1f6b1a10",
    policyId: "syncnode-level2-test",
    chainId: CHAIN_ID,
    controller: OWNER,
    executionAccount: ACCOUNT,
    accountFamily: "ERC4337",
    accountImplementation: ACCOUNT_IMPLEMENTATION,
    accountFactory: ACCOUNT_FACTORY,
    accountCodeHash: LEVEL2_BINDING.codeHash,
    entryPoint: ENTRY_POINT_V07,
    expectedPaymaster: PAYMASTER,
    token: TOKEN,
    permit2: PERMIT2,
    spender: SPENDER,
    amount: 20_000_000n,
    expiration: 1_802_592_000n,
    createdAt: 1_800_000_000n,
    expiresAt: 1_800_001_800n,
    calls: buildSponsoredCalls({
      token: TOKEN,
      permit2: PERMIT2,
      spender: SPENDER,
      amount: 20_000_000n,
      expiration: 1_802_592_000n,
      currentErc20Allowance: 0n,
    }),
    ...overrides,
  };
}

function executeBatch(calls: readonly { to: Address; value: bigint; data: Hex }[]): Hex {
  return encodeFunctionData({
    abi: controlled4337AccountAbi,
    functionName: "executeBatch",
    args: [calls.map((c) => ({ target: c.to, value: c.value, data: c.data }))],
  });
}

describe("Sponsored Approval Plan V2 terms (Level 2)", () => {
  it("should label each authorization call by its target, in execution order", () => {
    expect(terms().calls.map((c) => c.kind)).toEqual(["ERC20_APPROVE_PERMIT2", "PERMIT2_APPROVE", "ACTIVATE"]);
    expect(terms().calls.every((c) => c.value === 0n && c.data === c.data.toLowerCase())).toBe(true);
  });

  it.each<[string, bigint, string[]]>([
    ["equal to the amount: no ERC-20 call", 20_000_000n, ["PERMIT2_APPROVE", "ACTIVATE"]],
    ["zero: approve the amount", 0n, ["ERC20_APPROVE_PERMIT2", "PERMIT2_APPROVE", "ACTIVATE"]],
    ["below the amount: reset to 0 first", 5n, ["ERC20_APPROVE_ZERO", "ERC20_APPROVE_PERMIT2", "PERMIT2_APPROVE", "ACTIVATE"]],
    ["above the amount: reset to 0, then exactly the amount", 30_000_000n, ["ERC20_APPROVE_ZERO", "ERC20_APPROVE_PERMIT2", "PERMIT2_APPROVE", "ACTIVATE"]],
  ])("should converge the ERC-20 allowance to exactly the amount when it is %s", (_label, current, kinds) => {
    const calls = buildSponsoredCalls({
      token: TOKEN,
      permit2: PERMIT2,
      spender: SPENDER,
      amount: 20_000_000n,
      expiration: 1n,
      currentErc20Allowance: current,
    });
    expect(calls.map((c) => c.kind)).toEqual(kinds);
  });

  it("should refuse an unlimited amount", () => {
    expect(() =>
      buildSponsoredCalls({ token: TOKEN, permit2: PERMIT2, spender: SPENDER, amount: maxUint160, expiration: 1n, currentErc20Allowance: 0n }),
    ).toThrow();
  });

  it("should hash the same terms to the same planHash regardless of address case", () => {
    expect(computePlanHash(terms({ token: `0x${TOKEN.slice(2).toLowerCase()}` }))).toBe(computePlanHash(terms()));
  });

  it.each<[string, Partial<SponsoredPlanTerms>]>([
    ["planId", { planId: "7e2a0c47-7a8f-4c55-9c4d-6f2f1f6b1a11" }],
    ["policyId", { policyId: "other" }],
    ["chainId", { chainId: 1 }],
    ["controller", { controller: TREASURY }],
    ["executionAccount", { executionAccount: TREASURY }],
    ["accountImplementation", { accountImplementation: OTHER }],
    ["accountFactory", { accountFactory: OTHER }],
    ["accountCodeHash", { accountCodeHash: `0x${"ab".repeat(32)}` }],
    ["entryPoint", { entryPoint: "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789" }],
    ["expectedPaymaster", { expectedPaymaster: OTHER }],
    ["token", { token: TREASURY }],
    ["spender", { spender: TREASURY }],
    ["amount", { amount: 20_000_001n }],
    ["expiration", { expiration: 1_802_592_001n }],
    ["createdAt", { createdAt: 1_800_000_001n }],
    ["expiresAt", { expiresAt: 1_800_001_801n }],
    ["call order", { calls: [...terms().calls].reverse() }],
    ["a call kind", { calls: terms().calls.map((c, i) => (i === 0 ? { ...c, kind: "BUSINESS" as const } : c)) }],
  ])("should change the planHash when %s changes", (_label, overrides) => {
    expect(computePlanHash(terms(overrides))).not.toBe(computePlanHash(terms()));
  });

  it("should round-trip stored calls and refuse corrupt ones", () => {
    const calls = terms().calls;
    expect(parseSponsoredCalls(serializeSponsoredCalls(calls))).toEqual(calls);
    expect(() => parseSponsoredCalls("[]")).toThrow(/Corrupt/);
    expect(() => parseSponsoredCalls(JSON.stringify([{ ...JSON.parse(serializeSponsoredCalls(calls))[0], value: "-1" }]))).toThrow(
      /Corrupt/,
    );
    expect(() => parseSponsoredCalls(JSON.stringify([{ ...JSON.parse(serializeSponsoredCalls(calls))[0], kind: "TRANSFER" }]))).toThrow(
      /Corrupt/,
    );
  });
});

describe("compareCanonicalCalls", () => {
  const planned = terms().calls;
  const decoded = () => planned.map((c) => ({ to: c.to, value: c.value, data: c.data }));

  it("should accept byte-identical calls, ignoring hex case", () => {
    const upper = decoded().map((c) => ({ ...c, data: `0x${c.data.slice(2).toUpperCase()}` as const }));
    expect(compareCanonicalCalls(planned, upper)).toBeNull();
  });

  it("should refuse a planned call carrying ETH even when the actual call matches it", () => {
    const withValue = planned.map((c, i) => (i === 0 ? { ...c, value: 1n } : c));
    expect(compareCanonicalCalls(withValue, decoded().map((c, i) => (i === 0 ? { ...c, value: 1n } : c)))?.code).toBe(
      "ETH_VALUE_NOT_ALLOWED",
    );
  });

  it("should name the first differing call", () => {
    expect(compareCanonicalCalls(planned, decoded().map((c, i) => (i === 2 ? { ...c, data: `${c.data}00` as const } : c)))?.code).toBe(
      "CALLDATA_MISMATCH:2",
    );
  });
});

describe("Controlled4337Account callData decoder", () => {
  const planned = terms().calls;

  it("should decode executeBatch into the ordered calls", () => {
    expect(decodeControlledAccountCalls(executeBatch(planned))).toEqual(planned.map((c) => ({ to: c.to, value: 0n, data: c.data })));
  });

  it("should decode execute into one call", () => {
    const [first] = planned;
    if (!first) throw new Error("no planned call");
    const callData = encodeFunctionData({ abi: controlled4337AccountAbi, functionName: "execute", args: [first.to, 0n, first.data] });
    expect(decodeControlledAccountCalls(callData)).toEqual([{ to: first.to, value: 0n, data: first.data }]);
  });

  it.each<[string, Hex, string]>([
    ["an unknown selector", "0xdeadbeef", "UNDECODABLE_CALLDATA"],
    ["a truncated executeBatch", executeBatch(planned).slice(0, 80) as Hex, "UNDECODABLE_CALLDATA"],
    [
      "the controller's escape hatch",
      encodeFunctionData({ abi: controlled4337AccountAbi, functionName: "emergencyExit", args: [[TOKEN], [SPENDER]] }),
      "UNSUPPORTED_EXECUTION_MODE",
    ],
    [
      "an ERC-7579 execute(mode, data)",
      encodeFunctionData({
        abi: parseAbi(["function execute(bytes32 mode,bytes executionCalldata)"]),
        functionName: "execute",
        args: [`0x${"00".repeat(32)}`, "0x"],
      }),
      "UNDECODABLE_CALLDATA",
    ],
  ])("should refuse %s", (_label, callData, code) => {
    expect(() => decodeControlledAccountCalls(callData)).toThrow(expect.objectContaining({ code }));
  });
});

describe("Controlled4337Account ownership (assertControlledAccount)", () => {
  function reads(code: Hex | undefined, controller: Address = OWNER): ControlledAccountReads {
    return { getCode: async () => code, accountController: async () => controller };
  }
  const deployment = { factory: ACCOUNT_FACTORY, data: controlledAccountFactoryData(OWNER) };
  const check = (args: { sender?: Address; code?: Hex | undefined; controller?: Address; deployment?: typeof deployment }) =>
    assertControlledAccount({
      binding: LEVEL2_BINDING,
      sender: args.sender ?? ACCOUNT,
      controller: OWNER,
      deployment: args.deployment,
      reads: reads(args.code, args.controller),
    });

  it("should accept a deployed clone of the generation controlled by the plan's controller, without a factory", async () => {
    await expect(check({ code: ACCOUNT_CODE })).resolves.toBeUndefined();
  });

  it("should accept an undeployed account its first operation deploys with createAccount(controller, 0)", async () => {
    await expect(check({ code: undefined, deployment })).resolves.toBeUndefined();
  });

  it.each<[string, Parameters<typeof check>[0], string]>([
    ["a sender that is not the controller's predicted account", { sender: OTHER, code: ACCOUNT_CODE }, "CONTROLLER_MISMATCH"],
    ["the controller's EOA itself as sender", { sender: OWNER, code: undefined, deployment }, "CONTROLLER_MISMATCH"],
    ["a deployed account whose controller() is someone else", { code: ACCOUNT_CODE, controller: OTHER }, "CONTROLLER_MISMATCH"],
    ["a deployed account with other code", { code: "0x6080604052" }, "ACCOUNT_IMPLEMENTATION_MISMATCH"],
    ["a factory call for a deployed account", { code: ACCOUNT_CODE, deployment }, "ACCOUNT_FACTORY_NOT_ALLOWED"],
    ["an undeployed account without a factory", { code: undefined }, "ACCOUNT_IMPLEMENTATION_MISMATCH"],
    ["another factory", { code: undefined, deployment: { ...deployment, factory: OTHER } }, "ACCOUNT_FACTORY_NOT_ALLOWED"],
    [
      "createAccount for another controller",
      { code: undefined, deployment: { ...deployment, data: controlledAccountFactoryData(OTHER) } },
      "FACTORY_DATA_MISMATCH",
    ],
  ])("should refuse %s", async (_label, args, code) => {
    await expect(check(args)).rejects.toThrow(AccountRefusal);
    await expect(check(args)).rejects.toMatchObject({ code });
  });
});

describe("verifyLevel2Binding", () => {
  type PaymasterPolicy = Awaited<ReturnType<Level2BindingReads["paymasterPolicy"]>>;
  function chainReads(
    overrides: Partial<Awaited<ReturnType<Level2BindingReads["implementationPolicy"]>>> = {},
    signer = PAYMASTER_SIGNER,
    paymaster: Partial<PaymasterPolicy> = {},
  ) {
    const reads: Level2BindingReads = {
      getCode: async () => "0x60016000",
      factoryImplementation: async () => ACCOUNT_IMPLEMENTATION,
      implementationPolicy: async () => ({
        entryPoint: ENTRY_POINT_V07,
        expectedPaymaster: PAYMASTER,
        permit2: getAddress(PERMIT2),
        factory: ACCOUNT_FACTORY,
        ...overrides,
      }),
      paymasterPolicy: async () => ({
        entryPoint: ENTRY_POINT_V07,
        verifyingSigner: signer,
        deposit: 10n ** 17n,
        staked: true,
        stake: 5n * 10n ** 16n,
        unstakeDelaySec: 86_400,
        ...paymaster,
      }),
    };
    return reads;
  }
  const verify = (reads: Level2BindingReads) =>
    verifyLevel2Binding({
      chainId: CHAIN_ID,
      factory: ACCOUNT_FACTORY,
      paymaster: PAYMASTER,
      paymasterSigner: PAYMASTER_SIGNER,
      permit2: getAddress(PERMIT2),
      minPaymasterStake: 5n * 10n ** 16n,
      reads,
    });

  it("should bind the generation whose immutables pin our EntryPoint, paymaster, Permit2 and factory", async () => {
    await expect(verify(chainReads())).resolves.toEqual({ ok: true, binding: LEVEL2_BINDING, deposit: 10n ** 17n });
  });

  it.each<[string, Level2BindingReads, RegExp]>([
    ["an implementation pinned to another paymaster", chainReads({ expectedPaymaster: OTHER }), /expectedPaymaster/],
    ["an implementation on another EntryPoint", chainReads({ entryPoint: "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789" }), /EntryPoint/],
    ["an implementation using another Permit2", chainReads({ permit2: OTHER }), /Permit2/],
    ["an implementation made by another factory", chainReads({ factory: OTHER }), /factory/],
    ["a paymaster whose signer is not our key", chainReads({}, getAddress(OTHER)), /verifyingSigner/],
    ["an unstaked paymaster", chainReads({}, PAYMASTER_SIGNER, { staked: false, stake: 0n, unstakeDelaySec: 0 }), /not staked/],
    ["a paymaster unlocking its stake (unstakeDelay under a day)", chainReads({}, PAYMASTER_SIGNER, { unstakeDelaySec: 86_399 }), /not staked/],
    ["a stake below the bundler's minimum", chainReads({}, PAYMASTER_SIGNER, { stake: 5n * 10n ** 16n - 1n }), /SPONSOR_MIN_PAYMASTER_STAKE_WEI/],
    ["a factory address without code", { ...chainReads(), getCode: async () => "0x" }, /no code/],
  ])("should refuse %s", async (_label, reads, message) => {
    const result = await verify(reads);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join("; ")).toMatch(message);
  });
});

describe("cachedLevel2Binding", () => {
  function setup() {
    let now = 1_000;
    const read = vi.fn<() => Promise<typeof LEVEL2_BINDING>>().mockResolvedValue(LEVEL2_BINDING);
    const binding = cachedLevel2Binding(read, 60_000, () => now);
    return { read, binding, advance: (ms: number) => (now += ms) };
  }

  it("should share one read within the TTL", async () => {
    const { read, binding, advance } = setup();

    await expect(binding()).resolves.toEqual(LEVEL2_BINDING);
    advance(59_999);
    await expect(binding()).resolves.toEqual(LEVEL2_BINDING);

    expect(read).toHaveBeenCalledTimes(1);
  });

  it("should refuse once the TTL passes and the signer was rotated on chain", async () => {
    const { read, binding, advance } = setup();
    await binding();
    read.mockRejectedValueOnce(new Error("paymaster verifyingSigner is not the address of SPONSOR_PAYMASTER_SIGNER_KEY"));

    advance(60_000);

    await expect(binding()).rejects.toThrow(/verifyingSigner/);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("should never reuse a failed read", async () => {
    const { read, binding } = setup();
    read.mockRejectedValueOnce(new Error("rpc down"));

    await expect(binding()).rejects.toThrow("rpc down");
    await expect(binding()).resolves.toEqual(LEVEL2_BINDING);
    expect(read).toHaveBeenCalledTimes(2);
  });
});

describe("parseUserOperation (EntryPoint v0.7 only)", () => {
  const base = {
    sender: ACCOUNT.toLowerCase(),
    nonce: "0x1",
    callData: "0xABCD",
    callGasLimit: "0x10",
    verificationGasLimit: "0x20",
    preVerificationGas: "0x30",
    maxFeePerGas: "0x2",
    maxPriorityFeePerGas: "0x1",
    paymasterVerificationGasLimit: "0x40",
    paymasterPostOpGasLimit: "0x0",
  };

  it("should normalize the sender and calldata and carry the factory deployment and paymaster", () => {
    const parsed = parseUserOperation({ ...base, factory: ACCOUNT_FACTORY, factoryData: "0xAA", paymaster: PAYMASTER.toLowerCase() });
    expect(parsed).toMatchObject({
      ok: true,
      userOp: { sender: ACCOUNT, callData: "0xabcd", deployment: { factory: ACCOUNT_FACTORY, data: "0xaa" }, paymaster: PAYMASTER },
    });
  });

  it.each(["initCode", "paymasterAndData", "eip7702Auth", "authorization"])("should refuse a request carrying %s", (field) => {
    expect(parseUserOperation({ ...base, [field]: "0x" })).toMatchObject({ ok: false, code: "ENTRYPOINT_FORMAT_UNSUPPORTED" });
  });

  it("should refuse factoryData without a factory", () => {
    expect(parseUserOperation({ ...base, factoryData: "0xaa" })).toMatchObject({ ok: false, code: "MALFORMED_USER_OPERATION" });
  });

  it("should cost every gas limit (paymaster gas included) at maxFeePerGas, and require them all to sign", () => {
    const parsed = parseUserOperation(base);
    if (!parsed.ok) throw new Error("parse failed");
    const signable = signableUserOperation(parsed.userOp);
    if (signable === null) throw new Error("not signable");
    expect(maxUserOperationCost(signable)).toBe((0x10n + 0x20n + 0x30n + 0x40n) * 2n);
    const { maxPriorityFeePerGas: _omitted, ...withoutPriorityFee } = base;
    const partial = parseUserOperation(withoutPriorityFee);
    if (!partial.ok) throw new Error("parse failed");
    expect(signableUserOperation(partial.userOp)).toBeNull();
  });
});

describe("verifyExecutedUserOperation (independent bundle check)", () => {
  const planned = terms().calls;
  const [firstCall] = planned;
  if (firstCall === undefined) throw new Error("no planned call");
  const initCode = concat([ACCOUNT_FACTORY, controlledAccountFactoryData(OWNER)]);
  const bundle = handleOpsTransaction({ sender: ACCOUNT, nonce: 7n, callData: executeBatch(planned), initCode });
  const expectation: ExecutionExpectation = {
    chainId: CHAIN_ID,
    entryPoint: ENTRY_POINT_V07,
    sender: ACCOUNT,
    nonce: 7n,
    userOpHash: bundle.userOpHash,
    controller: OWNER,
    factory: ACCOUNT_FACTORY,
    paymaster: PAYMASTER,
    calls: planned,
  };

  it("should accept the plan's operation paid by our paymaster inside a handleOps bundle", () => {
    expect(verifyExecutedUserOperation(bundle.tx, expectation)).toEqual({ ok: true });
  });

  it("should find the plan's operation among other operations of the bundle", () => {
    const other = handleOpsTransaction({ sender: OTHER, nonce: 7n, callData: "0x" }).op;
    const mixed = handleOpsTransaction({ sender: ACCOUNT, nonce: 7n, callData: executeBatch(planned), initCode, others: [other] });
    expect(verifyExecutedUserOperation(mixed.tx, expectation)).toEqual({ ok: true });
  });

  // The chain emits the hash of what actually executed, so each tampered bundle carries its own userOpHash.
  it.each<[string, () => ReturnType<typeof handleOpsTransaction>, Partial<ExecutionExpectation>, RegExp]>([
    ["another paymaster", () => handleOpsTransaction({ sender: ACCOUNT, nonce: 7n, callData: executeBatch(planned), initCode, paymaster: OTHER }), {}, /paid by/],
    ["extra calls", () => handleOpsTransaction({ sender: ACCOUNT, nonce: 7n, callData: executeBatch([...planned, firstCall]), initCode }), {}, /differ/],
    ["another initCode", () => handleOpsTransaction({ sender: ACCOUNT, nonce: 7n, callData: executeBatch(planned), initCode: concat([OTHER, "0x00"]) }), {}, /initCode/],
    ["a transaction to another contract", () => ({ ...bundle, tx: { ...bundle.tx, to: OTHER } }), {}, /EntryPoint directly/],
    ["a userOpHash the bundle does not hash to", () => bundle, { userOpHash: `0x${"00".repeat(32)}` }, /hash/],
    ["no operation for the nonce", () => bundle, { nonce: 8n }, /0 operations/],
  ])("should refuse %s", (_label, build, overrides, message) => {
    const executed = build();
    const result = verifyExecutedUserOperation(executed.tx, { ...expectation, userOpHash: executed.userOpHash, ...overrides });
    expect("mismatch" in result && result.mismatch).toMatch(message);
  });
});
