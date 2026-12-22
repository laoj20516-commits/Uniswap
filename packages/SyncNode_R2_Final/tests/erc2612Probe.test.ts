import {
  HttpRequestError,
  RpcRequestError,
  createPublicClient,
  custom,
  decodeFunctionData,
  domainSeparator,
  encodeFunctionResult,
  getAddress,
  isHex,
  pad,
  recoverTypedDataAddress,
  serializeSignature,
  toHex,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { sepolia } from "viem/chains";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { delegationDesignator } from "../src/gas/eip7702.js";
import { ERC2612_PERMIT_TYPEHASH, ERC2612_PERMIT_TYPES, erc2612Abi } from "../src/onboarding/erc2612.js";
import {
  createErc2612ProbeCache,
  probeErc2612Permit,
  readTokenFingerprint,
  type Erc2612ProbeResult,
} from "../src/onboarding/erc2612Probe.js";
import { createPermitPlanChain } from "../src/onboarding/permitPlanChain.js";
import { fakeUsdcChain, SEPOLIA_USDC } from "./erc2612Chain.js";
import { OWNER } from "./fixtures.js";

const SPENDER = getAddress("0xC6Dcb35A2C97d5c9c8eCbB97eA9Fed5f6bD639D3");
const PERMIT2 = getAddress("0x000000000022D473030F116dDEE9F6B43aC78BA3");
const TOKEN = getAddress(SEPOLIA_USDC);
const DOMAIN = { name: "USDC", version: "2", chainId: sepolia.id, verifyingContract: TOKEN } as const;
const BLOCK_TIME = 1_800_000_000n;
/** Every address starts at this nonce, so a probe that assumed 0 would sign an invalid permit. */
const STARTING_NONCE = 7n;
const ZOS_IMPLEMENTATION_SLOT = "0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3";

type PermitBehaviour = "honest" | "rejectAll" | "acceptAll" | "rpcDown" | "rejectValidRpcDownForged";

const ethCallParams = z.tuple([z.object({ data: z.string() })]).rest(z.unknown());
const storageParams = z.tuple([z.string(), z.string()]).rest(z.unknown());
const addressParams = z.tuple([z.string()]).rest(z.unknown());

function revert(): RpcRequestError {
  return new RpcRequestError({
    body: {},
    url: "fake://token",
    error: { code: 3, message: "execution reverted", data: "0x" },
  });
}

/** An EIP-2612 token behind a real viem client: `permit` checks signer, nonce and deadline like USDC. */
function fakeToken(behaviour: PermitBehaviour) {
  const permits: { owner: Address; value: bigint; signer: Address }[] = [];
  let implementation: Hex = pad("0x01", { size: 32 });
  const separator = domainSeparator({ domain: DOMAIN });

  async function answerCall(data: Hex): Promise<Hex> {
    const call = decodeFunctionData({ abi: erc2612Abi, data });
    switch (call.functionName) {
      case "DOMAIN_SEPARATOR":
        return encodeFunctionResult({ abi: erc2612Abi, functionName: call.functionName, result: separator });
      case "nonces":
        return encodeFunctionResult({ abi: erc2612Abi, functionName: call.functionName, result: STARTING_NONCE });
      case "PERMIT_TYPEHASH":
        return encodeFunctionResult({ abi: erc2612Abi, functionName: call.functionName, result: ERC2612_PERMIT_TYPEHASH });
      case "name":
        return encodeFunctionResult({ abi: erc2612Abi, functionName: call.functionName, result: DOMAIN.name });
      case "version":
        return encodeFunctionResult({ abi: erc2612Abi, functionName: call.functionName, result: DOMAIN.version });
      case "permit": {
        const [owner, spender, value, deadline, v, r, s] = call.args;
        if (behaviour === "rpcDown") throw new HttpRequestError({ url: "fake://token", details: "connection refused" });
        const signer = await recoverTypedDataAddress({
          domain: DOMAIN,
          types: ERC2612_PERMIT_TYPES,
          primaryType: "Permit",
          message: { owner, spender, value, nonce: STARTING_NONCE, deadline },
          signature: serializeSignature({ r, s, v: BigInt(v) }),
        });
        permits.push({ owner, value, signer });
        if (behaviour === "rejectValidRpcDownForged") {
          if (signer === owner) throw revert();
          throw new HttpRequestError({ url: "fake://token", details: "connection refused" });
        }
        if (behaviour === "acceptAll") return "0x";
        if (behaviour === "rejectAll" || signer !== owner || deadline < BLOCK_TIME) throw revert();
        return "0x";
      }
      default:
        throw revert();
    }
  }

  const client: PublicClient = createPublicClient({
    chain: sepolia,
    transport: custom(
      {
        async request({ method, params }: { method: string; params?: unknown }) {
          switch (method) {
            case "eth_chainId":
              return toHex(sepolia.id);
            case "eth_getBlockByNumber":
              return { number: "0x10", hash: pad("0x10", { size: 32 }), timestamp: toHex(BLOCK_TIME), transactions: [] };
            case "eth_getCode": {
              const [address] = addressParams.parse(params);
              return getAddress(address) === TOKEN ? "0x6080" : "0x";
            }
            case "eth_getStorageAt": {
              const [, slot] = storageParams.parse(params);
              return slot === ZOS_IMPLEMENTATION_SLOT ? implementation : pad("0x00", { size: 32 });
            }
            case "eth_call": {
              const [{ data }] = ethCallParams.parse(params);
              if (!isHex(data)) throw new Error("eth_call data must be hex");
              return answerCall(data);
            }
            default:
              throw new Error(`unexpected RPC ${method}`);
          }
        },
      },
      { retryCount: 0 },
    ),
  });

  return {
    client,
    permits,
    upgrade(next: Hex) {
      implementation = next;
    },
  };
}

describe("probeErc2612Permit", () => {
  const probe = (behaviour: PermitBehaviour) => {
    const token = fakeToken(behaviour);
    return { token, result: probeErc2612Permit({ client: token.client, token: TOKEN, spender: SPENDER, value: 1n }) };
  };

  it("should report COMPATIBLE when the token accepts the throwaway permit at its real nonce and refuses a stranger's", async () => {
    const { token, result } = probe("honest");

    expect(await result).toEqual({ kind: "COMPATIBLE", domain: DOMAIN });
    expect(token.permits).toHaveLength(2);
    const [valid, forged] = token.permits;
    expect(valid?.value).toBe(1n);
    expect(valid?.signer).toBe(valid?.owner);
    expect(forged?.owner).toBe(valid?.owner);
    expect(forged?.signer).not.toBe(forged?.owner);
  });

  it("should report INCOMPATIBLE when the token reverts a valid permit", async () => {
    expect((await probe("rejectAll").result).kind).toBe("INCOMPATIBLE");
  });

  it("should report INCOMPATIBLE when the token accepts a stranger's signature", async () => {
    expect(await probe("acceptAll").result).toEqual({
      kind: "INCOMPATIBLE",
      reason: "the token accepted a stranger's signature",
    });
  });

  it("should report INCOMPATIBLE when the valid permit reverts even if the stranger's simulation fails", async () => {
    expect(await probe("rejectValidRpcDownForged").result).toEqual({
      kind: "INCOMPATIBLE",
      reason: "the token reverted a valid permit",
    });
  });

  it("should report UNAVAILABLE, not INCOMPATIBLE, when the RPC fails instead of reverting", async () => {
    expect((await probe("rpcDown").result).kind).toBe("UNAVAILABLE");
  });

  it("should report UNAVAILABLE for a token without an EIP-2612 surface", async () => {
    const client = createPublicClient({
      chain: sepolia,
      transport: custom({
        async request({ method }: { method: string }) {
          if (method === "eth_chainId") return toHex(sepolia.id);
          if (method === "eth_getBlockByNumber") return { number: "0x1", timestamp: toHex(BLOCK_TIME), transactions: [] };
          if (method === "eth_getCode") return "0x";
          throw revert();
        },
      }),
    });
    expect((await probeErc2612Permit({ client, token: TOKEN, spender: SPENDER, value: 1n })).kind).toBe("UNAVAILABLE");
  });

  it("should refuse a non-positive probe value", async () => {
    const { client } = fakeToken("honest");
    await expect(probeErc2612Permit({ client, token: TOKEN, spender: SPENDER, value: 0n })).rejects.toThrow(RangeError);
  });
});

describe("readTokenFingerprint", () => {
  it("should change when the proxy implementation slot changes", async () => {
    const token = fakeToken("honest");
    const before = await readTokenFingerprint(token.client, TOKEN);
    expect(await readTokenFingerprint(token.client, TOKEN)).toBe(before);

    token.upgrade(pad("0x02", { size: 32 }));

    expect(await readTokenFingerprint(token.client, TOKEN)).not.toBe(before);
  });
});

describe("createErc2612ProbeCache", () => {
  const compatible: Erc2612ProbeResult = { kind: "COMPATIBLE", domain: DOMAIN };
  const OTHER_TOKEN = getAddress("0x08210F9170F89Ab7658F0B5E3fF39b0E03C594D4");

  function setup(results: Erc2612ProbeResult[] = [compatible]) {
    let now = 0;
    let fingerprint: Hex = "0xaa";
    const probe = vi.fn(async (_token: Address) => results.shift() ?? compatible);
    const fingerprintRead = vi.fn(async (_token: Address) => fingerprint);
    const cache = createErc2612ProbeCache({
      chainId: sepolia.id,
      ttlMs: 1_000,
      nowMs: () => now,
      fingerprint: fingerprintRead,
      probe,
    });
    return {
      cache,
      probe,
      fingerprintRead,
      advance: (ms: number) => (now += ms),
      setFingerprint: (next: Hex) => (fingerprint = next),
    };
  }

  it("should probe once per token, whatever the address casing", async () => {
    const { cache, probe } = setup();

    expect(await cache.check(TOKEN)).toEqual(compatible);
    expect(await cache.check(getAddress(TOKEN.toLowerCase()))).toEqual(compatible);
    await cache.check(OTHER_TOKEN);

    expect(probe.mock.calls.map(([token]) => token)).toEqual([TOKEN, OTHER_TOKEN]);
  });

  it("should cache an INCOMPATIBLE verdict too", async () => {
    const { cache, probe } = setup([{ kind: "INCOMPATIBLE", reason: "x" }]);

    await cache.check(TOKEN);
    expect((await cache.check(TOKEN)).kind).toBe("INCOMPATIBLE");
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it("should probe again after a proxy upgrade changes the fingerprint", async () => {
    const { cache, probe, setFingerprint } = setup();

    await cache.check(TOKEN);
    setFingerprint("0xbb");
    await cache.check(TOKEN);

    expect(probe).toHaveBeenCalledTimes(2);
  });

  it("should probe again once the TTL lapses", async () => {
    const { cache, probe, advance } = setup();

    await cache.check(TOKEN);
    advance(999);
    await cache.check(TOKEN);
    expect(probe).toHaveBeenCalledTimes(1);
    advance(1);
    await cache.check(TOKEN);
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it("should never cache UNAVAILABLE", async () => {
    const { cache, probe } = setup([{ kind: "UNAVAILABLE", reason: "rpc" }, compatible]);

    expect((await cache.check(TOKEN)).kind).toBe("UNAVAILABLE");
    expect(await cache.check(TOKEN)).toEqual(compatible);
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it("should answer UNAVAILABLE without probing when the fingerprint cannot be read", async () => {
    const { cache, probe, fingerprintRead } = setup();
    fingerprintRead.mockRejectedValueOnce(new Error("rpc down"));

    expect(await cache.check(TOKEN)).toEqual({ kind: "UNAVAILABLE", reason: "rpc down" });
    expect(probe).not.toHaveBeenCalled();
  });
});

describe("permitPlanChain.erc2612Domain probe gate", () => {
  const chainWith = (
    result: Erc2612ProbeResult,
    owner: { code?: Hex; erc2612Delegates?: readonly Address[] } = {},
  ) =>
    createPermitPlanChain({
      client: fakeUsdcChain(owner.code).client,
      chainId: sepolia.id,
      permit2: PERMIT2,
      spender: SPENDER,
      erc2612Delegates: owner.erc2612Delegates ?? [],
      erc2612Probe: { check: async () => result },
    });

  it("should offer ERC2612 to an EIP-7702 owner only when its delegate is in ERC2612_7702_DELEGATES", async () => {
    const delegate = "0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B" as const;
    const code = delegationDesignator(delegate);
    const compatible: Erc2612ProbeResult = { kind: "COMPATIBLE", domain: DOMAIN };
    expect(await chainWith(compatible, { code, erc2612Delegates: [delegate] }).erc2612Domain(OWNER, TOKEN)).toEqual({
      name: "USDC",
      version: "2",
    });
    expect(await chainWith(compatible, { code }).erc2612Domain(OWNER, TOKEN)).toBeNull();
  });

  it("should offer ERC2612 only when the probe passed with the same domain", async () => {
    expect(await chainWith({ kind: "COMPATIBLE", domain: DOMAIN }).erc2612Domain(OWNER, TOKEN)).toEqual({
      name: "USDC",
      version: "2",
    });
  });

  it.each<[string, Erc2612ProbeResult]>([
    ["incompatible", { kind: "INCOMPATIBLE", reason: "x" }],
    ["unavailable", { kind: "UNAVAILABLE", reason: "x" }],
    ["another domain version", { kind: "COMPATIBLE", domain: { ...DOMAIN, version: "1" } }],
  ])("should fall back to Permit2 when the probe is %s", async (_label, result) => {
    expect(await chainWith(result).erc2612Domain(OWNER, TOKEN)).toBeNull();
  });
});
