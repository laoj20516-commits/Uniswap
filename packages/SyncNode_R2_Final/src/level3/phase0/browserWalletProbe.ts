/**
 * Browser-side Phase 0 MetaMask capability probe.
 *
 * Read-only / capability-query only:
 * - May request account access (`eth_requestAccounts`) — user consent, not a broadcast.
 * - Must **not** call `wallet_sendCalls`, `eth_sendTransaction`, or `eth_sendRawTransaction`.
 * - Unsupported methods are recorded as failures; never substitute another signing path.
 *
 * CLI RPC probes cannot replace this module for proving MetaMask can sign or batch-execute.
 *
 * EIP-5792 `atomic.status`:
 * - `supported` — atomic batch available now
 * - `ready` — wallet can provide atomic batch **after user approves an upgrade**; not "unsupported"
 * - `unsupported` — atomic batch not available
 * - `unknown` — could not parse a status from capabilities
 *
 * Capabilities never prove project delegate / EntryPoint / Paymaster sponsorship.
 */
import type { Address, Hex } from "viem";

export interface Eip1193Provider {
  request(args: { method: string; params?: unknown[] | Record<string, unknown> }): Promise<unknown>;
  isMetaMask?: boolean;
}

export type BrowserMethodProbe =
  | { method: string; status: "ok"; result: unknown }
  | { method: string; status: "unsupported_method" | "failed"; error: string };

/** EIP-5792 atomic capability status (also accepts legacy `atomicBatch` key). */
export type AtomicStatus = "supported" | "ready" | "unsupported" | "unknown";

/** Wallet capability declaration only — not project Paymaster verification. */
export type PaymasterServiceDeclaration = "undeclared" | "declared";

export interface Phase0BrowserWalletReport {
  at: string;
  walletName: string | null;
  walletVersion: string | null;
  isMetaMask: boolean;
  chainIdHex: Hex | null;
  chainId: number | null;
  accounts: Address[];
  selectedOwner: Address | null;
  methods: BrowserMethodProbe[];
  /** Canonical EIP-5792 atomic status for the probed chain. */
  atomicStatus: AtomicStatus;
  /**
   * @deprecated Prefer `atomicStatus`. Kept equal to `atomicStatus` for older consumers.
   */
  atomicBatch: AtomicStatus;
  /** True when status is `ready` (user must approve account upgrade before atomic batch). */
  requiresUserApprovalForUpgrade: boolean;
  /**
   * Whether Sepolia (or probed chain) capabilities included a `paymasterService` key.
   * `undeclared` ≠ "paymaster impossible"; `declared` ≠ "project Paymaster verified".
   */
  paymasterServiceDeclaration: PaymasterServiceDeclaration;
  /** Always false in this read-only probe — never claims project sponsorship stack. */
  projectSponsorshipVerified: false;
  capabilitiesRaw: unknown;
  signatureFormats: string[];
  batchEncodingHint: string | null;
  /**
   * Methods this probe called that the wallet rejected as unsupported.
   * Empty only means those probed methods did not report unsupported — not that uncalled methods work.
   */
  unsupportedMethods: string[];
  formalLevel3RemainsUnsupported: true;
  /** Hard wallet/session blocks (wrong chain, atomic unsupported, capabilities failed, …). */
  blockingReasons: string[];
  /** Phase 0 evidence still missing even when wallet atomic capability looks healthy. */
  evidenceGaps: string[];
  notes: string[];
}

const FORBIDDEN_SEND_METHODS = [
  "wallet_sendCalls",
  "eth_sendTransaction",
  "eth_sendRawTransaction",
  "eth_sendUserOperation",
] as const;

const DEFAULT_EVIDENCE_GAPS = [
  "Project delegate implementation not verified (address / codehash / upgrade authority)",
  "Actual wallet signature scheme for Level 3 path not captured (no send invoked)",
  "Actual batch encoding payload not captured (wallet_sendCalls not invoked)",
  "Cannot sign arbitrary raw EIP-7702 authorization for any delegate — not proven",
  "Cannot use project-specified delegate implementation — not proven",
  "Cannot sign a project-submitted UserOperation — not proven",
  "Project EntryPoint compatibility — not proven",
  "Project Paymaster compatibility — not proven",
] as const;

