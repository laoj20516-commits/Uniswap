import type { TronWeb } from 'tronweb';

export type Layer = 'provider' | 'provider-rpc' | 'legacy' | 'tronWeb' | 'adapter';
export type Effect = 'none' | 'read' | 'build' | 'connect' | 'network-change' | 'sign-transaction' | 'sign-message' | 'broadcast' | 'asset';
/** `verify-only`: may be exercised once by an explicit user click to record evidence; never routed to a signer. */
export type Policy = 'read' | 'build' | 'user-initiated' | 'flow-gated' | 'verify-only' | 'unsupported-v1' | 'blocked';
export type Detection = 'detected' | 'declared' | 'accessor' | 'missing' | 'absent-layer';
export type SupportStatus = Detection | 'verified' | 'failed' | 'unknown';
export type NetworkName = 'mainnet' | 'shasta' | 'nile' | 'unknown';

export interface Capability {
  readonly id: string;
  readonly layer: Layer;
  readonly category: string;
  readonly effect: Effect;
  readonly prompt: boolean;
  readonly policy: Policy;
  readonly path: readonly string[];
  readonly detectable: boolean;
  readonly method?: string;
  readonly event?: string;
  readonly note?: string;
}
export declare const CAPABILITIES: readonly Capability[];
export declare function capability(id: string): Capability;

export interface TIP6963ProviderInfo { uuid: string; name: string; icon: string | null; rdns: string | null }
export interface TIP1193Provider {
  request(args: { method: string; params?: unknown[] | object }): Promise<unknown>;
  on(event: string, listener: (...args: unknown[]) => void): unknown;
  removeListener(event: string, listener: (...args: unknown[]) => void): unknown;
  tronWeb: InjectedTronWeb | false;
  isTronLink?: boolean;
}
/** Members SyncNode touches on a wallet-injected TronWeb, whose build version is not ours; `ready` is the legacy desktop flag. */
export interface InjectedTronWeb {
  ready?: boolean;
  defaultAddress: TronWeb['defaultAddress'];
  fullNode: { host: string };
  solidityNode: { host: string };
  trx: Pick<TronWeb['trx'], 'getBlockByNumber' | 'sign'>;
}
/** Structural subset of @tronweb3/tronwallet-abstract-adapter Adapter used by SyncNode. */
export interface WalletAdapterLike {
  name: string;
  connected: boolean;
  address: string | null;
  network?(): Promise<{ chainId: string; fullNode?: string; solidityNode?: string }>;
  signTransaction(transaction: object): Promise<object>;
  on(event: string, listener: (...args: unknown[]) => void): unknown;
  off(event: string, listener: (...args: unknown[]) => void): unknown;
}

export type WalletSource = 'tip6963' | 'window.tron' | 'window.tronLink' | 'window.tronWeb';
export interface WalletCandidate { info: TIP6963ProviderInfo; provider: TIP1193Provider | null; tronWeb: InjectedTronWeb | null; source: WalletSource }
export declare const TIP6963_ANNOUNCE: 'TIP6963:announceProvider';
export declare const TIP6963_REQUEST: 'TIP6963:requestProvider';
export declare function discoverTronWallets(options?: { window?: Window; timeoutMs?: number; signal?: AbortSignal }): Promise<WalletCandidate[]>;

export interface InspectionReport {
  schema: 1;
  inspectedAt: number;
  source: string;
  /** `version` is the wallet build (host-supplied for TronLink); `tronWebVersion` is the injected TronWeb library. */
  wallet: { name: string; rdns: string | null; uuid: string | null; version: string | null; tronWebVersion: string | null; flags: Record<string, boolean> };
  surfaces: { provider: string[]; tronWeb: string[]; trx: string[]; transactionBuilder: string[]; adapter: string[] };
  capabilities: Array<Pick<Capability, 'id' | 'layer' | 'category' | 'effect' | 'prompt' | 'policy'> & { detection: Detection }>;
  limits: string;
}
export declare function inspectWallet(options?: {
  info?: Partial<TIP6963ProviderInfo>;
  provider?: object | null;
  tronWeb?: object | null;
  adapter?: object | null;
  source?: string;
  now?: () => number;
}): InspectionReport;
export declare function listFunctions(target: unknown): string[];
export declare function probePath(root: unknown, path: readonly string[]): 'function' | 'value' | 'accessor' | 'accessor-path' | 'missing';

