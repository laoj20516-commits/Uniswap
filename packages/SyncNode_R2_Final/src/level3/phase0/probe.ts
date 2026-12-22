/**
 * Read-only Phase 0 wallet / delegation probe.
 * Does not send transactions, does not mutate formal allowlist.
 */
import { getAddress, keccak256, type Address, type Hex, type PublicClient } from "viem";
import { delegateFromCode } from "../../gas/eip7702.js";
import { LEVEL3_ENTRY_POINT_V07 } from "../accountAdapter.js";
import {
  appendPhase0Evidence,
  type Phase0EvidenceRecord,
  type Phase0ProbeStatus,
  type Phase0WalletFingerprint,
} from "./verificationRegistry.js";

const ownerAbi = [
  {
    type: "function",
    name: "owner",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
] as const;

export interface Phase0ProbeInput {
  client: PublicClient;
  chainId: number;
  owner: Address;
  wallet?: Partial<Phase0WalletFingerprint>;
  /** Expected paymaster to record compatibility intent (not called on-chain here). */
  expectedPaymaster?: Address;
  /**
   * Optional wallet capability report from the browser (eip-5792 / vendor).
   * Unsupported methods must be listed as failures — do not substitute another signing path.
   */
  walletCapabilityReport?: {
    atomicBatch?: "supported" | "ready" | "unsupported" | "unknown";
    paymasterService?: boolean;
    unsupportedMethods?: string[];
    signatureFormats?: string[];
    batchEncodingHint?: string | null;
  };
}

async function probeUpgradeAuthority(
  client: PublicClient,
  implementation: Address | null,
): Promise<{ status: Phase0ProbeStatus; detail: string; adminOrOwner: Address | null }> {
  if (implementation === null) {
    return {
      status: "unsupported_method",
      detail: "No delegation target to probe for upgrade authority",
      adminOrOwner: null,
    };
  }
  try {
    const owner = await client.readContract({
      address: implementation,
      abi: ownerAbi,
      functionName: "owner",
    });
    return {
      status: "needs_manual_review",
      detail: `Implementation exposes owner()=${owner}; confirm whether this grants upgrade rights`,
      adminOrOwner: getAddress(owner),
    };
  } catch {
    return {
      status: "needs_manual_review",
      detail:
        "No owner() on implementation (or call reverted). Record UUPS/proxy admin manually; do not assume non-upgradeable",
      adminOrOwner: null,
    };
  }
}

/**
 * Collects a Phase 0 evidence row from chain reads + optional wallet capability report.
 * Read-only: no broadcast, no formal allowlist mutation.
 */
export async function runPhase0ReadOnlyProbe(input: Phase0ProbeInput): Promise<Phase0EvidenceRecord> {
  const owner = getAddress(input.owner);
  const code = (await input.client.getCode({ address: owner })) ?? null;
  const delegationTarget = code ? delegateFromCode(code) : null;
  let implementationCodehash: Hex | null = null;
  if (delegationTarget !== null) {
    const implCode = await input.client.getCode({ address: delegationTarget });
    implementationCodehash = implCode && implCode !== "0x" ? keccak256(implCode) : null;
  }

  const upgradeAuthority = await probeUpgradeAuthority(input.client, delegationTarget);

  const report = input.walletCapabilityReport;
  const unsupportedMethods = report?.unsupportedMethods ?? [];
  const notes: string[] = [];
  if (unsupportedMethods.length > 0) {
    notes.push(`Wallet reported unsupported methods (recorded as failure, not substituted): ${unsupportedMethods.join(", ")}`);
  }

  let interfaceStatus: Phase0ProbeStatus = "recorded";
  if (!report) {
    interfaceStatus = "needs_manual_review";
    notes.push("No walletCapabilityReport supplied; call interfaces must be filled from a real MetaMask session");
  } else if (report.atomicBatch === "unsupported" || unsupportedMethods.length > 0) {
    interfaceStatus = "failed";
  }

  const record: Phase0EvidenceRecord = {
    at: new Date().toISOString(),
    wallet: {
      walletName: input.wallet?.walletName ?? null,
      walletVersion: input.wallet?.walletVersion ?? null,
      accountType: input.wallet?.accountType ?? "eoa",
    },
    delegation: {
      chainId: input.chainId,
      owner,
      code,
      delegationTarget,
      implementationCodehash,
      upgradeAuthority,
    },
    interfaces: {
      status: interfaceStatus,
      callInterfaces: report?.signatureFormats ? ["from_wallet_report"] : [],
      batchEncoding: report?.batchEncodingHint ?? null,
      signatureFormat: report?.signatureFormats?.[0] ?? null,
      notes,
    },
    sponsorship: {
      entryPoint: LEVEL3_ENTRY_POINT_V07,
      paymaster: input.expectedPaymaster ? getAddress(input.expectedPaymaster) : null,
      status: "needs_manual_review",
      detail:
        "Read-only probe records intended EntryPoint/Paymaster only; end-to-end sponsorship requires separate broadcast authorization",
    },
    formalAllowlistUntouched: true,
  };

  appendPhase0Evidence(record);
  return record;
}
