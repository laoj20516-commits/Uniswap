import { readFileSync } from "node:fs";
import { encodeAbiParameters, getAddress, type Address, type Hex, type PublicClient } from "viem";
import { z } from "zod";
import type { DelegatePolicy } from "../onboarding/delegate7702.js";
import { bounded7702DelegateFactoryAbi, delegatePolicyComponents } from "../relayer/abi.js";
import type { EtherscanVerifier } from "./etherscan.js";

/** Compiler input of `Bounded7702Delegate`, written by `npm run build:delegate-verification`. */
export interface VerificationArtifact {
  contractName: string;
  compilerVersion: string;
  standardJsonInput: string;
}

export const DELEGATE_VERIFICATION_ARTIFACT = new URL("../../verification/Bounded7702Delegate.json", import.meta.url);

const artifactFile = z.object({
  contractName: z.string().regex(/^[\w/.-]+\.sol:\w+$/),
  compilerVersion: z.string().regex(/^v\d+\.\d+\.\d+\+commit\.[0-9a-f]{8}$/),
  standardJsonInput: z.object({ language: z.literal("Solidity"), sources: z.record(z.string(), z.object({ content: z.string() })) }).passthrough(),
});

export function loadVerificationArtifact(path: URL = DELEGATE_VERIFICATION_ARTIFACT): VerificationArtifact {
  const parsed = artifactFile.parse(JSON.parse(readFileSync(path, "utf8")));
  return {
    contractName: parsed.contractName,
    compilerVersion: parsed.compilerVersion,
    standardJsonInput: JSON.stringify(parsed.standardJsonInput),
  };
}

export interface DelegateDeployment {
  delegate: Address;
  policy: DelegatePolicy;
  blockNumber: bigint;
}

/** The constructor argument of a policy delegate: `abi.encode(policy)`. */
export function delegateConstructorArguments(policy: DelegatePolicy): Hex {
  return encodeAbiParameters([{ type: "tuple", components: delegatePolicyComponents }], [policy]);
}

const DEPLOYED_EVENT = bounded7702DelegateFactoryAbi[2];

/** `DelegateDeployed` logs of the factory in [fromBlock, toBlock], scanned in bounded ranges. */
export async function findDelegateDeployments(args: {
  client: PublicClient;
  factory: Address;
  fromBlock: bigint;
  toBlock: bigint;
  chunkSize?: bigint;
}): Promise<DelegateDeployment[]> {
  const chunk = args.chunkSize ?? 50_000n;
  const found: DelegateDeployment[] = [];
  for (let start = args.fromBlock; start <= args.toBlock; start += chunk) {
    const end = start + chunk - 1n < args.toBlock ? start + chunk - 1n : args.toBlock;
    const logs = await args.client.getLogs({ address: args.factory, event: DEPLOYED_EVENT, fromBlock: start, toBlock: end, strict: true });
    for (const log of logs) {
      if (log.blockNumber === null) continue;
      found.push({ delegate: getAddress(log.args.delegate), policy: log.args.policy, blockNumber: log.blockNumber });
    }
  }
  return found;
}

export type DelegateVerificationResult =
  | { delegate: Address; status: "VERIFIED" | "ALREADY_VERIFIED" }
  /**
   * Etherscan auto-matched it to an identical delegate (`of`) and refuses an own verification. The
   * source is public; the policy is readable from the delegate's immutables, not its constructor args.
   */
  | { delegate: Address; status: "SIMILAR_MATCH"; of: Address }
  /** Transient (not indexed yet, still in Etherscan's queue, rate limit, network): try again later. */
  | { delegate: Address; status: "RETRY_LATER"; reason: string }
  /** Etherscan rejected the source; retrying the same input cannot succeed. */
  | { delegate: Address; status: "FAILED"; reason: string };