export interface WalletNetwork { genesis: string | null; chainId: string; network: NetworkName; fullNode: string | null; solidityNode: string | null; source: 'genesis' | 'adapter-chainId' }
export declare function readTronWebNetwork(tronWeb: InjectedTronWeb): Promise<WalletNetwork>;
export declare function readAdapterNetwork(adapter: WalletAdapterLike): Promise<WalletNetwork>;
export declare function assertNile(net: WalletNetwork): WalletNetwork;

export interface WalletEvent { source: 'provider' | 'adapter' | 'legacy'; type: string; address?: string; chainId?: string; nodeChanged?: true; state?: string }
export declare function subscribeWalletEvents(
  targets: { provider?: TIP1193Provider | null; adapter?: WalletAdapterLike | null; window?: Window | null },
  handler: (event: WalletEvent) => void,
): () => void;

/** The wallet contract NileFlow consumes. */
export interface FlowWallet {
  context(): Promise<{ account: string; network: 'nile'; chainId?: string; fullNode?: string | null; solidityNode?: string | null }>;
  sign(transaction: object): Promise<object>;
}
export declare class ProviderSigner implements FlowWallet {
  static readonly requirements: Readonly<Record<string, string>>;
  constructor(source: InjectedTronWeb | TIP1193Provider);
  context(): ReturnType<FlowWallet['context']>;
  sign(transaction: object): Promise<object>;
}
export declare class AdapterSigner implements FlowWallet {
  static readonly requirements: Readonly<Record<string, string>>;
  constructor(adapter: WalletAdapterLike);
  context(): ReturnType<FlowWallet['context']>;
  sign(transaction: object): Promise<object>;
}

export interface RegistryEntry {
  key: string;
  wallet: InspectionReport['wallet'];
  network: NetworkName;
  source: string;
  inspectedAt: number;
  recordedAt: number;
  capabilities: Record<string, { status: SupportStatus; evidence?: string; verifiedAt?: number }>;
}
export declare function registryKey(wallet: { name?: string; version?: string | null; tronWebVersion?: string | null }, network: NetworkName): string;
export declare class CapabilityRegistry {
  record(report: InspectionReport, options: { network: NetworkName; now?: () => number }): string;
  markVerified(key: string, id: string, result: { passed: boolean; evidence: string; now?: () => number }): void;
  status(key: string, id: string): SupportStatus;
  supports(key: string, id: string): boolean;
  get(key: string): RegistryEntry | null;
  keys(): string[];
  toJSON(): { schema: 1; entries: RegistryEntry[] };
  static fromJSON(json: unknown): CapabilityRegistry;
}

export type SignerNeed = 'sign.transaction' | 'sign.multisig' | 'sign.message' | 'broadcast';
export declare class SignerRouter {
  constructor(options: { registry: CapabilityRegistry });
  register(key: string, signer: ProviderSigner | AdapterSigner): void;
  unregister(key: string): void;
  route(key: string, need?: SignerNeed): Readonly<FlowWallet>;
}

