import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { Hex } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { controlledAccountFactoryData } from "../src/sponsored/accounts.js";
import { createBundlerProxy, type BundlerProxyDeps } from "../src/sponsored/bundlerProxy.js";
import { ENTRY_POINT_V07 } from "../src/sponsored/plan.js";
import {
  STUB_SIGNATURE,
  encodeSponsorPaymasterData,
  parseUserOperation,
  signableUserOperation,
  sponsorPaymasterHash,
} from "../src/sponsored/userOperation.js";
import { CHAIN_ID, OWNER, TREASURY } from "./fixtures.js";
import { ACCOUNT_FACTORY, LEVEL2_BINDING, PAYMASTER, PAYMASTER_SIGNER_KEY, executionAccountOf } from "./permitPlanFakes.js";

const BUNDLER_URL = "https://bundler.example/rpc?apikey=secret-key";
const ACCOUNT = executionAccountOf(OWNER);
const USER_OP_HASH = `0x${"ab".repeat(32)}`;
const NOW_SECONDS = 1_800_000_000;

let deps: BundlerProxyDeps;
let fetchSpy: MockInstance<typeof fetch>;

function userOp(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sender: ACCOUNT,
    nonce: "0x0",
    factory: ACCOUNT_FACTORY,
    factoryData: controlledAccountFactoryData(OWNER),
    callData: "0x34fcd5be",
    callGasLimit: "0x30000",
    verificationGasLimit: "0x20000",
    preVerificationGas: "0x10000",
    maxFeePerGas: "0x3b9aca00",
    maxPriorityFeePerGas: "0x3b9aca00",
    paymaster: PAYMASTER,
    paymasterVerificationGasLimit: "0xea60",
    paymasterPostOpGasLimit: "0x0",
    paymasterData: "0x",
    signature: "0x",
    ...overrides,
  };
}

/** `userOp(overrides)` carrying final paymaster data signed by `key` (the configured signer by default). */
async function signedUserOp(
  overrides: Record<string, unknown> = {},
  { key = PAYMASTER_SIGNER_KEY, validUntil = NOW_SECONDS + 600 }: { key?: Hex; validUntil?: number } = {},
): Promise<Record<string, unknown>> {
  const raw = userOp(overrides);
  const parsed = parseUserOperation(raw);
  const op = parsed.ok ? signableUserOperation(parsed.userOp) : null;
  if (op === null) throw new Error("fixture operation is not signable");
  const hash = sponsorPaymasterHash({ op, chainId: CHAIN_ID, paymaster: PAYMASTER, validUntil, validAfter: 0 });
  const signature = await privateKeyToAccount(key).signMessage({ message: { raw: hash } });
  return { ...raw, paymasterData: encodeSponsorPaymasterData({ validUntil, validAfter: 0, signature }) };
}

function rpc(method: string, params: unknown[] = []) {
  return { jsonrpc: "2.0", id: 9, method, params };
}

function refusal(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null || !("error" in body)) return undefined;
  const error: unknown = body.error;
  if (typeof error !== "object" || error === null || !("data" in error)) return undefined;
  const data: unknown = error.data;
  return typeof data === "object" && data !== null && "reason" in data ? String(data.reason) : undefined;
}

function forwarded(index = 0): { method: string; params: unknown[] } {
  return JSON.parse(String(fetchSpy.mock.calls[index]?.[1]?.body));
}

function upstream(result: unknown): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: 9, result }), { status: 200, headers: { "content-type": "application/json" } });
}

beforeEach(() => {
  deps = {
    chainId: CHAIN_ID,
    bundlerUrl: BUNDLER_URL,
    binding: async () => LEVEL2_BINDING,
    hasSponsorablePlan: async () => true,
    ratePerMinute: 100,
    nowMs: () => NOW_SECONDS * 1000,
    log: vi.fn(),
  };
  fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(upstream(USER_OP_HASH));
});

afterEach(() => {
  fetchSpy.mockRestore();
});