export interface VerificationControl {
  sleep(ms: number): Promise<void>;
  stopping(): boolean;
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function verifyDelegateDeployment(
  deployment: DelegateDeployment,
  deps: { etherscan: EtherscanVerifier; artifact: VerificationArtifact; pollAttempts: number; pollDelayMs: number },
  control: VerificationControl,
): Promise<DelegateVerificationResult> {
  const { delegate } = deployment;
  try {
    const state = await deps.etherscan.verificationState(delegate);
    if (state.kind === "verified") return { delegate, status: "ALREADY_VERIFIED" };
    const submitted = await deps.etherscan.submit({
      address: delegate,
      contractName: deps.artifact.contractName,
      compilerVersion: deps.artifact.compilerVersion,
      standardJsonInput: deps.artifact.standardJsonInput,
      constructorArguments: delegateConstructorArguments(deployment.policy),
    });
    if (submitted.kind === "alreadyVerified") {
      return state.kind === "similarMatch" ? { delegate, status: "SIMILAR_MATCH", of: state.of } : { delegate, status: "ALREADY_VERIFIED" };
    }
    if (submitted.kind === "retryLater") return { delegate, status: "RETRY_LATER", reason: submitted.reason };
    if (submitted.kind === "failed") return { delegate, status: "FAILED", reason: submitted.reason };
    for (let attempt = 0; attempt < deps.pollAttempts; attempt += 1) {
      await control.sleep(deps.pollDelayMs);
      if (control.stopping()) return { delegate, status: "RETRY_LATER", reason: "stopped while Etherscan was verifying" };
      const status = await deps.etherscan.status(submitted.guid);
      if (status.kind === "verified") return { delegate, status: "VERIFIED" };
      if (status.kind === "failed") return { delegate, status: "FAILED", reason: status.reason };
    }
    return { delegate, status: "RETRY_LATER", reason: `still pending after ${deps.pollAttempts} checks (guid ${submitted.guid})` };
  } catch (error) {
    return { delegate, status: "RETRY_LATER", reason: reasonOf(error) };
  }
}

export interface DelegateVerificationLoopDeps {
  latestBlock(): Promise<bigint>;
  findDeployments(fromBlock: bigint, toBlock: bigint): Promise<DelegateDeployment[]>;
  verify(deployment: DelegateDeployment, control: VerificationControl): Promise<DelegateVerificationResult>;
  /** First block to scan: the factory's deployment block. */
  fromBlock: bigint;
  intervalMs: number;
  log?: (message: string) => void;
}

/**
 * Keeps every delegate the factory deploys verified on Etherscan. Each sweep scans only blocks
 * after the previous one, then retries what is still unverified. Sweeps never overlap; `stop()`
 * cancels the next sweep and any status poll in progress and waits for the current sweep.
 */
export class DelegateVerificationLoop {
  private nextBlock: bigint;
  private readonly pending = new Map<Address, DelegateDeployment>();
  private readonly settled = new Set<Address>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private inFlight: Promise<void> | undefined;
  private stopped = false;
  private readonly sleepers = new Set<() => void>();

  constructor(private readonly deps: DelegateVerificationLoopDeps) {
    this.nextBlock = deps.fromBlock;
  }

  private readonly control: VerificationControl = {
    sleep: (ms) =>
      new Promise<void>((resolve) => {
        if (this.stopped) return resolve();
        const wake = () => {
          clearTimeout(handle);
          this.sleepers.delete(wake);
          resolve();
        };
        const handle = setTimeout(wake, ms);
        this.sleepers.add(wake);
      }),
    stopping: () => this.stopped,
  };

  async sweepOnce(): Promise<DelegateVerificationResult[]> {
    const head = await this.deps.latestBlock();
    if (head >= this.nextBlock) {
      for (const deployment of await this.deps.findDeployments(this.nextBlock, head)) {
        if (!this.settled.has(deployment.delegate)) this.pending.set(deployment.delegate, deployment);
      }
      this.nextBlock = head + 1n;
    }
    const results: DelegateVerificationResult[] = [];
    for (const deployment of [...this.pending.values()]) {
      if (this.stopped) break;
      const result = await this.deps.verify(deployment, this.control);
      results.push(result);
      if (result.status !== "RETRY_LATER") {
        this.pending.delete(deployment.delegate);
        this.settled.add(deployment.delegate);
      }
      const detail = "reason" in result ? ` (${result.reason.slice(0, 160)})` : "of" in result ? ` of ${result.of}` : "";
      this.deps.log?.(`delegate ${result.delegate}: ${result.status}${detail}`);
    }
    return results;
  }

  start(): void {
    if (this.stopped || this.timer !== undefined || this.inFlight !== undefined) return;
    this.schedule(0);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    for (const wake of [...this.sleepers]) wake();
    await this.inFlight;
  }

  private schedule(delayMs: number): void {
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.inFlight = this.sweepOnce()
        .then(
          () => undefined,
          (error: unknown) => this.deps.log?.(`delegate verification sweep failed: ${reasonOf(error)}`),
        )
        .finally(() => {
          this.inFlight = undefined;
          if (!this.stopped) this.schedule(this.deps.intervalMs);
        });
    }, delayMs);
  }
}
