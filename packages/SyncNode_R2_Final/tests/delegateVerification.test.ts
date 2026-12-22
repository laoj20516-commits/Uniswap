import { readFileSync } from "node:fs";
import { getAddress, type Address } from "viem";
import { describe, expect, it, vi } from "vitest";
import type { DelegatePolicy } from "../src/onboarding/delegate7702.js";
import {
  DelegateVerificationLoop,
  delegateConstructorArguments,
  loadVerificationArtifact,
  verifyDelegateDeployment,
  type DelegateDeployment,
  type DelegateVerificationResult,
  type VerificationControl,
} from "../src/verification/delegateVerification.js";
import type { EtherscanVerifier, StatusOutcome, SubmitOutcome, VerificationState } from "../src/verification/etherscan.js";

/** The Sepolia delegate Etherscan verified with these constructor arguments. */
const SEPOLIA_POLICY: DelegatePolicy = {
  permit2: "0x000000000022D473030F116dDEE9F6B43aC78BA3",
  spender: "0xC6Dcb35A2C97d5c9c8eCbB97eA9Fed5f6bD639D3",
  token: "0x4FeDF126D6fED24fd21D705592216334711a679B",
  relayer: "0x979e3c91D6e9B03BDD8bD269C5FD5af4E3535af6",
  amount: 2_000_000n,
  permit2Ttl: 2_592_000,
  bootstrapDeadline: 1_791_936_000,
};
const SEPOLIA_CONSTRUCTOR_ARGS =
  "0x000000000000000000000000000000000022d473030f116ddee9f6b43ac78ba3000000000000000000000000c6dcb35a2c97d5c9c8ecbb97ea9fed5f6bd639d30000000000000000000000004fedf126d6fed24fd21d705592216334711a679b000000000000000000000000979e3c91d6e9b03bdd8bd269c5fd5af4e3535af600000000000000000000000000000000000000000000000000000000001e84800000000000000000000000000000000000000000000000000000000000278d00000000000000000000000000000000000000000000000000000000006acec600";

const deployment = (n: number, blockNumber = 100n): DelegateDeployment => ({
  delegate: getAddress(`0x${n.toString(16).padStart(40, "0")}`),
  policy: { ...SEPOLIA_POLICY, amount: BigInt(n) * 1_000_000n },
  blockNumber,
});
const artifact = { contractName: "contracts/Bounded7702Delegate.sol:Bounded7702Delegate", compilerVersion: "v0.8.26+commit.8a97fa7a", standardJsonInput: "{}" };
const instant: VerificationControl = { sleep: async () => undefined, stopping: () => false };

function fakeEtherscan(script: { state?: VerificationState; submit?: SubmitOutcome; statuses?: StatusOutcome[] }) {
  const statuses = [...(script.statuses ?? [])];
  const etherscan = {
    verificationState: vi.fn<EtherscanVerifier["verificationState"]>(async () => script.state ?? { kind: "unverified" }),
    submit: vi.fn<EtherscanVerifier["submit"]>(async () => script.submit ?? { kind: "submitted", guid: "g" }),
    status: vi.fn<EtherscanVerifier["status"]>(async () => statuses.shift() ?? { kind: "pending" }),
  };
  return etherscan;
}
const deps = (etherscan: EtherscanVerifier) => ({ etherscan, artifact, pollAttempts: 3, pollDelayMs: 1 });

describe("delegateConstructorArguments", () => {
  it("should encode the policy exactly as the delegate Etherscan verified on Sepolia", () => {
    expect(delegateConstructorArguments(SEPOLIA_POLICY)).toBe(SEPOLIA_CONSTRUCTOR_ARGS);
  });
});

