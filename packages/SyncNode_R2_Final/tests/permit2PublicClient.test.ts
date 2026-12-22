import { encodeAbiParameters, encodeFunctionResult, multicall3Abi } from "viem";
import { sepolia } from "viem/chains";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { createPermit2PublicClient, readSpenderLimits } from "../src/permit2/client.js";
import { singleRpcEndpoint } from "../src/rpc.js";

const RPC_URL = "http://rpc.test";
const SPENDER = "0xC6Dcb35A2C97d5c9c8eCbB97eA9Fed5f6bD639D3" as const;
const MAX_PER_PULL = 100_000_000n;
const MAX_PER_DAY = 500_000_000n;

type JsonRpcRequest = { id: number; method: string; params: Array<{ to?: string }> };

const uint256 = (value: bigint) => encodeAbiParameters([{ type: "uint256" }], [value]);

function multicallReply(request: JsonRpcRequest): Response {
  const result = encodeFunctionResult({
    abi: multicall3Abi,
    functionName: "aggregate3",
    result: [
      { success: true, returnData: uint256(MAX_PER_PULL) },
      { success: true, returnData: uint256(MAX_PER_DAY) },
    ],
  });
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: request.id, result }), {
    headers: { "Content-Type": "application/json" },
  });
}

describe("createPermit2PublicClient", () => {
  let fetchSpy: MockInstance<typeof fetch>;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, "fetch");
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it("should aggregate concurrent Sepolia contract reads into one Multicall3 eth_call", async () => {
    fetchSpy.mockImplementation(async (_url, init) => multicallReply(JSON.parse(String(init?.body)) as JsonRpcRequest));
    const client = createPermit2PublicClient(singleRpcEndpoint(RPC_URL), sepolia.id);

    await expect(readSpenderLimits({ client, spender: SPENDER })).resolves.toEqual([MAX_PER_PULL, MAX_PER_DAY]);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const request = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body)) as JsonRpcRequest;
    expect(request.method).toBe("eth_call");
    expect(request.params[0]?.to?.toLowerCase()).toBe(sepolia.contracts.multicall3.address.toLowerCase());
  });
});