export type FlowMode = 'connect' | 'auto-read' | 'event' | 'build' | 'sign' | 'user-action' | 'surface' | 'broadcast-disabled';
export type FlowOutcome = 'verified' | 'mismatch' | 'error' | 'skipped';
export interface FlowResult { id: string; outcome: FlowOutcome; evidence: string; data?: { preview: UnsignedPreview } }
export interface FlowPlanItem { readonly id: string; readonly layer: Layer; readonly policy: Policy; readonly mode: FlowMode; readonly trigger: string; readonly note: string | null }
export interface UnsignedPreview { txID: string; type: string; expiration: number; parameter: Record<string, unknown> }
export interface BuildParamsInput { confirmed: boolean; recipient: string; trxAmountSun: string; usdtAmount: string; resourceAmountSun: string; feeLimitSun: string; resource: 'ENERGY' | 'BANDWIDTH' }
export interface BuildParams { recipient: string; trxAmountSun: number; usdtAmount: number; resourceAmountSun: number; feeLimitSun: number; resource: 'ENERGY' | 'BANDWIDTH' }
export interface TypedDataPayload {
  domain: { name: string; version: string; chainId: number; verifyingContract: string };
  types: Record<string, Array<{ name: string; type: string }>>;
  message: Record<string, string>;
}
/** Fields added by the trial server's SignatureStore; `matches` compares against the server-pinned account. */
export interface StoredSignatureFields { matches?: boolean; expectedAccount?: string; evidenceId?: string; saved?: true; broadcastEnabled?: false }
export type SignatureVerification = StoredSignatureFields & (
  | { kind: 'message'; recovered: string }
  | { kind: 'typed-data'; account: string; recovered: string; matches: boolean }
  | { kind: 'transaction'; txID: string; contractType: string; permissionId: number; signers: string[]; expiration: number });
export interface UserActionContext {
  provider?: TIP1193Provider | null;
  /** Wallet-injected TronWeb; read loosely because each TronLink build exposes a different surface. */
  tronWeb?: object | null;
  adapter?: object | null;
  account?: string;
  verify?: (body: object) => Promise<SignatureVerification>;
  signal?: AbortSignal;
  timeoutMs?: number;
  nonce?: string;
  recipient?: string;
  readNetwork?: () => Promise<WalletNetwork>;
}
export interface FlowLogEntry { id: string; outcome: FlowOutcome; evidence: string; at: number; applied: boolean; note?: string }

export declare const FLOW_MODES: Readonly<Record<FlowMode, string>>;
export declare function flowMode(id: string): FlowMode;
export declare function flowPlan(): readonly FlowPlanItem[];
export declare function toHexAddress(tronWeb: object | null | undefined, value: unknown): string | null;
export declare function runReadChecks(options: { tronWeb: object; adapter?: object | null; account: string; signal?: AbortSignal; timeoutMs?: number }): Promise<FlowResult[]>;
export declare function normalizeBuildParams(tronWeb: object, account: string, params: BuildParamsInput): Readonly<BuildParams>;
export declare function summarizeUnsigned(tronWeb: object, tx: unknown, expectedType: string, account: string): { ok: true; summary: UnsignedPreview } | { ok: false; reason: string };
export declare function buildPreviews(options: { tronWeb: object; account: string; params: BuildParamsInput; signal?: AbortSignal; timeoutMs?: number }): Promise<FlowResult[]>;
export declare function consoleMessage(account: string, nonce: string): string;
export declare function consoleTypedData(account: string, nonce: string): TypedDataPayload;
/** One wallet prompt per call; throws REAL_BROADCAST_DISABLED for broadcast capabilities. */
export declare function requestUserAction(id: string, ctx: UserActionContext): Promise<FlowResult>;
export declare function applyResults(registry: CapabilityRegistry, key: string | null, results: readonly FlowResult[], now?: () => number): FlowLogEntry[];
export declare function surfaceResults(result: FlowResult): FlowResult[];
export declare function createEventVerifier(options: { registry: CapabilityRegistry; now?: () => number }): {
  observe(event: WalletEvent): void;
  setKey(key: string | null): void;
  log(): FlowLogEntry[];
  pending(): number;
};

export type SigningChannelKind = 'provider' | 'adapter';
export declare const SIGNING_CHANNELS: Readonly<Record<SigningChannelKind, Readonly<{ capability: 'tronWeb.trx.sign' | 'adapter.signTransaction'; label: string }>>>;
export interface SigningChannel extends FlowWallet { readonly kind: SigningChannelKind; readonly capability: string }
/** Never connects the adapter implicitly; throws unless the adapter is already connected. */
export declare function createSigningChannel(
  kind: SigningChannelKind,
  options: { providerSigner?: FlowWallet | null; adapter?: WalletAdapterLike | null; tronWeb?: object | null },
): SigningChannel;
/** Accepted /api/signed response: trial status plus the SignatureStore evidence for the signed transaction. */
export interface AcceptedSignature {
  state: string;
  realSignatureVerified?: boolean;
  tx?: { txID: string };
  signatureEvidence?: SignatureVerification;
}
export declare function signingResult(kind: SigningChannelKind, accepted: AcceptedSignature | null | undefined): FlowResult;
export declare function requestReviewedTrialSignature(options: {
  wallet: FlowWallet;
  api: (route: string, data?: object) => Promise<unknown>;
  reviewedTransactionId: string;
}): Promise<AcceptedSignature>;