describe("verifyDelegateDeployment", () => {
  it("should submit the artifact with the delegate's constructor arguments and poll until verified", async () => {
    const etherscan = fakeEtherscan({ statuses: [{ kind: "pending" }, { kind: "verified" }] });
    const d = { delegate: getAddress("0x39d88016A84dfa0CfFC5dDF3014140485FAFACc4"), policy: SEPOLIA_POLICY, blockNumber: 1n };

    await expect(verifyDelegateDeployment(d, deps(etherscan), instant)).resolves.toEqual({ delegate: d.delegate, status: "VERIFIED" });

    expect(etherscan.submit).toHaveBeenCalledWith({ address: d.delegate, ...artifact, constructorArguments: SEPOLIA_CONSTRUCTOR_ARGS });
    expect(etherscan.status).toHaveBeenCalledTimes(2);
  });

  it("should not resubmit a delegate Etherscan already verified", async () => {
    const etherscan = fakeEtherscan({ state: { kind: "verified" } });
    await expect(verifyDelegateDeployment(deployment(1), deps(etherscan), instant)).resolves.toMatchObject({ status: "ALREADY_VERIFIED" });
    expect(etherscan.submit).not.toHaveBeenCalled();
  });

  it("should try an own verification for a similar match and report the match when Etherscan refuses", async () => {
    const of = getAddress("0x39d88016A84dfa0CfFC5dDF3014140485FAFACc4");
    const refused = fakeEtherscan({ state: { kind: "similarMatch", of }, submit: { kind: "alreadyVerified" } });
    await expect(verifyDelegateDeployment(deployment(1), deps(refused), instant)).resolves.toEqual({
      delegate: deployment(1).delegate,
      status: "SIMILAR_MATCH",
      of,
    });
    expect(refused.submit).toHaveBeenCalledTimes(1);

    const accepted = fakeEtherscan({ state: { kind: "similarMatch", of }, statuses: [{ kind: "verified" }] });
    await expect(verifyDelegateDeployment(deployment(1), deps(accepted), instant)).resolves.toMatchObject({ status: "VERIFIED" });
  });

  it("should retry later on transient refusals, pending queues and network errors, and fail on rejections", async () => {
    const notIndexed = fakeEtherscan({ submit: { kind: "retryLater", reason: "Unable to locate ContractCode" } });
    await expect(verifyDelegateDeployment(deployment(1), deps(notIndexed), instant)).resolves.toMatchObject({ status: "RETRY_LATER" });

    const stuck = fakeEtherscan({ statuses: [] });
    await expect(verifyDelegateDeployment(deployment(1), deps(stuck), instant)).resolves.toMatchObject({
      status: "RETRY_LATER",
      reason: "still pending after 3 checks (guid g)",
    });

    const offline = fakeEtherscan({});
    offline.verificationState.mockRejectedValueOnce(new Error("fetch failed"));
    await expect(verifyDelegateDeployment(deployment(1), deps(offline), instant)).resolves.toEqual({
      delegate: deployment(1).delegate,
      status: "RETRY_LATER",
      reason: "fetch failed",
    });

    const mismatch = fakeEtherscan({ statuses: [{ kind: "failed", reason: "bytecode does NOT match" }] });
    await expect(verifyDelegateDeployment(deployment(1), deps(mismatch), instant)).resolves.toMatchObject({
      status: "FAILED",
      reason: "bytecode does NOT match",
    });
  });

  it("should stop polling once stopping, without another status request", async () => {
    const etherscan = fakeEtherscan({});
    const stopped: VerificationControl = { sleep: async () => undefined, stopping: () => true };
    await expect(verifyDelegateDeployment(deployment(1), deps(etherscan), stopped)).resolves.toMatchObject({ status: "RETRY_LATER" });
    expect(etherscan.status).not.toHaveBeenCalled();
  });
});

type Outcome = "VERIFIED" | "ALREADY_VERIFIED" | "RETRY_LATER" | "FAILED";

