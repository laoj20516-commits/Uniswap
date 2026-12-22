import { encodeErrorResult, getAddress, parseAbi, type Hex } from "viem";
import { generatePrivateKey } from "viem/accounts";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { bounded7702DelegateAbi, boundedSpenderActivationErrorsAbi } from "../src/relayer/abi.js";
import { Delegate7702Relayer } from "../src/relayer/delegate7702Relayer.js";
import { singleRpcEndpoint } from "../src/rpc.js";
import { OWNER, SPENDER, TOKEN } from "./fixtures.js";

const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3" as const;
const FACTORY = "0x00000000000000000000000000000000000Fac70" as const;
const RPC_URL = "https://rpc.example/sepolia";

type RpcReply = { result: unknown } | { error: { code: number; message: string; data?: Hex } };
const reverted = (data: Hex): RpcReply => ({ error: { code: 3, message: "execution reverted", data } });

function rpcBody(init: RequestInit | undefined): { id: number; method: string } {
  const parsed: unknown = JSON.parse(String(init?.body));
  if (typeof parsed !== "object" || parsed === null || !("method" in parsed) || !("id" in parsed)) {
    throw new Error("expected a single JSON-RPC request");
  }
  return { id: Number(parsed.id), method: String(parsed.method) };
}

describe("Delegate7702Relayer simulation reverts", () => {
  let fetchSpy: MockInstance<typeof fetch>;
  let methods: string[];
  let callReply: RpcReply;

  const relayer = () =>
    new Delegate7702Relayer({
      rpc: singleRpcEndpoint(RPC_URL),
      privateKey: generatePrivateKey(),
      chainId: 11155111,
      factory: FACTORY,
      permit2: PERMIT2,
      spender: SPENDER,
    });

  beforeEach(() => {
    methods = [];
    callReply = { result: "0x" };
    fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const { id, method } = rpcBody(init);
      methods.push(method);
      const reply: RpcReply =
        method === "eth_getTransactionCount"
          ? { result: "0x7" }
          : method === "eth_chainId"
            ? { result: "0xaa36a7" }
            : method === "eth_call"
              ? callReply
              : { error: { code: -32601, message: `unexpected ${method}` } };
      return new Response(JSON.stringify({ jsonrpc: "2.0", id, ...reply }));
    });
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it("should name AlreadyBootstrapped and broadcast nothing when a bootstrap is replayed", async () => {
    callReply = reverted(encodeErrorResult({ abi: bounded7702DelegateAbi, errorName: "AlreadyBootstrapped" }));

    const outcome = await relayer().bootstrap({ owner: OWNER });

    expect(outcome).toEqual({ kind: "rejected", error: "AlreadyBootstrapped()" });
    expect(methods).not.toContain("eth_sendRawTransaction");
  });

  it("should name delegate errors with their arguments", async () => {
    callReply = reverted(encodeErrorResult({ abi: bounded7702DelegateAbi, errorName: "BootstrapExpired", args: [1_791_936_000] }));

    const outcome = await relayer().bootstrap({ owner: OWNER });

    expect(outcome).toEqual({ kind: "rejected", error: "BootstrapExpired(1791936000)" });
  });

  it("should name spender errors bubbled up through bootstrap", async () => {
    callReply = reverted(
      encodeErrorResult({ abi: boundedSpenderActivationErrorsAbi, errorName: "AuthorizationExpired", args: [OWNER, TOKEN, 5] }),
    );

    const outcome = await relayer().bootstrap({ owner: OWNER });

    expect(outcome).toEqual({ kind: "rejected", error: `AuthorizationExpired(${getAddress(OWNER)}, ${getAddress(TOKEN)}, 5)` });
  });

  it("should name the revert of a simulated owner revocation", async () => {
    callReply = reverted(encodeErrorResult({ abi: bounded7702DelegateAbi, errorName: "InvalidSignature" }));

    const outcome = await relayer().ownerRevoke({ owner: OWNER, deadline: 1_790_000_600n, signature: `0x${"11".repeat(65)}` });

    expect(outcome).toEqual({ kind: "rejected", error: "InvalidSignature()" });
    expect(methods).not.toContain("eth_sendRawTransaction");
  });

  it("should decode Error(string) reasons and report unknown selectors without guessing", async () => {
    callReply = reverted(encodeErrorResult({ abi: parseAbi(["error Error(string)"]), errorName: "Error", args: ["TRANSFER_FROM_FAILED"] }));
    expect(await relayer().bootstrap({ owner: OWNER })).toEqual({ kind: "rejected", error: "Error(TRANSFER_FROM_FAILED)" });

    callReply = reverted("0xdeadbeef");
    expect(await relayer().bootstrap({ owner: OWNER })).toEqual({
      kind: "rejected",
      error: "reverted with unrecognized data 0xdeadbeef",
    });
  });
});