export type EvidenceKind = 'message' | 'typed-data' | 'watch-asset' | 'multisign';
export type FixedEvidenceId =
  | 'tronWeb.trx.signMessageV2' | 'adapter.signMessage'
  | 'tronWeb.trx.signTypedData' | 'adapter.signTypedData'
  | 'rpc.wallet_watchAsset'
  | 'tronWeb.trx.multiSign' | 'adapter.multiSign';
export declare const FIXED_EVIDENCE_IDS: readonly FixedEvidenceId[];
export declare const WATCH_ASSET_PARAMS: Readonly<{ type: 'trc20'; options: Readonly<{ address: 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf' }> }>;
export declare function contentDigest(value: string | object): Promise<string>;
export declare function evidenceConfirmation(kind: EvidenceKind, content: string | object): Promise<string>;
export interface FixedEvidenceStatus {
  id: string;
  path: 'fixed-evidence';
  state: 'idle' | 'preview' | 'signing' | 'evidenced' | 'stopped';
  broadcastEnabled: false;
  kind?: EvidenceKind;
  channel?: 'provider' | 'adapter';
  confirmation?: string;
  display?: string;
  txID?: string | null;
}
export declare class FixedEvidenceOrchestrator {
  status(id: FixedEvidenceId): FixedEvidenceStatus;
  cancel(id: FixedEvidenceId): FixedEvidenceStatus;
  prepare(id: FixedEvidenceId, ctx: UserActionContext): Promise<FixedEvidenceStatus>;
  commit(id: FixedEvidenceId, confirmation: string, ctx: UserActionContext): Promise<FlowResult>;
  broadcast(): never;
}

export type ResourceKind = 'freeze' | 'unfreeze' | 'delegate' | 'undelegate';
export declare const RESOURCE_KINDS: readonly ResourceKind[];
export interface ResourceProposalStatus {
  path: 'resource-proposal';
  state: 'idle' | 'preview' | 'signing' | 'signed' | 'stopped' | 'cancelled';
  broadcastEnabled: false;
  separateFrom: readonly ['qr-trx', 'permission-tightening', 'nile-usdt'];
  kind?: ResourceKind;
  type?: string;
  owner?: string;
  txID?: string | null;
  confirmation?: string | null;
  parameter?: Record<string, unknown>;
  tx?: { txID: string; raw_data: object } | null;
  signatureEvidence?: SignatureVerification;
}
export declare class ResourceProposal {
  status(): ResourceProposalStatus;
  cancel(): ResourceProposalStatus;
  prepare(options: { kind: ResourceKind; tronWeb: object; account: string; params: { confirmed: boolean; resource: 'ENERGY' | 'BANDWIDTH'; resourceAmountSun: string; recipient?: string } }): Promise<ResourceProposalStatus>;
  sign(options: { confirmation: string; wallet: FlowWallet; verify: (body: object) => Promise<SignatureVerification>; signal?: AbortSignal; timeoutMs?: number }): Promise<ResourceProposalStatus>;
  broadcast(): never;
}

export declare const CHAIN_IDS: Readonly<{ mainnet: '0x2b6653dc'; shasta: '0x94a9059e'; nile: '0xcd8690dc' }>;
export declare const NILE_GENESIS: string;
export declare const NILE_USDT: 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf';
export declare const NILE_USDT_HEX: '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';

/** R5.42 — pinned TronLink 4.11.2 Nile capability evidence + unified gates. */
export declare const PINNED_PROBE: Readonly<{
  id: string; observedAt: string; kind: string; extensionVersion: string; tronWebVersion: string;
  network: 'nile'; registryKey: string; ownerBase58: string; evidenceRelPath: string;
}>;
export declare const PINNED_VERIFIED_IDS: readonly string[];
export interface CapabilityEvidenceDoc {
  kind: 'syncnode-wallet-capability-evidence';
  registry: { schema: 1; entries: RegistryEntry[] };
  network?: WalletNetwork & { source?: string };
  provenance?: Record<string, unknown>;
  realSignatureVerified?: boolean;
  redacted?: boolean;
}
export interface ParsedCapabilityEvidence {
  kind: 'syncnode-wallet-capability-evidence';
  registry: CapabilityRegistry;
  entryKey: string;
  entry: RegistryEntry;
  network: (WalletNetwork & { source?: string }) | null;
  provenance: Record<string, unknown> | null;
  realSignatureVerified: boolean;
  redacted: boolean;
  summary: Readonly<{
    probeId: string | null; observedAt: string | null; verifiedIds: readonly string[];
    signTransaction: SupportStatus; adapterSignTransaction: SupportStatus;
    historicalOnly: true; note: string;
  }>;
}
export declare function parseCapabilityEvidence(doc: CapabilityEvidenceDoc | object): ParsedCapabilityEvidence;
export declare function loadPinnedCapabilityEvidence(options?: {
  evidenceUrl?: URL | string;
  readFile?: (path: URL | string, encoding: 'utf8') => Promise<string>;
}): Promise<ParsedCapabilityEvidence>;

export declare class UnifiedWalletAdapter {
  constructor(options: { registry: CapabilityRegistry; entryKey?: string; realSignatureVerified?: boolean });
  readonly entryKey: string;
  readonly realSignatureVerified: boolean;
  readonly account: string | null;
  capabilityStatus(id: string): SupportStatus;
  supports(id: string): boolean;
  bindSource(source: InjectedTronWeb | TIP1193Provider | WalletAdapterLike, options?: { preferAdapter?: boolean }): this;
  connectAccounts(options?: { request?: TIP1193Provider['request'] }): Promise<{ accounts: readonly string[]; account: string }>;
  assertOwnerA(options?: { ownerBase58?: string }): true;
  routeTransactionSigner(options?: { allowUnverifiedSignProbe?: boolean }): Readonly<FlowWallet>;
  snapshot(): Readonly<{
    entryKey: string; account: string | null; sourceKind: string | null; realSignatureVerified: boolean;
    signStatus: SupportStatus; adapterSignStatus: SupportStatus; connectVerified: boolean; genesisReadVerified: boolean;
  }>;
}

export type R542StageStatus = 'pending' | 'ready' | 'blocked' | 'completed' | 'failed';
export interface R542StageDef { readonly id: string; readonly title: string; readonly host: string }
export declare const R542_STAGES: readonly R542StageDef[];
export declare class R542AuthorizationEngine {
  constructor(options?: {
    ownerBase58?: string;
    adapterSnapshot?: ReturnType<UnifiedWalletAdapter['snapshot']> | null;
    production?: Partial<Record<'ownerKeyVaultReady' | 'independentSignerReady' | 'activePermissionOnChain' | 'deviceApprovalWired' | 'realSignatureVerified' | 'realBroadcastVerified', boolean>>;
  });
  complete(id: string, evidence: string): object;
  fail(id: string, evidence: string): object;
  block(id: string, evidence: string): object;
  ready(id: string, evidence?: string | null): object;
  setProductionFlags(flags: Record<string, boolean>): object;
  assertWalletA(address: string): true;
  dailyModeAllowed(): boolean;
  openDailyMode(evidence: string): object;
  status(): object;
}

export declare class R542TransactionEngine {
  constructor(options: {
    authorization: R542AuthorizationEngine;
    adapter?: UnifiedWalletAdapter | null;
    signAndBroadcast?: ((plan: object) => Promise<{ status: string; txID?: string | null; receipt?: unknown }>) | null;
    verifyApproval?: ((args: { plan: object; approval: unknown }) => Promise<boolean>) | null;
    audit?: (record: object) => Promise<void> | void;
    clock?: () => number;
  });
  prepare(plan: object): object;
  confirmAndExecute(args: { plan: object; approval: unknown }): Promise<{ status: string; txID: string | null; receipt: unknown; at: number }>;
}