describe("DelegateVerificationLoop", () => {
  function loopWith(chain: { head: bigint; deployments: DelegateDeployment[] }, outcomes: Map<Address, Outcome>) {
    const findDeployments = vi.fn(async (from: bigint, to: bigint) =>
      chain.deployments.filter((d) => d.blockNumber >= from && d.blockNumber <= to),
    );
    const verify = vi.fn(async (d: DelegateDeployment): Promise<DelegateVerificationResult> => {
      const status = outcomes.get(d.delegate) ?? "VERIFIED";
      return status === "RETRY_LATER" || status === "FAILED" ? { delegate: d.delegate, status, reason: "x" } : { delegate: d.delegate, status };
    });
    const loop = new DelegateVerificationLoop({ fromBlock: 50n, intervalMs: 60_000, latestBlock: async () => chain.head, findDeployments, verify });
    return { loop, findDeployments, verify };
  }

  it("should scan only new blocks each sweep and retry only transient outcomes", async () => {
    const a = deployment(1, 60n);
    const b = deployment(2, 70n);
    const c = deployment(3, 80n);
    const chain = { head: 75n, deployments: [a, b] };
    const outcomes = new Map<Address, Outcome>([
      [a.delegate, "RETRY_LATER"],
      [b.delegate, "FAILED"],
    ]);
    const { loop, findDeployments, verify } = loopWith(chain, outcomes);

    await loop.sweepOnce();
    expect(findDeployments).toHaveBeenLastCalledWith(50n, 75n);
    expect(verify.mock.calls.map(([d]) => d.delegate)).toEqual([a.delegate, b.delegate]);

    chain.head = 90n;
    chain.deployments.push(c);
    outcomes.set(a.delegate, "VERIFIED");
    verify.mockClear();
    await loop.sweepOnce();
    expect(findDeployments).toHaveBeenLastCalledWith(76n, 90n);
    expect(verify.mock.calls.map(([d]) => d.delegate)).toEqual([a.delegate, c.delegate]);

    verify.mockClear();
    await loop.sweepOnce();
    expect(verify).not.toHaveBeenCalled();
  });

  it("should not rescan when no block was produced", async () => {
    const { loop, findDeployments } = loopWith({ head: 49n, deployments: [] }, new Map());
    await loop.sweepOnce();
    expect(findDeployments).not.toHaveBeenCalled();
  });

  it("should wake a sleeping status poll on stop and schedule no further sweeps", async () => {
    let sweeps = 0;
    let polling: () => void = () => undefined;
    const polled = new Promise<void>((resolve) => (polling = resolve));
    const loop = new DelegateVerificationLoop({
      fromBlock: 1n,
      intervalMs: 1,
      latestBlock: async () => {
        sweeps += 1;
        return 10n;
      },
      findDeployments: async () => [deployment(1, 5n)],
      verify: async (d, control) => {
        polling();
        await control.sleep(3_600_000);
        return { delegate: d.delegate, status: "RETRY_LATER", reason: control.stopping() ? "stopped" : "slept" };
      },
    });

    loop.start();
    await polled;
    await loop.stop();
    const sweepsAtStop = sweeps;
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(sweepsAtStop).toBe(1);
    expect(sweeps).toBe(1);
  });
});

describe("verification artifact", () => {
  it("should match the contract sources on disk, so a source change forces regeneration", () => {
    const parsed: unknown = JSON.parse(readFileSync(new URL("../verification/Bounded7702Delegate.json", import.meta.url), "utf8"));
    const loaded = loadVerificationArtifact();
    expect(loaded.contractName).toBe("contracts/Bounded7702Delegate.sol:Bounded7702Delegate");
    const input: unknown = JSON.parse(loaded.standardJsonInput);
    expect(parsed).toMatchObject({ standardJsonInput: input });
    if (typeof input !== "object" || input === null || !("sources" in input) || typeof input.sources !== "object" || input.sources === null) {
      throw new Error("artifact has no sources");
    }
    const sources = Object.entries(input.sources);
    expect(sources.map(([path]) => path)).toContain("contracts/Bounded7702Delegate.sol");
    for (const [path, source] of sources) {
      const content = typeof source === "object" && source !== null && "content" in source ? source.content : undefined;
      expect(content, `${path} changed: run npm run build:delegate-verification`).toBe(
        readFileSync(new URL(`../${path}`, import.meta.url), "utf8"),
      );
    }
  });

  it("should carry the compiler settings of foundry.toml", () => {
    const foundry = readFileSync(new URL("../foundry.toml", import.meta.url), "utf8");
    const solc = /solc_version = "([\d.]+)"/.exec(foundry)?.[1];
    const runs = Number(/optimizer_runs = (\d+)/.exec(foundry)?.[1]);
    const evm = /evm_version = "(\w+)"/.exec(foundry)?.[1];
    const loaded = loadVerificationArtifact();
    expect(loaded.compilerVersion.startsWith(`v${solc}+commit.`)).toBe(true);
    expect(JSON.parse(loaded.standardJsonInput)).toMatchObject({ settings: { optimizer: { enabled: true, runs }, evmVersion: evm } });
  });
});