async function safeRequest(
  provider: Eip1193Provider,
  method: string,
  params?: unknown[] | Record<string, unknown>,
): Promise<BrowserMethodProbe> {
  try {
    const result = await provider.request(
      params === undefined ? { method } : { method, params },
    );
    return { method, status: "ok", result };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const lower = message.toLowerCase();
    const unsupported =
      lower.includes("unsupported") ||
      lower.includes("does not exist") ||
      lower.includes("method not found") ||
      lower.includes("4200") ||
      lower.includes("-32601");
    return {
      method,
      status: unsupported ? "unsupported_method" : "failed",
      error: message,
    };
  }
}

function parseChainId(hexOrNumber: unknown): { hex: Hex | null; id: number | null } {
  if (typeof hexOrNumber === "string" && hexOrNumber.startsWith("0x")) {
    return { hex: hexOrNumber as Hex, id: Number.parseInt(hexOrNumber, 16) };
  }
  if (typeof hexOrNumber === "number" && Number.isFinite(hexOrNumber)) {
    return { hex: `0x${hexOrNumber.toString(16)}` as Hex, id: hexOrNumber };
  }
  return { hex: null, id: null };
}

function readAtomicCapability(node: Record<string, unknown>): unknown {
  // MetaMask reports EIP-5792 as `atomic`; older drafts used `atomicBatch`.
  return node.atomic ?? node.atomicBatch;
}

function atomicStatusFromCapabilities(
  capabilities: unknown,
  account: string | null,
  preferredChainId?: number | null,
): {
  atomicStatus: AtomicStatus;
  paymasterServiceDeclaration: PaymasterServiceDeclaration;
} {
  if (capabilities === null || typeof capabilities !== "object") {
    return { atomicStatus: "unknown", paymasterServiceDeclaration: "undeclared" };
  }
  const root = capabilities as Record<string, unknown>;
  const accountScoped =
    account && typeof root[account] === "object" && root[account] !== null
      ? (root[account] as Record<string, unknown>)
      : null;
  const chainHex =
    preferredChainId !== undefined && preferredChainId !== null
      ? (`0x${preferredChainId.toString(16)}` as const)
      : null;
  const chainScoped =
    chainHex && typeof root[chainHex] === "object" && root[chainHex] !== null
      ? (root[chainHex] as Record<string, unknown>)
      : chainHex &&
          accountScoped &&
          typeof accountScoped[chainHex] === "object" &&
          accountScoped[chainHex] !== null
        ? (accountScoped[chainHex] as Record<string, unknown>)
        : null;

  const candidates: Record<string, unknown>[] = [];
  if (chainScoped) candidates.push(chainScoped);
  if (accountScoped) candidates.push(accountScoped);
  candidates.push(root);

  let atomic: unknown;
  let paymasterKeySeen = false;
  for (const scoped of candidates) {
    if ("paymasterService" in scoped) paymasterKeySeen = true;
    atomic = readAtomicCapability(scoped);
    if (atomic !== undefined) {
      if ("paymasterService" in scoped) paymasterKeySeen = true;
      break;
    }
    for (const value of Object.values(scoped)) {
      if (value && typeof value === "object") {
        const rec = value as Record<string, unknown>;
        if ("paymasterService" in rec) paymasterKeySeen = true;
        const nested = readAtomicCapability(rec);
        if (nested !== undefined) {
          atomic = nested;
          break;
        }
      }
    }
    if (atomic !== undefined) break;
  }

  // Prefer paymaster declaration from the chain-scoped node when present.
  if (chainScoped && "paymasterService" in chainScoped) {
    paymasterKeySeen = true;
  } else if (chainScoped && !("paymasterService" in chainScoped)) {
    // Sepolia node without the key → undeclared for this chain (do not inherit from mainnet).
    paymasterKeySeen = false;
  }

  const paymasterServiceDeclaration: PaymasterServiceDeclaration = paymasterKeySeen
    ? "declared"
    : "undeclared";

  const status =
    atomic && typeof atomic === "object" && atomic !== null && "status" in atomic
      ? String((atomic as { status: unknown }).status)
      : null;
  if (status === "supported" || status === "ready" || status === "unsupported") {
    return { atomicStatus: status, paymasterServiceDeclaration };
  }
  if (atomic === true) return { atomicStatus: "supported", paymasterServiceDeclaration };
  if (atomic === false) return { atomicStatus: "unsupported", paymasterServiceDeclaration };
  return { atomicStatus: "unknown", paymasterServiceDeclaration };
}

