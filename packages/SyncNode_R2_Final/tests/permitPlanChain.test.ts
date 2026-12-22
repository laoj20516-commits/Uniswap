import {
  createPublicClient,
  custom,
  encodeFunctionResult,
  getAddress,
  type GetCodeParameters,
  type GetCodeReturnType,
  type PublicClient,
} from "viem";
import { sepolia } from "viem/chains";
import { describe, expect, it, vi } from "vitest";
import type { Erc2612ProbeResult } from "../src/onboarding/erc2612Probe.js";
import { createPermitPlanChain } from "../src/onboarding/permitPlanChain.js";
import { boundedSpenderAbi } from "../src/relayer/abi.js";
import { fakeUsdcChain, SEPOLIA_USDC } from "./erc2612Chain.js";
import { OWNER } from "./fixtures.js";

const PERMIT2 = getAddress("0x000000000022D473030F116dDEE9F6B43aC78BA3");
const SPENDER = getAddress("0xC6Dcb35A2C97d5c9c8eCbB97eA9Fed5f6bD639D3");
const TOKEN = getAddress(SEPOLIA_USDC);
const TTL_SECONDS = 30 * 86_400;
const COMPATIBLE: Erc2612ProbeResult = {
  kind: "COMPATIBLE",
  domain: { name: "USDC", version: "2", chainId: sepolia.id, verifyingContract: TOKEN },
};

function planChain(client: PublicClient, check: (token: string) => Promise<Erc2612ProbeResult>) {
  return createPermitPlanChain({
    client,
    chainId: sepolia.id,
    permit2: PERMIT2,
    spender: SPENDER,
    erc2612Delegates: [],
    erc2612Probe: { check },
  });
}

function ttlClient(request: () => Promise<unknown>): PublicClient {
  return createPublicClient({ chain: sepolia, transport: custom({ request }, { retryCount: 0 }) });
}

const ttlReply = () =>
  encodeFunctionResult({ abi: boundedSpenderAbi, functionName: "ERC2612_AUTHORIZATION_TTL", result: TTL_SECONDS });

describe("createPermitPlanChain", () => {
  it("should read the immutable ERC2612 authorization TTL from the chain only once", async () => {
    const request = vi.fn(async () => ttlReply());
    const chain = planChain(ttlClient(request), async () => COMPATIBLE);

    await expect(chain.erc2612AuthorizationTtl()).resolves.toBe(BigInt(TTL_SECONDS));
    await expect(chain.erc2612AuthorizationTtl()).resolves.toBe(BigInt(TTL_SECONDS));

    expect(request).toHaveBeenCalledTimes(1);
  });

  it("should read the ERC2612 authorization TTL again when the previous read failed", async () => {
    const request = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(new Error("rpc down"))
      .mockImplementation(async () => ttlReply());
    const chain = planChain(ttlClient(request), async () => COMPATIBLE);

    await expect(chain.erc2612AuthorizationTtl()).rejects.toThrow();
    await expect(chain.erc2612AuthorizationTtl()).resolves.toBe(BigInt(TTL_SECONDS));

    expect(request).toHaveBeenCalledTimes(2);
  });

  it("should check the token probe without waiting for the owner's ERC2612 reads", { timeout: 2_000 }, async () => {
    let markProbeStarted: () => void = () => undefined;
    const probeStarted = new Promise<void>((resolve) => {
      markProbeStarted = resolve;
    });
    const client = fakeUsdcChain().client.extend(() => ({
      async getCode(_args: GetCodeParameters): Promise<GetCodeReturnType> {
        await probeStarted;
        return undefined;
      },
    }));
    const check = vi.fn(async () => {
      markProbeStarted();
      return COMPATIBLE;
    });

    await expect(planChain(client, check).erc2612Domain(OWNER, TOKEN)).resolves.toEqual({ name: "USDC", version: "2" });
    expect(check).toHaveBeenCalledWith(TOKEN);
  });
});