describe("bundler proxy", () => {
  it("should relay a Level 2 operation for EntryPoint v0.7 to the configured bundler, dropping extra params", async () => {
    const op = await signedUserOp();

    const response = await createBundlerProxy(deps)(rpc("eth_sendUserOperation", [op, ENTRY_POINT_V07, { stateOverride: true }]));

    expect(response.body).toEqual({ jsonrpc: "2.0", id: 9, result: USER_OP_HASH });
    expect(fetchSpy.mock.calls[0]?.[0]).toBe(BUNDLER_URL);
    expect(forwarded()).toMatchObject({ method: "eth_sendUserOperation", params: [op, ENTRY_POINT_V07] });
  });

  it("should pass a bundler stake refusal (-32505) through unchanged and log the bundler's minimums", async () => {
    const stakeError = {
      jsonrpc: "2.0",
      id: 9,
      error: {
        code: -32505,
        message: "paymaster stake too low",
        data: { paymaster: LEVEL2_BINDING.paymaster, minimumStake: "0xde0b6b3a7640000", minimumUnstakeDelay: "0x15180" },
      },
    };
    fetchSpy.mockResolvedValue(new Response(JSON.stringify(stakeError), { status: 200 }));

    const response = await createBundlerProxy(deps)(rpc("eth_sendUserOperation", [await signedUserOp(), ENTRY_POINT_V07]));

    expect(response.body).toEqual(stakeError);
    expect(deps.log).toHaveBeenCalledWith({ event: "bundler-paymaster-stake-too-low", method: "eth_sendUserOperation", data: stakeError.error.data });
  });

  it("should not report other bundler errors as a stake refusal", async () => {
    fetchSpy.mockResolvedValue(new Response(JSON.stringify({ jsonrpc: "2.0", id: 9, error: { code: -32500, message: "AA24 signature error" } }), { status: 200 }));

    await createBundlerProxy(deps)(rpc("eth_sendUserOperation", [await signedUserOp(), ENTRY_POINT_V07]));

    expect(deps.log).not.toHaveBeenCalled();
  });

  it.each([
    "maxFeePerGas must be at least 647453137 (current maxFeePerGas: 214396899) - use pimlico_getUserOperationGasPrice to get the current gas price",
    "maxPriorityFeePerGas must be at least 647453137 (current maxPriorityFeePerGas: 214396899) - use pimlico_getUserOperationGasPrice to get the current gas price",
  ])("should tag the bundler's fee refusal as FEE_TOO_LOW, keeping its code and message: %s", async (message) => {
    const feeError = { jsonrpc: "2.0", id: 9, error: { code: -32602, message } };
    fetchSpy.mockResolvedValue(new Response(JSON.stringify(feeError), { status: 200 }));

    const response = await createBundlerProxy(deps)(rpc("eth_sendUserOperation", [await signedUserOp(), ENTRY_POINT_V07]));

    expect(response.body).toEqual({ ...feeError, error: { ...feeError.error, data: { reason: "FEE_TOO_LOW" } } });
    expect(deps.log).toHaveBeenCalledWith({ event: "bundler-fee-too-low", method: "eth_sendUserOperation", reason: feeError });
  });

  it("should not tag a message that only mentions maxFeePerGas", async () => {
    const other = { jsonrpc: "2.0", id: 9, error: { code: -32602, message: "invalid maxFeePerGas: must be at least 1 wei" } };
    fetchSpy.mockResolvedValue(new Response(JSON.stringify(other), { status: 200 }));

    const response = await createBundlerProxy(deps)(rpc("eth_sendUserOperation", [await signedUserOp(), ENTRY_POINT_V07]));

    expect(response.body).toEqual(other);
  });

  it("should relay gas estimation and the operation of a deployed account (no factory)", async () => {
    const op = userOp({ factory: undefined, factoryData: undefined });
    expect(refusal((await createBundlerProxy(deps)(rpc("eth_estimateUserOperationGas", [op, ENTRY_POINT_V07]))).body)).toBeUndefined();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("should answer the supported EntryPoint and chain locally", async () => {
    const proxy = createBundlerProxy(deps);
    expect((await proxy(rpc("eth_supportedEntryPoints"))).body).toMatchObject({ result: [ENTRY_POINT_V07] });
    expect((await proxy(rpc("eth_chainId"))).body).toMatchObject({ result: "0xaa36a7" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("should forward receipt lookups by userOpHash and the gas price without client params", async () => {
    const proxy = createBundlerProxy(deps);
    await proxy(rpc("eth_getUserOperationReceipt", [USER_OP_HASH]));
    await proxy(rpc("pimlico_getUserOperationGasPrice", ["ignored"]));

    expect(forwarded(0)).toMatchObject({ method: "eth_getUserOperationReceipt", params: [USER_OP_HASH] });
    expect(forwarded(1)).toMatchObject({ method: "pimlico_getUserOperationGasPrice", params: [] });
  });

  it.each<[string, ReturnType<typeof rpc>, string]>([
    ["a method outside ERC-4337", rpc("eth_sendRawTransaction", ["0x00"]), "METHOD_NOT_ALLOWED"],
    ["a bundler debug method", rpc("debug_bundler_clearState"), "METHOD_NOT_ALLOWED"],
    ["a lookup without a userOpHash", rpc("eth_getUserOperationReceipt", ["0x1234"]), "INVALID_PARAMS"],
    ["EntryPoint v0.6", rpc("eth_sendUserOperation", [userOp(), "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789"]), "ENTRYPOINT_UNSUPPORTED"],
    ["a v0.6 operation (initCode)", rpc("eth_sendUserOperation", [userOp({ initCode: "0x" }), ENTRY_POINT_V07]), "ENTRYPOINT_FORMAT_UNSUPPORTED"],
    ["an EIP-7702 authorization", rpc("eth_sendUserOperation", [userOp({ eip7702Auth: {} }), ENTRY_POINT_V07]), "ENTRYPOINT_FORMAT_UNSUPPORTED"],
    ["an operation without a paymaster", rpc("eth_sendUserOperation", [userOp({ paymaster: undefined }), ENTRY_POINT_V07]), "PAYMASTER_REQUIRED"],
    ["another paymaster", rpc("eth_estimateUserOperationGas", [userOp({ paymaster: TREASURY }), ENTRY_POINT_V07]), "PAYMASTER_REQUIRED"],
    ["another account factory", rpc("eth_sendUserOperation", [userOp({ factory: TREASURY }), ENTRY_POINT_V07]), "ACCOUNT_FACTORY_NOT_ALLOWED"],
  ])("should refuse %s without reaching the bundler", async (_label, request, reason) => {
    expect(refusal((await createBundlerProxy(deps)(request)).body)).toBe(reason);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("should refuse operations while the account generation cannot be verified on chain", async () => {
    deps.binding = async () => Promise.reject(new Error("rpc down"));
    expect(refusal((await createBundlerProxy(deps)(rpc("eth_sendUserOperation", [userOp(), ENTRY_POINT_V07]))).body)).toBe(
      "SPONSOR_UNAVAILABLE",
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("should rate-limit operations per sender", async () => {
    deps.ratePerMinute = 1;
    const proxy = createBundlerProxy(deps);
    const send = rpc("eth_sendUserOperation", [await signedUserOp(), ENTRY_POINT_V07]);

    expect(refusal((await proxy(send)).body)).toBeUndefined();
    expect(refusal((await proxy(send)).body)).toBe("RATE_LIMITED");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it.each<[string, () => void]>([
    ["unreachable", () => fetchSpy.mockRejectedValue(new TypeError(`fetch failed for ${BUNDLER_URL}`))],
    ["answering without JSON", () => fetchSpy.mockResolvedValue(new Response("bad gateway", { status: 502 }))],
  ])("should report BUNDLER_UNAVAILABLE without its URL when the bundler is %s", async (_label, arrange) => {
    arrange();

    const response = await createBundlerProxy(deps)(rpc("eth_sendUserOperation", [await signedUserOp(), ENTRY_POINT_V07]));

    expect(refusal(response.body)).toBe("BUNDLER_UNAVAILABLE");
    expect(JSON.stringify(response.body)).not.toContain("secret-key");
  });

  it.each<[string, () => Promise<Record<string, unknown>>]>([
    ["stub paymaster data", async () => userOp({ paymasterData: encodeSponsorPaymasterData({ validUntil: NOW_SECONDS + 600, validAfter: 0, signature: STUB_SIGNATURE }) })],
    ["no paymaster data", async () => userOp()],
    ["paymaster data signed by another key", () => signedUserOp({}, { key: generatePrivateKey() })],
    ["paymaster data past its validUntil", () => signedUserOp({}, { validUntil: NOW_SECONDS })],
    [
      "callData changed after the paymaster signed",
      async () => ({ ...(await signedUserOp()), callData: "0x34fcd5bf" }),
    ],
    ["a missing gas field", async () => ({ ...(await signedUserOp()), callGasLimit: undefined })],
  ])("should not send an operation with %s", async (_label, build) => {
    const response = await createBundlerProxy(deps)(rpc("eth_sendUserOperation", [await build(), ENTRY_POINT_V07]));

    expect(refusal(response.body)).toBe("PAYMASTER_SIGNATURE_INVALID");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("should estimate gas only for the execution account of a plan that can still be sponsored", async () => {
    const hasSponsorablePlan = vi.fn(async () => false);
    deps.hasSponsorablePlan = hasSponsorablePlan;

    const response = await createBundlerProxy(deps)(rpc("eth_estimateUserOperationGas", [userOp(), ENTRY_POINT_V07]));

    expect(refusal(response.body)).toBe("NO_SPONSORABLE_PLAN");
    expect(hasSponsorablePlan).toHaveBeenCalledWith(ACCOUNT);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("should reject a body that is not JSON-RPC", async () => {
    expect((await createBundlerProxy(deps)({ method: "eth_sendUserOperation" })).status).toBe(400);
  });
});
