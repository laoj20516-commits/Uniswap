/**
 * Phase 0 **verification** registry — independent from
 * `LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS` (formal allowlist).
 *
 * Entries here mean “recorded during a Phase 0 probe / local harness”, **not**
 * “approved for production Level 3 sponsorship”. Formal entry stays unsupported
 * until the full evidence checklist passes and a separate allowlist edit is approved.
 */
import type { Address, Hex } from "viem";

export type Phase0ProbeStatus = "recorded" | "failed" | "unsupported_method" | "needs_manual_review";

export interface Phase0WalletFingerprint {
  walletName: string | null;
  walletVersion: string | null;
  accountType: "eoa" | "smart" | "unknown";
}

export interface Phase0DelegationRecord {
  chainId: number;
  owner: Address;
  code: Hex | null;
  delegationTarget: Address | null;
  implementationCodehash: Hex | null;
  /** owner() / admin / UUPS probe result; never invents “safe”. */
  upgradeAuthority: {
    status: Phase0ProbeStatus;
    detail: string;
    adminOrOwner: Address | null;
  };
}

export interface Phase0InterfaceRecord {
  status: Phase0ProbeStatus;
  callInterfaces: string[];
  batchEncoding: string | null;
  signatureFormat: string | null;
  notes: string[];
}

export interface Phase0SponsorshipCompat {
  entryPoint: Address | null;
  paymaster: Address | null;
  status: Phase0ProbeStatus;
  detail: string;
}

export interface Phase0EvidenceRecord {
  at: string;
  wallet: Phase0WalletFingerprint;
  delegation: Phase0DelegationRecord;
  interfaces: Phase0InterfaceRecord;
  sponsorship: Phase0SponsorshipCompat;
  /** Explicit: this record must not flip formal Level 3 support. */
  formalAllowlistUntouched: true;
}

/** In-memory Phase 0 log for the process; never mutates formal allowlist. */
const phase0Records: Phase0EvidenceRecord[] = [];

export function appendPhase0Evidence(record: Phase0EvidenceRecord): void {
  phase0Records.push(record);
}

export function listPhase0Evidence(): readonly Phase0EvidenceRecord[] {
  return phase0Records;
}

export function clearPhase0EvidenceForTests(): void {
  phase0Records.length = 0;
}