/**
 * Probes MetaMask (or compatible EIP-1193) for Level 3 Phase 0 interface evidence.
 * Never sends a transaction.
 */
export async function probeBrowserWalletCapabilities(
  provider: Eip1193Provider,
  args?: { requestAccounts?: boolean; expectedChainId?: number },
): Promise<Phase0BrowserWalletReport> {
  const requestAccounts = args?.requestAccounts !== false;
  const notes: string[] = [
    "This probe never calls wallet_sendCalls / eth_sendTransaction / eth_sendRawTransaction.",
    "Prefer serving the probe page over http://127.0.0.1 (not file://) so extension injection is reliable.",
    "EIP-5792 atomic.status=ready means the wallet can provide atomic batch after user approves an upgrade — not that the account is already upgraded, and not 'unsupported'.",
    "wallet_getCapabilities proves wallet capability only — not project delegate, EntryPoint, or Paymaster.",
    "unsupportedMethods=[] only covers methods this probe actually called; it does not generalize to uncalled methods.",
    "Missing on-chain delegation means not yet set; it does not prove the wallet lacks EIP-7702 support.",
  ];
  const methods: BrowserMethodProbe[] = [];
  const unsupportedMethods: string[] = [];
  const blockingReasons: string[] = [];
  const evidenceGaps: string[] = [...DEFAULT_EVIDENCE_GAPS];

  for (const forbidden of FORBIDDEN_SEND_METHODS) {
    notes.push(`Forbidden send method not invoked: ${forbidden}`);
  }

  const clientVersion = await safeRequest(provider, "web3_clientVersion");
  methods.push(clientVersion);

  const chainIdProbe = await safeRequest(provider, "eth_chainId");
  methods.push(chainIdProbe);
  const { hex: chainIdHex, id: chainId } =
    chainIdProbe.status === "ok" ? parseChainId(chainIdProbe.result) : { hex: null, id: null };

  let accountsProbe: BrowserMethodProbe;
  if (requestAccounts) {
    accountsProbe = await safeRequest(provider, "eth_requestAccounts");
  } else {
    accountsProbe = await safeRequest(provider, "eth_accounts");
  }
  methods.push(accountsProbe);

  const accounts: Address[] =
    accountsProbe.status === "ok" && Array.isArray(accountsProbe.result)
      ? (accountsProbe.result as Address[])
      : [];
  const selectedOwner = accounts[0] ?? null;

  if (accountsProbe.status !== "ok" || selectedOwner === null) {
    unsupportedMethods.push(requestAccounts ? "eth_requestAccounts" : "eth_accounts");
    blockingReasons.push("Wallet did not return an account; cannot bind owner == executionAccount");
  }

  if (args?.expectedChainId !== undefined && chainId !== null && chainId !== args.expectedChainId) {
    blockingReasons.push(
      `Wallet chainId=${chainId} does not match expected ${args.expectedChainId}; switch network before Level 3 evidence`,
    );
  }

  const capabilitiesProbe = selectedOwner
    ? await safeRequest(provider, "wallet_getCapabilities", [selectedOwner])
    : ({
        method: "wallet_getCapabilities",
        status: "failed" as const,
        error: "Skipped: no selected account",
      } satisfies BrowserMethodProbe);
  methods.push(capabilitiesProbe);

  let capabilitiesRaw: unknown = null;
  let atomicStatus: AtomicStatus = "unknown";
  let paymasterServiceDeclaration: PaymasterServiceDeclaration = "undeclared";
  if (capabilitiesProbe.status === "ok") {
    capabilitiesRaw = capabilitiesProbe.result;
    const parsed = atomicStatusFromCapabilities(capabilitiesRaw, selectedOwner, chainId);
    atomicStatus = parsed.atomicStatus;
    paymasterServiceDeclaration = parsed.paymasterServiceDeclaration;
    notes.push(
      `Parsed atomicStatus=${atomicStatus} for chainId=${chainId ?? "unknown"} (MetaMask may use key "atomic").`,
    );
    if (atomicStatus === "ready") {
      notes.push(
        "requiresUserApprovalForUpgrade=true: user must approve account upgrade before atomic batch execution is available.",
      );
    }
    if (paymasterServiceDeclaration === "undeclared") {
      evidenceGaps.push(
        "paymasterService capability undeclared on probed chain — do not confirm or deny project sponsorship",
      );
      notes.push(
        "paymasterService undeclared on this chain: record as undeclared only; neither proves nor disproves project Paymaster.",
      );
    } else {
      evidenceGaps.push(
        "paymasterService capability declared by wallet — still does not verify project Paymaster",
      );
    }
  } else {
    unsupportedMethods.push("wallet_getCapabilities");
    blockingReasons.push(
      `wallet_getCapabilities ${capabilitiesProbe.status}: ${capabilitiesProbe.error} — cannot prove EIP-5792 atomic capability from this wallet session`,
    );
  }

  if (atomicStatus === "unsupported") {
    unsupportedMethods.push("wallet_sendCalls");
    blockingReasons.push(
      "atomicStatus=unsupported — Level 3 activation batch cannot rely on wallet atomic execution; keep formal path unsupported",
    );
  } else if (atomicStatus === "unknown" && capabilitiesProbe.status !== "ok") {
    unsupportedMethods.push("wallet_sendCalls");
    blockingReasons.push(
      "Cannot confirm atomic / wallet_sendCalls support without capabilities; do not substitute personal_sign / eth_signTypedData as batch proof",
    );
  }

  // Do not invent signatureFormats from capability alone — payload never captured.
  const signatureFormats: string[] = [];
  const batchEncodingHint =
    atomicStatus === "supported" || atomicStatus === "ready"
      ? "EIP-5792 atomic expected after upgrade approval when ready; actual wallet_sendCalls encoding not captured (no send)"
      : null;

  const walletVersion =
    clientVersion.status === "ok" && typeof clientVersion.result === "string"
      ? clientVersion.result
      : null;

  const requiresUserApprovalForUpgrade = atomicStatus === "ready";

  return {
    at: new Date().toISOString(),
    walletName: provider.isMetaMask ? "MetaMask" : null,
    walletVersion,
    isMetaMask: provider.isMetaMask === true,
    chainIdHex,
    chainId,
    accounts,
    selectedOwner,
    methods,
    atomicStatus,
    atomicBatch: atomicStatus,
    requiresUserApprovalForUpgrade,
    paymasterServiceDeclaration,
    projectSponsorshipVerified: false,
    capabilitiesRaw,
    signatureFormats,
    batchEncodingHint,
    unsupportedMethods: [...new Set(unsupportedMethods)],
    formalLevel3RemainsUnsupported: true,
    blockingReasons,
    evidenceGaps,
    notes,
  };
}

/** Maps a browser report into the capability fields expected by `runPhase0ReadOnlyProbe`. */
export function browserReportToCapabilityInput(report: Phase0BrowserWalletReport): {
  atomicBatch: AtomicStatus;
  paymasterService: boolean;
  unsupportedMethods: string[];
  signatureFormats: string[];
  batchEncodingHint: string | null;
} {
  return {
    atomicBatch: report.atomicStatus,
    paymasterService: report.paymasterServiceDeclaration === "declared",
    unsupportedMethods: report.unsupportedMethods,
    signatureFormats: report.signatureFormats,
    batchEncodingHint: report.batchEncodingHint,
  };
}
