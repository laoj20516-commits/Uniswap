import {
  decodeEventLog,
  decodeFunctionData,
  getAddress,
  isAddressEqual,
  keccak256,
  parseSignature,
  type Address,
  type Hex,
} from "viem";
import { finitePositiveUint160 } from "../amount.js";
import type { PullSource } from "../permit2/ownerControls.js";
import { validatePermitSingle } from "../permit2/typedData.js";
import { boundedSpenderAbi } from "../relayer/abi.js";
import type { BroadcastOutcome } from "../relayer/broadcast.js";
import { controlledAccountFactoryData, predictControlledAccount, type Level2Binding } from "../sponsored/accounts.js";
import { verifyExecutedUserOperation } from "../sponsored/executionEvidence.js";
import type { SponsorLedgerPort } from "../sponsored/ledger.js";
import {
  SPONSORED_PLAN_VERSION,
  buildSponsoredCalls,
  computePlanHash,
  type AccountFamily,
  type SponsorState,
  type SponsoredCall,
  type SponsoredCallKind,
  type SponsoredPlanTerms,
} from "../sponsored/plan.js";
import { buildActivateErc2612SponsoredCall } from "../sponsored/sponsoredErc2612Call.js";
import type { PackedUserOperation } from "../sponsored/executionEvidence.js";
import { assertExecutorReady, SponsoredErc2612Refusal } from "../sponsored/sponsoredErc2612Executor.js";
import {
  sponsoredErc2612RuntimeFor,
  type SponsoredErc2612Runtime,
  type SponsoredErc2612Settings,
} from "../sponsored/sponsoredErc2612Settings.js";
import type { PermitSingle } from "../types.js";
import { privateKeyToAccount } from "viem/accounts";
import { verifyErc2612PermitSignature, type Erc2612Context, type Erc2612Domain } from "./erc2612.js";
import type { Erc2612ActivationCall } from "./erc2612Relay.js";

/**
 * Wallet-driven onboarding in which the owner never pays gas. The plan picks the first method
 * that is sponsored for this owner, token and wallet, or refuses with NO_SPONSORED_PATH:
 *
 *   PERMIT2:       the ERC-20 allowance to Permit2 already covers the amount → server-built
 *                  PermitSingle → owner signs it → relayer submits activatePermitSingle once.
 *   ERC2612:       the token takes EIP-2612 permits from this owner (code-less, or delegated to an
 *                  ERC2612_7702_DELEGATES implementation) → server-built
 *                  permit(owner, spender, amount) → owner signs it → relayer submits
 *                  activateErc2612Permit once.
 *   ACCOUNT_BATCH: Level 2 — the owner's EOA is the controller of a Controlled4337Account (the
 *                  execution account, which holds the funds) → Sponsored Approval Plan V2: the
 *                  account executes [approve(Permit2, 0)], [approve(Permit2, amount)], Permit2.approve,
 *                  activatePermit2Allowance as one UserOperation through EntryPoint v0.7; the
 *                  controller signs its userOpHash (EIP-712), the account only accepts the project
 *                  paymaster, and the paymaster gate (src/sponsored/paymasterGate.ts) only signs for a
 *                  UserOperation whose sender and calls are exactly the plan's. No wallet capability
 *                  (EIP-5792 / ERC-7677) is required.
 *
 * There is no owner-paid fallback: a plain approve transaction is never offered.
 *
 * Every term is fixed server-side when the plan is created and the permit handed out for
 * signing is saved, so the owner's signature can only ever be checked against what the server
 * issued. The plan id is the activation idempotency key: once a signature is accepted the plan
 * never broadcasts again, and an uncertain broadcast is settled from chain evidence only.
 */

export type ActivationRecordStatus = "NONE" | "RESERVED" | "SUBMITTED" | "UNKNOWN" | "CONFIRMED" | "FAILED";

export interface ActivationRecord {
  status: ActivationRecordStatus;
  txHash: Hex | null;
  relayerNonce: number | null;
  grantedAmount: bigint | null;
  error: string | null;
}

export type PermitPlanMethod = "PERMIT2" | "ERC2612" | "ACCOUNT_BATCH";

/** What the owner's wallet reported through EIP-5792 `wallet_getCapabilities` for this account and chain. */
export interface WalletCapabilities {
  /** `atomic.status`; null when the wallet did not report one. */
  atomic: "supported" | "ready" | "unsupported" | null;
  /** ERC-7677 `paymasterService.supported`. */
  paymasterService: boolean;
}

/** EIP-712 domain name / version of the token's `permit`, fixed when an ERC2612 plan is created. */
export type Erc2612DomainFields = Pick<Erc2612Domain, "name" | "version">;

/** The EIP-2612 `permit(owner, spender, amount, nonce, deadline)` the server built for an ERC2612 plan. */
export interface Erc2612PlanPermit {
  nonce: bigint;
  deadline: bigint;
}

export interface PermitPlanRecord {
  planId: string;
  owner: Address;
  chainId: number;
  token: Address;
  permit2: Address;
  spender: Address;
  amount: bigint;
  method: PermitPlanMethod;
  /**
   * PERMIT2 / ACCOUNT_BATCH: the Permit2 allowance expiration window. ERC2612: the spender's
   * ERC2612_AUTHORIZATION_TTL.
   */
  permitTtlSeconds: number;
  /** ACCOUNT_BATCH only: the Permit2 allowance expiration written into the batch. */
  permit2Expiration: bigint | null;
  /** Block the plan was created at; lower bound for activation log searches. */
  createdBlock: bigint;
  /** Chain-time second after which the plan accepts no new step. */
  expiresAt: bigint;
  /** Set for ERC2612 plans only. */
  erc2612Domain: Erc2612DomainFields | null;
  /** PERMIT2 plans only. */
  permit: PermitSingle | null;
  /** ERC2612 plans only. */
  erc2612Permit: Erc2612PlanPermit | null;
  signature: Hex | null;
  activation: ActivationRecord;
  /** ACCOUNT_BATCH (plan V2) only; null for older ACCOUNT_BATCH rows, which can no longer be sponsored. */
  sponsored: SponsoredRecord | null;
}

/**
 * The V2 terms of an ACCOUNT_BATCH plan beyond the shared plan columns, plus its sponsor state.
 * Terms are written once at issue; only the state fields below `planHash` ever change.
 */
export interface SponsoredRecord {
  version: typeof SPONSORED_PLAN_VERSION;
  policyId: string;
  controller: Address;
  executionAccount: Address;
  accountFamily: AccountFamily;
  accountImplementation: Address;
  accountFactory: Address;
  accountCodeHash: Hex;
  entryPoint: Address;
  expectedPaymaster: Address;
  /** Chain time the plan was issued at. */
  createdAt: bigint;
  calls: SponsoredCall[];
  planHash: Hex;
  /** keccak256 of the plan token only the creator received; null on plans issued before it. */
  clientTokenHash: Hex | null;
  state: SponsorState;
  stubCount: number;
  /** Set by the final paymaster request: the UserOperation nonce the reservation is for. */
  userOpNonce: bigint | null;
  costWei: bigint | null;
  paymaster: Address | null;
  /**
   * Set with the final paymaster data: the only UserOperation that can settle this plan. Another
   * plan may reserve the same nonce after this one was abandoned; null on plans sponsored before it.
   */
  userOpHash: Hex | null;
  /**
   * Fully signed PackedUserOperation persisted after Final+sign and before send. Resume may only
   * re-broadcast this exact op (same nonce / gas / paymaster); never rebuild a new one.
   */
  signedUserOp: PackedUserOperation | null;
  /** Server-only plan token for paymaster gate (ERC-2612 Executor); null on ACCOUNT_BATCH rows. */
  planToken: Hex | null;
  txHash: Hex | null;
  grantedAmount: bigint | null;
  actualGasCost: bigint | null;
  error: string | null;
}

/** The canonical V2 terms of a sponsored plan, as hashed into `planHash`. */
export function sponsoredTermsOf(plan: PermitPlanRecord): SponsoredPlanTerms {
  const sponsored = plan.sponsored;
  if (sponsored === null || plan.permit2Expiration === null) {
    throw new Error(`Plan ${plan.planId} is not a sponsored plan V2`);
  }
  return {
    version: sponsored.version,
    planId: plan.planId,
    policyId: sponsored.policyId,
    chainId: plan.chainId,
    controller: sponsored.controller,
    executionAccount: sponsored.executionAccount,
    accountFamily: sponsored.accountFamily,
    accountImplementation: sponsored.accountImplementation,
    accountFactory: sponsored.accountFactory,
    accountCodeHash: sponsored.accountCodeHash,
    entryPoint: sponsored.entryPoint,
    expectedPaymaster: sponsored.expectedPaymaster,
    token: plan.token,
    permit2: plan.permit2,
    spender: plan.spender,
    amount: plan.amount,
    expiration: plan.permit2Expiration,
    createdAt: sponsored.createdAt,
    expiresAt: plan.expiresAt,
    calls: sponsored.calls,
  };
}

export type ReserveOutcome = "RESERVED" | "ALREADY_STARTED" | "OWNER_BUSY";

export interface ActivationPatch {
  status: Exclude<ActivationRecordStatus, "NONE" | "RESERVED">;
  txHash?: Hex;
  relayerNonce?: number;
  grantedAmount?: bigint;
  error?: string;
}

export interface PermitPlanStorePort {
  insert(plan: PermitPlanRecord): Promise<void>;
  get(planId: string): Promise<PermitPlanRecord | null>;
  /**
   * Saves `permit` only while no activation started and the stored PermitSingle is still the one
   * the caller read (`previousSigDeadline`, null when none): concurrent prepares keep one payload.
   */
  savePermit(planId: string, permit: PermitSingle, previousSigDeadline: bigint | null): Promise<boolean>;
  /** `savePermit` for an ERC2612 plan's token permit (`previousDeadline` null when none). */
  saveErc2612Permit(planId: string, permit: Erc2612PlanPermit, previousDeadline: bigint | null): Promise<boolean>;
  /**
   * Writes sponsor terms onto an ERC2612 plan so the paymaster gate can sign for the project
   * Executor's activate call. Only while activation is still NONE.
   */
  attachErc2612Sponsorship(
    planId: string,
    sponsored: SponsoredRecord,
    authorizationExpiration: bigint,
    planToken: Hex,
  ): Promise<boolean>;
  /** Persists the fully signed UserOperation before eth_sendUserOperation (idempotent overwrite). */
  saveSponsoredSignedUserOp(planId: string, userOp: PackedUserOperation, userOpHash: Hex): Promise<boolean>;
  /** NONE → RESERVED with the signature; at most one in-flight activation per (owner, token). */
  reserveActivation(planId: string, signature: Hex): Promise<ReserveOutcome>;
  updateActivation(planId: string, patch: ActivationPatch): Promise<void>;
  /** A plan for this execution account is still before its paymaster signature and not past `expiresAt`. */
  hasSponsorablePlan(executionAccount: Address, nowSeconds: bigint): Promise<boolean>;
}

export interface SpenderSnapshot {
  source: PullSource;
  tokenDisabled: boolean;
  lifetimeBudget: bigint;
  spentLifetime: bigint;
  remainingLifetime: bigint;
  maxPerPull: bigint;
  maxPerDay: bigint;
  /** `erc2612AuthorizationExpiry`: an ERC20_ALLOWANCE source stops pulling after this chain second. */
  erc2612Expiry: bigint;
}

export interface ChainTransaction {
  from: Address;
  to: Address | null;
  input: Hex;
  value: bigint;
}

export interface ChainLog {
  address: Address;
  topics: [] | [Hex, ...Hex[]];
  data: Hex;
}

export interface ChainReceipt {
  status: "success" | "reverted";
  blockNumber: bigint;
  logs: readonly ChainLog[];
}

/** ERC-4337 `UserOperationEvent` as the EntryPoint emitted it. */
export interface UserOperationEventView {
  txHash: Hex;
  blockNumber: bigint;
  userOpHash: Hex;
  sender: Address;
  paymaster: Address;
  nonce: bigint;
  success: boolean;
  actualGasCost: bigint;
}

export interface PermitPlanChain {
  latestBlock(): Promise<{ number: bigint; timestamp: bigint }>;
  /** `eth_getCode`, at `blockNumber` when given; undefined or "0x" for an account without code. */
  getCode(account: Address, blockNumber?: bigint): Promise<Hex | undefined>;
  /** `Controlled4337Account.controller()`, at `blockNumber` when given. */
  accountController(account: Address, blockNumber?: bigint): Promise<Address>;
  /** ERC-20 allowance(owner → Permit2), at `blockNumber` when given. */
  erc20Allowance(owner: Address, token: Address, blockNumber?: bigint): Promise<bigint>;
  /** ERC-20 balanceOf(owner). */
  erc20Balance(owner: Address, token: Address): Promise<bigint>;
  /** Permit2 allowance(owner, token, spender), at `blockNumber` when given. */
  permit2Allowance(
    owner: Address,
    token: Address,
    blockNumber?: bigint,
  ): Promise<{ amount: bigint; expiration: bigint; nonce: bigint }>;
  /** Spender state for (owner, token), at `blockNumber` when given. */
  spenderState(owner: Address, token: Address, blockNumber?: bigint): Promise<SpenderSnapshot>;
  /** `BoundedSpender.operator(account)` — required before the project Executor may activate ERC-2612. */
  isSpenderOperator(spender: Address, account: Address): Promise<boolean>;
  /** The EntryPoint's `UserOperationEvent` for `sender` and `nonce` since `fromBlock`, if any. */
  findUserOperationEvent(args: {
    entryPoint: Address;
    sender: Address;
    nonce: bigint;
    fromBlock: bigint;
  }): Promise<UserOperationEventView | null>;
  /** ERC-20 allowance(owner → spender): what an ERC20_ALLOWANCE (EIP-2612) source pulls with. */
  spenderAllowance(owner: Address, token: Address): Promise<bigint>;
  /**
   * The token's EIP-2612 domain when it implements `permit` and `owner` is a code-less EOA or delegates
   * to an `ERC2612_7702_DELEGATES` implementation; else null.
   */
  erc2612Domain(owner: Address, token: Address): Promise<Erc2612DomainFields | null>;
  erc2612Nonce(owner: Address, token: Address): Promise<bigint>;
  /** `BoundedSpender.ERC2612_AUTHORIZATION_TTL`. */
  erc2612AuthorizationTtl(): Promise<bigint>;
  /** null only when the node does not know the transaction (not yet propagated, or replaced). */
  getTransaction(hash: Hex): Promise<ChainTransaction | null>;
  /** null only for "receipt not found"; RPC failures throw. */
  getReceipt(hash: Hex): Promise<ChainReceipt | null>;
  /** Hash of the spender's `AuthorizationActivated(owner, token)` since `fromBlock`, if any. */
  findActivationTx(owner: Address, token: Address, fromBlock: bigint): Promise<Hex | null>;
  /** EIP-712 check against Permit2's domain; contract owners go through ERC-1271. */
  verifyPermitSignature(owner: Address, permit: PermitSingle, signature: Hex): Promise<boolean>;
}

export interface PermitPlanTerms {
  chainId: number;
  permit2: Address;
  spender: Address;
  treasury: Address;
  permitTtlSeconds: number;
  planTtlSeconds: number;
  sigDeadlineSeconds: number;
  /** Blocks (including the inclusion block) before an activation counts. */
  confirmations: number;
  /** Set when Level 2 sponsorship (factory, paymaster, signer, policy) is configured; ACCOUNT_BATCH needs it. */
  sponsorship: AccountBatchSponsorship | null;
  /** ERC2612 may be offered; when false the token is not probed for permit support. */
  erc2612Enabled: boolean;
}

export interface AccountBatchSponsorship {
  policyId: string;
  /** The account generation and paymaster verified on chain; rejects while unverified. */
  binding(): Promise<Level2Binding>;
}

export interface PermitPlanDeps {
  terms: PermitPlanTerms;
  store: PermitPlanStorePort;
  /** Sponsor state + budget of ACCOUNT_BATCH plans (same database as `store`). */
  ledger: SponsorLedgerPort;
  chain: PermitPlanChain;
  isTokenSupported(token: Address): boolean;
  newPlanId(): string;
  /** 32 random bytes; only its hash is stored. */
  newPlanToken(): Hex;
  /** Simulate + broadcast `activatePermitSingle`; must not throw once a broadcast may have happened. */
  submitActivation(owner: Address, permit: PermitSingle, signature: Hex): Promise<BroadcastOutcome>;
  /** Simulate + broadcast `activateErc2612Permit`; must not throw once a broadcast may have happened. */
  submitErc2612Activation(call: Erc2612ActivationCall): Promise<BroadcastOutcome>;
  /**
   * When `SPONSOR_ERC2612_EXECUTOR_ENABLED` resolves on: paymaster-sponsored activation via the
   * project Executor. When the flag is on but settings are incomplete, activation must fail — never
   * fall back to `submitErc2612Activation`.
   */
  sponsoredErc2612: SponsoredErc2612Settings;
  submitSponsoredErc2612Activation(input: {
    plan: PermitPlanRecord;
    signature: Hex;
    /** Plaintext plan token; required for Stub/Final, optional when only resubmitting a persisted UserOp. */
    planToken?: Hex;
  }): Promise<BroadcastOutcome>;
}

export type PermitPlanErrorCode =
  | "TOKEN_NOT_SUPPORTED"
  | "TOKEN_DISABLED"
  | "LIFETIME_BUDGET_EXHAUSTED"
  | "PLAN_NOT_FOUND"
  | "PLAN_OWNER_MISMATCH"
  | "PLAN_TOKEN_MISMATCH"
  | "PLAN_EXPIRED"
  | "NO_SPONSORED_PATH"
  | "SPONSOR_UNAVAILABLE"
  | "NO_SIGNATURE_STEP"
  | "APPROVAL_REQUIRED"
  | "PERMIT_NOT_PREPARED"
  | "PERMIT_EXPIRED"
  | "PERMIT_NONCE_CHANGED"
  | "INVALID_SIGNATURE"
  | "SIGNATURE_MISMATCH"
  | "ACTIVATION_IN_PROGRESS"
  | "SPONSOR_ERC2612_UNAVAILABLE"
  | "EXECUTOR_NOT_OPERATOR"
  | "EXECUTOR_ADDRESS_MISMATCH";

export class PermitPlanError extends Error {
  constructor(
    readonly status: number,
    readonly code: PermitPlanErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "PermitPlanError";
  }
}

/** A saved PermitSingle is handed out again while it has at least this long left to be signed. */
const PERMIT_REUSE_MARGIN_SECONDS = 120n;
/** Activation is refused when the signature would expire before a broadcast can be mined. */
const SUBMIT_MARGIN_SECONDS = 30n;
/** `BoundedSpender.PullSource.Permit2`. */
const PULL_SOURCE_PERMIT2 = 1;
/** `BoundedSpender.PullSource.Erc20Allowance`. */
const PULL_SOURCE_ERC20_ALLOWANCE = 2;

// ------------------------------------------------------------------ views (wire format)

/** One call of an ACCOUNT_BATCH, in EIP-5792 `wallet_sendCalls` shape plus its plan role. */
export interface AccountCallView {
  to: Address;
  data: Hex;
  value: "0x0";
  kind: SponsoredCallKind;
}

/** Canonical Approval Plan V2 as the client sees it; the server never takes it back as input. */
export interface AccountBatchView {
  version: typeof SPONSORED_PLAN_VERSION;
  planHash: Hex;
  policyId: string;
  controller: Address;
  executionAccount: Address;
  accountFamily: AccountFamily;
  accountImplementation: Address;
  accountFactory: Address;
  /** `createAccount(controller, 0)`: the UserOperation carries it (with `accountFactory`) while the account has no code. */
  accountFactoryData: Hex;
  accountCodeHash: Hex;
  entryPoint: Address;
  /** The only paymaster the account accepts. */
  expectedPaymaster: Address;
  /** Permit2 allowance expiration the batch writes. */
  expiration: number;
  createdAt: number;
  expiresAt: number;
  calls: AccountCallView[];
  /** Whether the account had code when the plan was issued (the client re-checks before sending). */
  accountDeployed: boolean;
  /** Token balance of the execution account at issue: what the spender can pull from. */
  accountTokenBalance: string;
  /**
   * Returned once, to the plan's creator: the paymaster requests (`context.planToken`) and the
   * wallet calls-status report must carry it. Not part of the plan terms or `planHash`.
   */
  planToken: Hex;
}

export interface AuthorizationPlanView {
  id: string;
  owner: Address;
  chainId: number;
  token: Address;
  permit2: Address;
  spender: Address;
  amount: string;
  /** PERMIT2 / ERC2612: the owner signs a permit. ACCOUNT_BATCH: the owner's wallet sends `accountBatch`. */
  method: PermitPlanMethod;
  treasury: Address;
  maxPerPull: string;
  maxPerDay: string;
  permitTtlSeconds: number;
  planExpiresAt: number;
  allowance: string;
  /** ACCOUNT_BATCH only: send atomically with a paymaster; never as separate owner-paid transactions. */
  accountBatch: AccountBatchView | null;
  lifetime: {
    /** Budget frozen by an earlier activation; null when this activation sets it. */
    frozenBudget: string | null;
    /** What this activation can add on top of what was already pulled. */
    grantable: string;
  };
  /** The owner already has a live authorization (either method) for this spender and token. */
  alreadyAuthorized: boolean;
}

export interface PermitSingleView {
  details: { token: Address; amount: string; expiration: number; nonce: number };
  spender: Address;
  sigDeadline: string;
}

/** The EIP-2612 `Permit` message plus its full domain, exactly as the owner signs it. */
export interface Erc2612PermitView {
  domain: Erc2612Domain;
  owner: Address;
  spender: Address;
  value: string;
  nonce: string;
  deadline: string;
}

export type PermitPayloadView =
  | { method: "PERMIT2"; planId: string; chainId: number; permit2: Address; permit: PermitSingleView }
  | { method: "ERC2612"; planId: string; chainId: number; erc2612: Erc2612PermitView };

export type ActivationStatusView =
  | { status: "NOT_STARTED" }
  | { status: "QUEUED" }
  | { status: "SUBMITTED"; hash: Hex; confirmations?: number; requiredConfirmations: number }
  | { status: "UNKNOWN"; hash?: Hex; message?: string }
  | { status: "CONFIRMED"; hash: Hex; grantedAmount: string }
  | { status: "FAILED"; message: string; hash?: Hex };

function toPermitView(permit: PermitSingle): PermitSingleView {
  return {
    details: {
      token: permit.details.token,
      amount: permit.details.amount.toString(),
      expiration: Number(permit.details.expiration),
      nonce: Number(permit.details.nonce),
    },
    spender: permit.spender,
    sigDeadline: permit.sigDeadline.toString(),
  };
}

function payloadOf(plan: PermitPlanRecord, permit: PermitSingle): PermitPayloadView {
  return { method: "PERMIT2", planId: plan.planId, chainId: plan.chainId, permit2: plan.permit2, permit: toPermitView(permit) };
}

function erc2612ContextOf(plan: PermitPlanRecord, permit: Erc2612PlanPermit): Erc2612Context {
  if (!plan.erc2612Domain) throw new Error(`Plan ${plan.planId} has no EIP-2612 domain`);
  return {
    owner: plan.owner,
    domain: { ...plan.erc2612Domain, chainId: plan.chainId, verifyingContract: plan.token },
    nonce: permit.nonce,
    deadline: permit.deadline,
  };
}

function erc2612PayloadOf(plan: PermitPlanRecord, permit: Erc2612PlanPermit): PermitPayloadView {
  return {
    method: "ERC2612",
    planId: plan.planId,
    chainId: plan.chainId,
    erc2612: {
      domain: erc2612ContextOf(plan, permit).domain,
      owner: plan.owner,
      spender: plan.spender,
      value: plan.amount.toString(),
      nonce: permit.nonce.toString(),
      deadline: permit.deadline.toString(),
    },
  };
}

export function activationView(activation: ActivationRecord, requiredConfirmations: number): ActivationStatusView {
  const hash = activation.txHash ?? undefined;
  switch (activation.status) {
    case "NONE":
      return { status: "NOT_STARTED" };
    case "RESERVED":
      return { status: "QUEUED" };
    case "SUBMITTED":
      return hash ? { status: "SUBMITTED", hash, requiredConfirmations } : { status: "QUEUED" };
    case "UNKNOWN":
      return {
        status: "UNKNOWN",
        ...(hash ? { hash } : {}),
        ...(activation.error ? { message: activation.error } : {}),
      };
    case "CONFIRMED":
      if (!hash || activation.grantedAmount === null) throw new Error("Corrupt CONFIRMED activation");
      return { status: "CONFIRMED", hash, grantedAmount: activation.grantedAmount.toString() };
    case "FAILED":
      return { status: "FAILED", message: activation.error ?? "activation failed", ...(hash ? { hash } : {}) };
  }
}

// ------------------------------------------------------------------ helpers

async function loadPlan(deps: PermitPlanDeps, planId: string, owner?: Address): Promise<PermitPlanRecord> {
  const plan = await deps.store.get(planId);
  if (!plan) throw new PermitPlanError(404, "PLAN_NOT_FOUND", "Plan not found");
  if (owner !== undefined && !isAddressEqual(plan.owner, owner)) {
    throw new PermitPlanError(403, "PLAN_OWNER_MISMATCH", "Plan belongs to another owner");
  }
  return plan;
}

function grantableAmount(amount: bigint, spender: SpenderSnapshot): bigint {
  if (spender.lifetimeBudget === 0n) return amount;
  const room = spender.lifetimeBudget > spender.spentLifetime ? spender.lifetimeBudget - spender.spentLifetime : 0n;
  return amount < room ? amount : room;
}

function min(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}

function samePermit(a: PermitSingle, b: PermitSingle): boolean {
  return (
    isAddressEqual(a.details.token, b.details.token) &&
    a.details.amount === b.details.amount &&
    a.details.expiration === b.details.expiration &&
    a.details.nonce === b.details.nonce &&
    isAddressEqual(a.spender, b.spender) &&
    a.sigDeadline === b.sigDeadline
  );
}

function sameSignature(a: Hex, b: Hex): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function accountCallView(call: SponsoredCall): AccountCallView {
  return { to: call.to, data: call.data, value: "0x0", kind: call.kind };
}

function accountBatchView(
  plan: PermitPlanRecord,
  account: { deployed: boolean; tokenBalance: bigint },
  planToken: Hex,
): AccountBatchView {
  const terms = sponsoredTermsOf(plan);
  return {
    version: terms.version,
    planHash: computePlanHash(terms),
    policyId: terms.policyId,
    controller: terms.controller,
    executionAccount: terms.executionAccount,
    accountFamily: terms.accountFamily,
    accountImplementation: terms.accountImplementation,
    accountFactory: terms.accountFactory,
    accountFactoryData: controlledAccountFactoryData(terms.controller),
    accountCodeHash: terms.accountCodeHash,
    entryPoint: terms.entryPoint,
    expectedPaymaster: terms.expectedPaymaster,
    expiration: Number(terms.expiration),
    createdAt: Number(terms.createdAt),
    expiresAt: Number(terms.expiresAt),
    calls: terms.calls.map(accountCallView),
    accountDeployed: account.deployed,
    accountTokenBalance: account.tokenBalance.toString(),
    planToken,
  };
}

function hashPlanToken(token: string): Hex {
  return keccak256(`0x${token.slice(2).toLowerCase()}`);
}

/** Whether `token` is the plan token issued with this sponsored plan (plans issued without one never match). */
export function matchesPlanToken(sponsored: SponsoredRecord, token: unknown): boolean {
  if (sponsored.clientTokenHash === null || typeof token !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(token)) return false;
  return hashPlanToken(token) === sponsored.clientTokenHash;
}

/**
 * Owner has a live authorization for this spender and token (either method). A live Permit2
 * allowance pulls nothing once the owner withdrew the ERC-20 approve backing it.
 */
function isAlreadyAuthorized(args: {
  now: bigint;
  allowance: bigint;
  permit2Allowance: { amount: bigint; expiration: bigint };
  spender: SpenderSnapshot;
  spenderAllowance: bigint;
}): boolean {
  const { spender } = args;
  const permit2Pullable = min(args.permit2Allowance.amount, spender.remainingLifetime);
  return (
    (spender.source === "PERMIT2" &&
      args.permit2Allowance.expiration > args.now &&
      permit2Pullable > 0n &&
      args.allowance >= permit2Pullable) ||
    (spender.source === "ERC20_ALLOWANCE" &&
      spender.erc2612Expiry > args.now &&
      spender.remainingLifetime > 0n &&
      args.spenderAllowance >= spender.remainingLifetime)
  );
}

/** Refuses an owner (EOA or execution account) the spender cannot be authorized for. */
function assertGrantable(amount: bigint, spender: SpenderSnapshot): bigint {
  if (spender.tokenDisabled) {
    throw new PermitPlanError(409, "TOKEN_DISABLED", "The owner disabled this token for the spender; re-enable it first");
  }
  const grantable = grantableAmount(amount, spender);
  if (grantable === 0n) {
    throw new PermitPlanError(422, "LIFETIME_BUDGET_EXHAUSTED", "The frozen lifetime budget for this token is used up");
  }
  return grantable;
}

// ------------------------------------------------------------------ plan

/**
 * A read started ahead of the decision that needs it: its rejection is marked handled so a request
 * that never awaits it (refused earlier) does not raise an unhandled rejection; awaiting still throws.
 */
function settledLater<T>(read: Promise<T>): Promise<T> {
  read.catch(() => undefined);
  return read;
}

interface Level2Account {
  binding: Level2Binding;
  executionAccount: Address;
  deployed: boolean;
  tokenBalance: bigint;
  allowance: bigint;
  spender: SpenderSnapshot;
  grantable: bigint;
  alreadyAuthorized: boolean;
}

/**
 * The controller's Controlled4337Account and its state for `token`. The account (not the EOA) owns
 * the allowances, so every read that decides the batch is keyed by it.
 */
async function resolveLevel2Account(
  deps: PermitPlanDeps,
  sponsorship: AccountBatchSponsorship,
  args: { controller: Address; token: Address; amount: bigint; now: bigint },
): Promise<Level2Account> {
  let binding: Level2Binding;
  try {
    binding = await sponsorship.binding();
  } catch {
    throw new PermitPlanError(503, "SPONSOR_UNAVAILABLE", "The sponsored account generation could not be verified on chain");
  }
  const executionAccount = predictControlledAccount({
    factory: binding.factory,
    implementation: binding.implementation,
    controller: args.controller,
  });
  const { chain } = deps;
  const [code, tokenBalance, allowance, spender, permit2Allowance, spenderAllowance] = await Promise.all([
    chain.getCode(executionAccount),
    chain.erc20Balance(executionAccount, args.token),
    chain.erc20Allowance(executionAccount, args.token),
    chain.spenderState(executionAccount, args.token),
    chain.permit2Allowance(executionAccount, args.token),
    chain.spenderAllowance(executionAccount, args.token),
  ]);
  const grantable = assertGrantable(args.amount, spender);
  return {
    binding,
    executionAccount,
    deployed: code !== undefined && code !== "0x",
    tokenBalance,
    allowance,
    spender,
    grantable,
    alreadyAuthorized: isAlreadyAuthorized({ now: args.now, allowance, permit2Allowance, spender, spenderAllowance }),
  };
}

export async function createPermitPlan(
  deps: PermitPlanDeps,
  input: { owner: Address; token: Address; amount: bigint; wallet?: WalletCapabilities },
): Promise<AuthorizationPlanView> {
  const { terms, chain } = deps;
  const owner = getAddress(input.owner);
  const token = getAddress(input.token);
  if (!deps.isTokenSupported(token)) {
    throw new PermitPlanError(400, "TOKEN_NOT_SUPPORTED", `Token ${token} is not served by this backend`);
  }
  const amount = finitePositiveUint160(input.amount, "plan amount");

  // The ERC-2612 domain read starts with the allowance reads, so a plan costs one RPC round trip
  // instead of two; it is only awaited when the allowance turns out short.
  const domainRead = terms.erc2612Enabled ? settledLater(chain.erc2612Domain(owner, token)) : null;
  const [block, eoaAllowance, eoaSpender, permit2Allowance, spenderAllowance] = await Promise.all([
    chain.latestBlock(),
    chain.erc20Allowance(owner, token),
    chain.spenderState(owner, token),
    chain.permit2Allowance(owner, token),
    chain.spenderAllowance(owner, token),
  ]);
  const erc2612Domain = domainRead !== null && eoaAllowance < amount ? await domainRead : null;
  // Order: a signature the relayer submits from the EOA beats a sponsored UserOperation.
  const eoaMethod: PermitPlanMethod | null = eoaAllowance >= amount ? "PERMIT2" : erc2612Domain !== null ? "ERC2612" : null;
  const eoaAuthorized = isAlreadyAuthorized({
    now: block.timestamp,
    allowance: eoaAllowance,
    permit2Allowance,
    spender: eoaSpender,
    spenderAllowance,
  });

  let level2: Level2Account | null = null;
  if (eoaMethod === null && !eoaAuthorized) {
    if (terms.sponsorship === null) {
      throw new PermitPlanError(
        422,
        "NO_SPONSORED_PATH",
        "No gas-free authorization for this wallet: no EIP-2612 permit is available for this token and owner, and sponsored Controlled4337Account batches are not configured",
      );
    }
    level2 = await resolveLevel2Account(deps, terms.sponsorship, { controller: owner, token, amount, now: block.timestamp });
  }
  // An owner who is already authorized gets a plan with nothing to sign; a PERMIT2 prepare on it
  // fails with APPROVAL_REQUIRED instead of asking for an owner-paid approve.
  const method: PermitPlanMethod = level2 !== null ? "ACCOUNT_BATCH" : (eoaMethod ?? "PERMIT2");
  const spender = level2?.spender ?? eoaSpender;
  const allowance = level2?.allowance ?? eoaAllowance;
  const grantable = level2?.grantable ?? assertGrantable(amount, eoaSpender);
  const alreadyAuthorized = level2?.alreadyAuthorized ?? eoaAuthorized;

  const permitTtlSeconds =
    method === "ERC2612" ? Number(await chain.erc2612AuthorizationTtl()) : terms.permitTtlSeconds;
  const permit2Expiration = method === "ACCOUNT_BATCH" ? block.timestamp + BigInt(permitTtlSeconds) : null;
  const planId = deps.newPlanId();
  const expiresAt = block.timestamp + BigInt(terms.planTtlSeconds);

  let sponsored: SponsoredRecord | null = null;
  const planToken = level2 === null ? null : deps.newPlanToken();
  if (level2 !== null && planToken !== null) {
    if (permit2Expiration === null || terms.sponsorship === null) {
      throw new Error("ACCOUNT_BATCH selected without sponsorship");
    }
    const { binding } = level2;
    const calls = buildSponsoredCalls({
      token,
      permit2: terms.permit2,
      spender: terms.spender,
      amount,
      expiration: permit2Expiration,
      currentErc20Allowance: level2.allowance,
    });
    const issued: SponsoredPlanTerms = {
      version: SPONSORED_PLAN_VERSION,
      planId,
      policyId: terms.sponsorship.policyId,
      chainId: terms.chainId,
      controller: owner,
      executionAccount: level2.executionAccount,
      accountFamily: "ERC4337",
      accountImplementation: binding.implementation,
      accountFactory: binding.factory,
      accountCodeHash: binding.codeHash,
      entryPoint: binding.entryPoint,
      expectedPaymaster: binding.paymaster,
      token,
      permit2: terms.permit2,
      spender: terms.spender,
      amount,
      expiration: permit2Expiration,
      createdAt: block.timestamp,
      expiresAt,
      calls,
    };
    sponsored = {
      version: SPONSORED_PLAN_VERSION,
      policyId: issued.policyId,
      controller: issued.controller,
      executionAccount: issued.executionAccount,
      accountFamily: issued.accountFamily,
      accountImplementation: issued.accountImplementation,
      accountFactory: issued.accountFactory,
      accountCodeHash: issued.accountCodeHash,
      entryPoint: issued.entryPoint,
      expectedPaymaster: issued.expectedPaymaster,
      createdAt: issued.createdAt,
      calls,
      planHash: computePlanHash(issued),
      clientTokenHash: hashPlanToken(planToken),
      state: "ISSUED",
      stubCount: 0,
      userOpNonce: null,
      costWei: null,
      paymaster: null,
      userOpHash: null,
      signedUserOp: null,
      planToken: null,
      txHash: null,
      grantedAmount: null,
      actualGasCost: null,
      error: null,
    };
  }

  const plan: PermitPlanRecord = {
    planId,
    owner,
    chainId: terms.chainId,
    token,
    permit2: terms.permit2,
    spender: terms.spender,
    amount,
    method,
    permitTtlSeconds,
    permit2Expiration,
    createdBlock: block.number,
    expiresAt,
    erc2612Domain,
    permit: null,
    erc2612Permit: null,
    signature: null,
    activation: { status: "NONE", txHash: null, relayerNonce: null, grantedAmount: null, error: null },
    sponsored,
  };
  await deps.store.insert(plan);
  const accountBatch =
    level2 === null || planToken === null
      ? null
      : accountBatchView(plan, { deployed: level2.deployed, tokenBalance: level2.tokenBalance }, planToken);

  return {
    id: plan.planId,
    owner,
    chainId: plan.chainId,
    token,
    permit2: plan.permit2,
    spender: plan.spender,
    amount: amount.toString(),
    method,
    treasury: terms.treasury,
    maxPerPull: spender.maxPerPull.toString(),
    maxPerDay: spender.maxPerDay.toString(),
    permitTtlSeconds: plan.permitTtlSeconds,
    planExpiresAt: Number(plan.expiresAt),
    allowance: allowance.toString(),
    accountBatch,
    lifetime: {
      frozenBudget: spender.lifetimeBudget === 0n ? null : spender.lifetimeBudget.toString(),
      grantable: grantable.toString(),
    },
    alreadyAuthorized,
  };
}

// ------------------------------------------------------------------ permit

function noSignatureStep(plan: PermitPlanRecord): PermitPlanError {
  return new PermitPlanError(
    409,
    "NO_SIGNATURE_STEP",
    `Plan ${plan.planId} is activated by the owner's account batch, not by a signed permit`,
  );
}

/**
 * Builds and saves the permit the owner signs for the plan's method. Once an activation started,
 * only the saved one is returned.
 */
export async function preparePlanPermit(
  deps: PermitPlanDeps,
  input: { planId: string; owner: Address },
): Promise<PermitPayloadView> {
  const plan = await loadPlan(deps, input.planId, input.owner);
  switch (plan.method) {
    case "ERC2612":
      return prepareErc2612Permit(deps, plan);
    case "PERMIT2":
      return preparePermitSingle(deps, plan);
    case "ACCOUNT_BATCH":
      throw noSignatureStep(plan);
  }
}

/** PermitSingle: nonce from Permit2, expiration and sigDeadline from chain time. */
async function preparePermitSingle(deps: PermitPlanDeps, plan: PermitPlanRecord): Promise<PermitPayloadView> {
  const { chain, terms, store } = deps;
  if (plan.activation.status !== "NONE") {
    if (!plan.permit) throw new Error(`Plan ${plan.planId} started activation without a PermitSingle`);
    return payloadOf(plan, plan.permit);
  }
  const latest = await chain.latestBlock();
  if (latest.timestamp > plan.expiresAt) throw new PermitPlanError(410, "PLAN_EXPIRED", "The plan expired; start again");

  const [allowance, permit2Allowance] = await Promise.all([
    chain.erc20Allowance(plan.owner, plan.token),
    chain.permit2Allowance(plan.owner, plan.token),
  ]);
  if (allowance < plan.amount) {
    throw new PermitPlanError(409, "APPROVAL_REQUIRED", `Allowance to Permit2 is ${allowance}, below ${plan.amount}`);
  }
  if (
    plan.permit &&
    plan.permit.sigDeadline > latest.timestamp + PERMIT_REUSE_MARGIN_SECONDS &&
    plan.permit.details.nonce === permit2Allowance.nonce
  ) {
    return payloadOf(plan, plan.permit);
  }

  const permit = validatePermitSingle({
    details: {
      token: plan.token,
      amount: plan.amount,
      expiration: latest.timestamp + BigInt(plan.permitTtlSeconds),
      nonce: permit2Allowance.nonce,
    },
    spender: plan.spender,
    sigDeadline: latest.timestamp + BigInt(terms.sigDeadlineSeconds),
  });
  if (await store.savePermit(plan.planId, permit, plan.permit?.sigDeadline ?? null)) {
    return payloadOf(plan, permit);
  }
  // Lost a race with another prepare (or an activation began): hand out what was saved.
  const current = await loadPlan(deps, plan.planId);
  if (!current.permit) throw new Error(`Plan ${plan.planId} has no PermitSingle after a concurrent save`);
  return payloadOf(current, current.permit);
}

/** EIP-2612 permit to the spender for exactly the plan amount: nonce from the token, deadline from chain time. */
async function prepareErc2612Permit(deps: PermitPlanDeps, plan: PermitPlanRecord): Promise<PermitPayloadView> {
  const { chain, terms, store } = deps;
  if (plan.activation.status !== "NONE") {
    if (!plan.erc2612Permit) throw new Error(`Plan ${plan.planId} started activation without an EIP-2612 permit`);
    return erc2612PayloadOf(plan, plan.erc2612Permit);
  }
  const latest = await chain.latestBlock();
  if (latest.timestamp > plan.expiresAt) throw new PermitPlanError(410, "PLAN_EXPIRED", "The plan expired; start again");

  const nonce = await chain.erc2612Nonce(plan.owner, plan.token);
  const saved = plan.erc2612Permit;
  if (saved && saved.deadline > latest.timestamp + PERMIT_REUSE_MARGIN_SECONDS && saved.nonce === nonce) {
    return erc2612PayloadOf(plan, saved);
  }

  const permit: Erc2612PlanPermit = { nonce, deadline: latest.timestamp + BigInt(terms.sigDeadlineSeconds) };
  if (await store.saveErc2612Permit(plan.planId, permit, saved?.deadline ?? null)) {
    return erc2612PayloadOf(plan, permit);
  }
  const current = await loadPlan(deps, plan.planId);
  if (!current.erc2612Permit) throw new Error(`Plan ${plan.planId} has no EIP-2612 permit after a concurrent save`);
  return erc2612PayloadOf(current, current.erc2612Permit);
}

// ------------------------------------------------------------------ activation

type Broadcast = () => Promise<BroadcastOutcome>;

/**
 * Verifies the owner's signature over the saved permit, rechecks its preconditions on chain,
 * reserves the plan and broadcasts once. Repeated calls return the recorded state.
 */
export async function activatePermitPlan(
  deps: PermitPlanDeps,
  input: { planId: string; owner: Address; signature: Hex },
): Promise<ActivationStatusView> {
  const { store, terms } = deps;
  const plan = await loadPlan(deps, input.planId, input.owner);
  if (plan.method === "ACCOUNT_BATCH") throw noSignatureStep(plan);
  if (plan.activation.status !== "NONE") {
    if (plan.signature && !sameSignature(plan.signature, input.signature)) {
      throw new PermitPlanError(409, "SIGNATURE_MISMATCH", "This plan is already activating with another signature");
    }
    return activationView(plan.activation, terms.confirmations);
  }
  const broadcast =
    plan.method === "ERC2612"
      ? await checkErc2612Activation(deps, plan, input.signature)
      : await checkPermitSingleActivation(deps, plan, input.signature);

  const reserved = await store.reserveActivation(plan.planId, input.signature);
  if (reserved === "OWNER_BUSY") {
    throw new PermitPlanError(409, "ACTIVATION_IN_PROGRESS", "Another activation for this owner and token is in flight");
  }
  if (reserved === "ALREADY_STARTED") {
    const current = await loadPlan(deps, plan.planId);
    if (current.signature && !sameSignature(current.signature, input.signature)) {
      throw new PermitPlanError(409, "SIGNATURE_MISMATCH", "This plan is already activating with another signature");
    }
    return activationView(current.activation, terms.confirmations);
  }

  let outcome: BroadcastOutcome;
  try {
    outcome = await broadcast();
  } catch (error) {
    outcome = { kind: "uncertain", error: error instanceof Error ? error.message : String(error) };
  }
  const patch: ActivationPatch =
    outcome.kind === "submitted"
      ? { status: "SUBMITTED", txHash: outcome.hash, relayerNonce: outcome.nonce }
      : outcome.kind === "rejected"
        ? { status: "FAILED", error: `Activation simulation failed: ${outcome.error}` }
        : {
            status: "UNKNOWN",
            error: outcome.error,
            ...(outcome.hash ? { txHash: outcome.hash } : {}),
            ...(outcome.nonce !== undefined ? { relayerNonce: outcome.nonce } : {}),
          };
  await store.updateActivation(plan.planId, patch);
  return activationView((await loadPlan(deps, plan.planId)).activation, terms.confirmations);
}

async function checkPermitSingleActivation(
  deps: PermitPlanDeps,
  plan: PermitPlanRecord,
  signature: Hex,
): Promise<Broadcast> {
  const { chain } = deps;
  const permit = plan.permit;
  if (!permit) throw new PermitPlanError(409, "PERMIT_NOT_PREPARED", "Prepare the PermitSingle first");
  if (!(await chain.verifyPermitSignature(plan.owner, permit, signature))) {
    throw new PermitPlanError(401, "INVALID_SIGNATURE", "Signature is not the owner's signature over the saved PermitSingle");
  }

  const [latest, allowance, permit2Allowance, spender] = await Promise.all([
    chain.latestBlock(),
    chain.erc20Allowance(plan.owner, plan.token),
    chain.permit2Allowance(plan.owner, plan.token),
    chain.spenderState(plan.owner, plan.token),
  ]);
  if (permit.sigDeadline <= latest.timestamp + SUBMIT_MARGIN_SECONDS) {
    throw new PermitPlanError(409, "PERMIT_EXPIRED", "The PermitSingle signing window closed; prepare a new one");
  }
  if (permit2Allowance.nonce !== permit.details.nonce) {
    throw new PermitPlanError(409, "PERMIT_NONCE_CHANGED", "The Permit2 nonce moved since the PermitSingle was built");
  }
  if (allowance < plan.amount) {
    throw new PermitPlanError(409, "APPROVAL_REQUIRED", `Allowance to Permit2 is ${allowance}, below ${plan.amount}`);
  }
  if (spender.tokenDisabled) {
    throw new PermitPlanError(409, "TOKEN_DISABLED", "The owner disabled this token for the spender");
  }
  return () => deps.submitActivation(plan.owner, permit, signature);
}

async function checkErc2612Activation(deps: PermitPlanDeps, plan: PermitPlanRecord, signature: Hex): Promise<Broadcast> {
  const { chain } = deps;
  const permit = plan.erc2612Permit;
  if (!permit) throw new PermitPlanError(409, "PERMIT_NOT_PREPARED", "Prepare the EIP-2612 permit first");
  let valid: boolean;
  try {
    valid = await verifyErc2612PermitSignature(erc2612ContextOf(plan, permit), plan.spender, plan.amount, signature);
  } catch {
    valid = false;
  }
  if (!valid) {
    throw new PermitPlanError(401, "INVALID_SIGNATURE", "Signature is not the owner's signature over the saved EIP-2612 permit");
  }

  const [latest, nonce, spender] = await Promise.all([
    chain.latestBlock(),
    chain.erc2612Nonce(plan.owner, plan.token),
    chain.spenderState(plan.owner, plan.token),
  ]);
  if (permit.deadline <= latest.timestamp + SUBMIT_MARGIN_SECONDS) {
    throw new PermitPlanError(409, "PERMIT_EXPIRED", "The EIP-2612 permit signing window closed; prepare a new one");
  }
  if (nonce !== permit.nonce) {
    throw new PermitPlanError(409, "PERMIT_NONCE_CHANGED", "The token's EIP-2612 nonce moved since the permit was built");
  }
  if (spender.tokenDisabled) {
    throw new PermitPlanError(409, "TOKEN_DISABLED", "The owner disabled this token for the spender");
  }

  // Plans that already attached Executor sponsorship never fall back to the relayer — even when the
  // switch is off. Only brand-new plans honour SPONSOR_ERC2612_EXECUTOR_ENABLED.
  const alreadySponsored = plan.sponsored !== null;
  const runtime = sponsoredErc2612RuntimeFor(deps.sponsoredErc2612, alreadySponsored);

  if (alreadySponsored) {
    if (runtime === null) {
      throw new PermitPlanError(
        503,
        "SPONSOR_ERC2612_UNAVAILABLE",
        "This plan is already bound to the project Executor; restore Executor keys to resume (cannot switch to the relayer)",
      );
    }
    await assertExecutorRuntime(deps, runtime, plan.spender);
    const sponsored = plan.sponsored!;
    if (sponsored.signedUserOp === null && sponsored.userOpHash === null && sponsored.planToken === null) {
      throw new PermitPlanError(
        503,
        "SPONSOR_ERC2612_UNAVAILABLE",
        "In-flight Executor plan is missing its plan token; cannot resume paymaster requests",
      );
    }
    const refreshed = await loadPlan(deps, plan.planId);
    return () =>
      deps.submitSponsoredErc2612Activation({
        plan: refreshed,
        signature,
        ...(sponsored.planToken !== null ? { planToken: sponsored.planToken } : {}),
      });
  }

  if (deps.sponsoredErc2612.enabled === false && deps.sponsoredErc2612.warning !== null) {
    throw new PermitPlanError(503, "SPONSOR_ERC2612_UNAVAILABLE", deps.sponsoredErc2612.warning);
  }

  if (runtime !== null && deps.sponsoredErc2612.enabled === true) {
    if (deps.terms.sponsorship === null) {
      throw new PermitPlanError(503, "SPONSOR_ERC2612_UNAVAILABLE", "Level 2 sponsorship is not configured");
    }
    const binding = await deps.terms.sponsorship.binding();
    await assertExecutorRuntime(deps, runtime, plan.spender);
    const call = buildActivateErc2612SponsoredCall({
      spender: plan.spender,
      owner: plan.owner,
      token: plan.token,
      value: plan.amount,
      deadline: permit.deadline,
      signature,
    });
    const authorizationExpiration = latest.timestamp + BigInt(plan.permitTtlSeconds);
    const planToken = deps.newPlanToken();
    const controller = getAddress(privateKeyToAccount(runtime.executorControllerKey).address);
    const issued: SponsoredPlanTerms = {
      version: SPONSORED_PLAN_VERSION,
      planId: plan.planId,
      policyId: runtime.policyId,
      chainId: plan.chainId,
      controller,
      executionAccount: runtime.executor,
      accountFamily: "ERC4337",
      accountImplementation: binding.implementation,
      accountFactory: binding.factory,
      accountCodeHash: binding.codeHash,
      entryPoint: binding.entryPoint,
      expectedPaymaster: binding.paymaster,
      token: plan.token,
      permit2: plan.permit2,
      spender: plan.spender,
      amount: plan.amount,
      expiration: authorizationExpiration,
      createdAt: latest.timestamp,
      expiresAt: plan.expiresAt,
      calls: [call],
    };
    const sponsored: SponsoredRecord = {
      version: SPONSORED_PLAN_VERSION,
      policyId: issued.policyId,
      controller: issued.controller,
      executionAccount: issued.executionAccount,
      accountFamily: "ERC4337",
      accountImplementation: issued.accountImplementation,
      accountFactory: issued.accountFactory,
      accountCodeHash: issued.accountCodeHash,
      entryPoint: issued.entryPoint,
      expectedPaymaster: issued.expectedPaymaster,
      createdAt: issued.createdAt,
      calls: [call],
      planHash: computePlanHash(issued),
      clientTokenHash: hashPlanToken(planToken),
      state: "ISSUED",
      stubCount: 0,
      userOpNonce: null,
      costWei: null,
      paymaster: null,
      userOpHash: null,
      signedUserOp: null,
      planToken,
      txHash: null,
      grantedAmount: null,
      actualGasCost: null,
      error: null,
    };
    if (!(await deps.store.attachErc2612Sponsorship(plan.planId, sponsored, authorizationExpiration, planToken))) {
      throw new PermitPlanError(409, "ACTIVATION_IN_PROGRESS", "Could not attach sponsored activation terms");
    }
    const refreshed = await loadPlan(deps, plan.planId);
    return () => deps.submitSponsoredErc2612Activation({ plan: refreshed, signature, planToken });
  }

  return () =>
    deps.submitErc2612Activation({
      token: plan.token,
      owner: plan.owner,
      value: plan.amount,
      deadline: permit.deadline,
      signature,
    });
}

async function assertExecutorRuntime(
  deps: PermitPlanDeps,
  runtime: SponsoredErc2612Runtime,
  spender: Address,
): Promise<void> {
  if (deps.terms.sponsorship === null) {
    throw new PermitPlanError(503, "SPONSOR_ERC2612_UNAVAILABLE", "Level 2 sponsorship is not configured");
  }
  const binding = await deps.terms.sponsorship.binding();
  try {
    await assertExecutorReady({
      settings: { enabled: true, ...runtime },
      binding,
      spender,
      reads: {
        getCode: (account) => deps.chain.getCode(account),
        accountController: (account) => deps.chain.accountController(account),
        isOperator: (spenderAddr, account) => deps.chain.isSpenderOperator(spenderAddr, account),
      },
    });
  } catch (error) {
    if (error instanceof SponsoredErc2612Refusal) {
      const code =
        error.code === "EXECUTOR_NOT_OPERATOR"
          ? "EXECUTOR_NOT_OPERATOR"
          : error.code === "EXECUTOR_ADDRESS_MISMATCH"
            ? "EXECUTOR_ADDRESS_MISMATCH"
            : "SPONSOR_ERC2612_UNAVAILABLE";
      throw new PermitPlanError(503, code, error.message);
    }
    throw error;
  }
}

/** `granted` from the plan's AuthorizationActivated event in `receipt`, or null when there is none. */
function grantedFromReceipt(
  plan: PermitPlanRecord,
  receipt: ChainReceipt,
  expected: { source: number; signedAmount: bigint; expiration?: bigint },
): bigint | null {
  let granted: bigint | null = null;
  for (const log of receipt.logs) {
    if (!isAddressEqual(log.address, plan.spender)) continue;
    try {
      const event = decodeEventLog({ abi: boundedSpenderAbi, eventName: "AuthorizationActivated", topics: log.topics, data: log.data });
      if (
        isAddressEqual(event.args.owner, plan.owner) &&
        isAddressEqual(event.args.token, plan.token) &&
        event.args.source === expected.source &&
        event.args.signedAmount === expected.signedAmount &&
        (expected.expiration === undefined || BigInt(event.args.expiration) === expected.expiration)
      ) {
        granted = event.args.grantedAmount;
      }
    } catch {
      // Not an AuthorizationActivated log.
    }
  }
  return granted;
}

/** Why the mined activation does not leave the planned authorization; granted amount when it does. */
async function verifyActivation(
  deps: PermitPlanDeps,
  plan: PermitPlanRecord,
  permit: PermitSingle,
  tx: ChainTransaction,
  receipt: ChainReceipt,
): Promise<{ granted: bigint } | { mismatch: string }> {
  const { chain } = deps;
  if (tx.to === null || !isAddressEqual(tx.to, plan.spender)) return { mismatch: "activation was not sent to the spender" };
  let call;
  try {
    call = decodeFunctionData({ abi: boundedSpenderAbi, data: tx.input });
  } catch {
    return { mismatch: "activation calldata is not a BoundedSpender call" };
  }
  if (call.functionName !== "activatePermitSingle") return { mismatch: `activation called ${call.functionName}` };
  const [callOwner, callPermit, callSignature] = call.args;
  const minedPermit: PermitSingle = {
    details: {
      token: callPermit.details.token,
      amount: callPermit.details.amount,
      expiration: BigInt(callPermit.details.expiration),
      nonce: BigInt(callPermit.details.nonce),
    },
    spender: callPermit.spender,
    sigDeadline: callPermit.sigDeadline,
  };
  if (!isAddressEqual(callOwner, plan.owner) || !samePermit(minedPermit, permit)) {
    return { mismatch: "activation carried another owner or PermitSingle than the plan" };
  }
  if (plan.signature && !sameSignature(callSignature, plan.signature)) {
    return { mismatch: "activation carried another signature than the owner's" };
  }

  const granted = grantedFromReceipt(plan, receipt, {
    source: PULL_SOURCE_PERMIT2,
    signedAmount: permit.details.amount,
    expiration: permit.details.expiration,
  });
  if (granted === null || granted === 0n) return { mismatch: "no AuthorizationActivated event for the plan" };

  const [spender, permit2Allowance, allowance] = await Promise.all([
    chain.spenderState(plan.owner, plan.token),
    chain.permit2Allowance(plan.owner, plan.token),
    chain.erc20Allowance(plan.owner, plan.token),
  ]);
  if (spender.source !== "PERMIT2") return { mismatch: `spender pull source is ${spender.source}, not PERMIT2` };
  if (spender.tokenDisabled) return { mismatch: "the token is disabled for the spender" };
  if (permit2Allowance.expiration !== permit.details.expiration || permit2Allowance.nonce <= permit.details.nonce) {
    return { mismatch: "Permit2 allowance to the spender is not the signed one" };
  }
  if (allowance < min(permit2Allowance.amount, spender.remainingLifetime)) {
    return { mismatch: `ERC-20 allowance to Permit2 (${allowance}) no longer covers the authorization` };
  }
  return { granted };
}

/**
 * Relayer path: the mined tx must call `spender.activateErc2612Permit` directly.
 * Sponsored Executor path: the mined tx is EntryPoint.`handleOps` — the Executor runs that call
 * inside the UserOperation (`verifyExecutedUserOperation` + the same post-conditions).
 */
async function verifyErc2612Activation(
  deps: PermitPlanDeps,
  plan: PermitPlanRecord,
  permit: Erc2612PlanPermit,
  tx: ChainTransaction,
  receipt: ChainReceipt,
  now: bigint,
): Promise<{ granted: bigint } | { mismatch: string }> {
  if (plan.sponsored !== null) {
    return verifySponsoredErc2612Activation(deps, plan, tx, receipt, now);
  }
  return verifyRelayedErc2612Activation(deps, plan, permit, tx, receipt, now);
}

async function verifyRelayedErc2612Activation(
  deps: PermitPlanDeps,
  plan: PermitPlanRecord,
  permit: Erc2612PlanPermit,
  tx: ChainTransaction,
  receipt: ChainReceipt,
  now: bigint,
): Promise<{ granted: bigint } | { mismatch: string }> {
  if (tx.to === null || !isAddressEqual(tx.to, plan.spender)) return { mismatch: "activation was not sent to the spender" };
  let call;
  try {
    call = decodeFunctionData({ abi: boundedSpenderAbi, data: tx.input });
  } catch {
    return { mismatch: "activation calldata is not a BoundedSpender call" };
  }
  if (call.functionName !== "activateErc2612Permit") return { mismatch: `activation called ${call.functionName}` };
  const [callOwner, callToken, callValue, callDeadline, callV, callR, callS] = call.args;
  if (
    !isAddressEqual(callOwner, plan.owner) ||
    !isAddressEqual(callToken, plan.token) ||
    callValue !== plan.amount ||
    callDeadline !== permit.deadline
  ) {
    return { mismatch: "activation carried another owner, token, value or deadline than the plan" };
  }
  if (plan.signature) {
    let signed;
    try {
      signed = parseSignature(plan.signature);
    } catch {
      return { mismatch: "the saved signature is not an ECDSA signature" };
    }
    const signedV = signed.v ?? BigInt(signed.yParity + 27);
    if (BigInt(callV) !== signedV || !sameSignature(callR, signed.r) || !sameSignature(callS, signed.s)) {
      return { mismatch: "activation carried another signature than the owner's" };
    }
  }
  return verifyErc2612PostConditions(deps, plan, receipt, now);
}

async function verifySponsoredErc2612Activation(
  deps: PermitPlanDeps,
  plan: PermitPlanRecord,
  tx: ChainTransaction,
  receipt: ChainReceipt,
  now: bigint,
): Promise<{ granted: bigint } | { mismatch: string }> {
  const sponsored = plan.sponsored;
  if (sponsored === null) return { mismatch: "plan is missing sponsored V2 terms" };
  let terms: SponsoredPlanTerms;
  try {
    terms = sponsoredTermsOf(plan);
  } catch {
    return { mismatch: "plan is missing sponsored V2 terms" };
  }

  if (sponsored.userOpHash !== null && sponsored.userOpNonce !== null) {
    const executed = verifyExecutedUserOperation(tx, {
      chainId: terms.chainId,
      entryPoint: terms.entryPoint,
      sender: terms.executionAccount,
      nonce: sponsored.userOpNonce,
      userOpHash: sponsored.userOpHash,
      controller: terms.controller,
      factory: terms.accountFactory,
      paymaster: terms.expectedPaymaster,
      calls: terms.calls,
    });
    if ("mismatch" in executed) return executed;
  } else if (tx.to === null || !isAddressEqual(tx.to, terms.entryPoint)) {
    return { mismatch: "activation was not sent through the plan's EntryPoint" };
  }

  return verifyErc2612PostConditions(deps, plan, receipt, now);
}

/** AuthorizationActivated + spender/allowance readback for the EOA owner (relayer or Executor). */
async function verifyErc2612PostConditions(
  deps: PermitPlanDeps,
  plan: PermitPlanRecord,
  receipt: ChainReceipt,
  now: bigint,
): Promise<{ granted: bigint } | { mismatch: string }> {
  const { chain } = deps;
  const granted = grantedFromReceipt(plan, receipt, { source: PULL_SOURCE_ERC20_ALLOWANCE, signedAmount: plan.amount });
  if (granted === null || granted === 0n) return { mismatch: "no AuthorizationActivated event for the plan" };

  const [spender, allowance] = await Promise.all([
    chain.spenderState(plan.owner, plan.token),
    chain.spenderAllowance(plan.owner, plan.token),
  ]);
  if (spender.source !== "ERC20_ALLOWANCE") {
    return { mismatch: `spender pull source is ${spender.source}, not ERC20_ALLOWANCE` };
  }
  if (spender.tokenDisabled) return { mismatch: "the token is disabled for the spender" };
  if (spender.erc2612Expiry <= now) return { mismatch: "the EIP-2612 authorization already expired" };
  if (allowance < spender.remainingLifetime) {
    return { mismatch: `ERC-20 allowance to the spender (${allowance}) no longer covers the authorization` };
  }
  return { granted };
}

/** Charge the sponsor budget once a sponsored ERC-2612 activation is CONFIRMED. */
async function settleSponsoredErc2612Budget(
  deps: PermitPlanDeps,
  plan: PermitPlanRecord,
  txHash: Hex,
  granted: bigint,
): Promise<void> {
  if (plan.sponsored === null) return;
  const { chain, ledger } = deps;
  const terms = sponsoredTermsOf(plan);
  let actualWei = 0n;
  if (plan.sponsored.userOpNonce !== null) {
    const event = await chain.findUserOperationEvent({
      entryPoint: terms.entryPoint,
      sender: terms.executionAccount,
      nonce: plan.sponsored.userOpNonce,
      fromBlock: plan.createdBlock,
    });
    if (event !== null) actualWei = event.actualGasCost;
  }
  await ledger.transition(plan.planId, ["PAYMASTER_DATA_ISSUED", "SUBMITTED"], "CONFIRMED", { txHash });
  await ledger.transition(plan.planId, ["CONFIRMED"], "ONCHAIN_VERIFIED", { grantedAmount: granted });
  await ledger.settle(plan.planId, {
    actualWei,
    from: ["ONCHAIN_VERIFIED"],
    to: "CONSUMED",
    patch: { txHash, grantedAmount: granted, actualGasCost: actualWei },
  });
}

type SignedPermit =
  | { method: "PERMIT2"; permit: PermitSingle; deadline: bigint }
  | { method: "ERC2612"; permit: Erc2612PlanPermit; deadline: bigint };

function signedPermitOf(plan: PermitPlanRecord): SignedPermit | null {
  switch (plan.method) {
    case "ERC2612":
      return plan.erc2612Permit
        ? { method: "ERC2612", permit: plan.erc2612Permit, deadline: plan.erc2612Permit.deadline }
        : null;
    case "PERMIT2":
      return plan.permit ? { method: "PERMIT2", permit: plan.permit, deadline: plan.permit.sigDeadline } : null;
    case "ACCOUNT_BATCH":
      return null;
  }
}

/** Sponsor states from which the UserOperation may still land on chain. */
const IN_FLIGHT_STATES: readonly SponsorState[] = ["PAYMASTER_DATA_ISSUED", "SUBMITTED", "CONFIRMED", "ONCHAIN_VERIFIED"];
/** Sponsor states that end a plan without an authorization. */
const FAILED_STATES: readonly SponsorState[] = [
  "EXPIRED",
  "FAILED",
  "REVERTED",
  "SECURITY_FAILURE",
  "VERIFICATION_FAILED",
  "RELEASED",
];
/** Every state but the terminal ones. */
const OPEN_STATES: readonly SponsorState[] = [
  "ISSUED",
  "STUB_VALIDATED",
  "RESERVED",
  "PAYMASTER_DATA_ISSUED",
  "SUBMITTED",
  "CONFIRMED",
  "ONCHAIN_VERIFIED",
];

function sponsoredFailure(sponsored: SponsoredRecord): ActivationStatusView {
  return {
    status: "FAILED",
    message: `${sponsored.state}${sponsored.error ? `: ${sponsored.error}` : ""}`,
    ...(sponsored.txHash ? { hash: sponsored.txHash } : {}),
  };
}

/**
 * Evidence that makes a sponsored plan ACTIVE, keyed by the execution account (the address that owns
 * the allowances, never the controller):
 * - the bundle transaction itself executed exactly the plan's operation, paid by our paymaster
 *   (`verifyExecutedUserOperation`);
 * - the same receipt's `AuthorizationActivated(executionAccount, token, PERMIT2, amount, expiration)`;
 * - at the UserOperation's block: the account's code is the plan's generation and its controller the
 *   plan's controller, ERC-20 allowance to Permit2 exactly the amount, Permit2 allowance to the
 *   spender exactly the plan's amount and expiration, spender source PERMIT2 and not disabled, a
 *   frozen lifetime budget with room for the grant.
 */
async function verifySponsoredActivation(
  deps: PermitPlanDeps,
  plan: PermitPlanRecord,
  terms: SponsoredPlanTerms,
  event: UserOperationEventView,
  receipt: ChainReceipt,
): Promise<{ granted: bigint } | { mismatch: string }> {
  const { chain } = deps;
  const account = terms.executionAccount;
  const tx = await chain.getTransaction(event.txHash);
  if (tx === null) return { mismatch: "the bundle transaction is not available" };
  const executed = verifyExecutedUserOperation(tx, {
    chainId: terms.chainId,
    entryPoint: terms.entryPoint,
    sender: account,
    nonce: event.nonce,
    userOpHash: event.userOpHash,
    controller: terms.controller,
    factory: terms.accountFactory,
    paymaster: terms.expectedPaymaster,
    calls: terms.calls,
  });
  if ("mismatch" in executed) return executed;

  const granted = grantedFromReceipt({ ...plan, owner: account }, receipt, {
    source: PULL_SOURCE_PERMIT2,
    signedAmount: terms.amount,
    expiration: terms.expiration,
  });
  if (granted === null || granted === 0n) {
    return { mismatch: "no AuthorizationActivated(executionAccount, token, PERMIT2, amount, expiration) in the receipt" };
  }
  const block = receipt.blockNumber;
  const [code, controller, allowance, permit2Allowance, spender] = await Promise.all([
    chain.getCode(account, block),
    chain.accountController(account, block),
    chain.erc20Allowance(account, terms.token, block),
    chain.permit2Allowance(account, terms.token, block),
    chain.spenderState(account, terms.token, block),
  ]);
  if (code === undefined || code === "0x" || keccak256(code) !== terms.accountCodeHash) {
    return { mismatch: "the execution account's code is not the plan's Controlled4337Account generation" };
  }
  if (!isAddressEqual(controller, terms.controller)) return { mismatch: "the execution account's controller is not the plan's" };
  if (allowance !== terms.amount) return { mismatch: `ERC-20 allowance to Permit2 is ${allowance}, not exactly ${terms.amount}` };
  if (permit2Allowance.amount !== terms.amount || permit2Allowance.expiration !== terms.expiration) {
    return { mismatch: "Permit2 allowance to the spender is not the plan's amount and expiration" };
  }
  if (spender.source !== "PERMIT2") return { mismatch: `spender pull source is ${spender.source}, not PERMIT2` };
  if (spender.tokenDisabled) return { mismatch: "the token is disabled for the spender" };
  if (spender.lifetimeBudget === 0n || spender.remainingLifetime < granted) {
    return { mismatch: "the spender's lifetime budget does not cover the grant" };
  }
  return { granted };
}

/**
 * ACCOUNT_BATCH (plan V2) status. The wallet broadcasts, so evidence is the EntryPoint's
 * `UserOperationEvent` for the execution account and the nonce the paymaster was asked to sign for.
 * Settles the sponsor budget with the gas actually charged. Never releases a reservation just
 * because the account nonce moved: only an event for that nonce paid by another paymaster, or for
 * another operation than the one recorded with the final paymaster data, proves this plan's
 * UserOperation can no longer land.
 */
async function readSponsoredStatus(deps: PermitPlanDeps, plan: PermitPlanRecord): Promise<ActivationStatusView> {
  const { chain, ledger, terms: planTerms } = deps;
  const sponsored = plan.sponsored;
  if (sponsored === null) {
    throw new PermitPlanError(410, "PLAN_EXPIRED", "This account-batch plan predates sponsored plans V2; start again");
  }
  const reload = async (): Promise<ActivationStatusView> => readActivationStatus(deps, plan.planId);
  const terms = sponsoredTermsOf(plan);
  if (computePlanHash(terms) !== sponsored.planHash) {
    // Stored terms no longer hash to what was issued: never treat this plan as authorized.
    if (await ledger.release(plan.planId, { from: OPEN_STATES, to: "SECURITY_FAILURE", error: "PLAN_HASH_MISMATCH" })) {
      return reload();
    }
    await ledger.transition(plan.planId, OPEN_STATES, "SECURITY_FAILURE", { error: "PLAN_HASH_MISMATCH" });
    return { status: "FAILED", message: "SECURITY_FAILURE: PLAN_HASH_MISMATCH" };
  }

  switch (sponsored.state) {
    case "CONSUMED":
      if (sponsored.txHash === null || sponsored.grantedAmount === null) throw new Error("Corrupt CONSUMED plan");
      return { status: "CONFIRMED", hash: sponsored.txHash, grantedAmount: sponsored.grantedAmount.toString() };
    case "ISSUED":
    case "STUB_VALIDATED": {
      const latest = await chain.latestBlock();
      if (latest.timestamp > plan.expiresAt) {
        await ledger.transition(plan.planId, ["ISSUED", "STUB_VALIDATED"], "EXPIRED", { error: "plan expired unused" });
        return reload();
      }
      return { status: "NOT_STARTED" };
    }
    case "RESERVED":
      return { status: "QUEUED" };
    default:
      if (FAILED_STATES.includes(sponsored.state) || !IN_FLIGHT_STATES.includes(sponsored.state)) {
        return sponsoredFailure(sponsored);
      }
  }

  if (sponsored.userOpNonce === null || sponsored.paymaster === null) {
    throw new Error(`Plan ${plan.planId} is ${sponsored.state} without a UserOperation nonce or paymaster`);
  }
  const event = await chain.findUserOperationEvent({
    entryPoint: terms.entryPoint,
    sender: terms.executionAccount,
    nonce: sponsored.userOpNonce,
    fromBlock: plan.createdBlock,
  });
  if (event === null) {
    return sponsored.txHash
      ? { status: "SUBMITTED", hash: sponsored.txHash, requiredConfirmations: planTerms.confirmations }
      : { status: "QUEUED" };
  }
  if (!isAddressEqual(event.paymaster, terms.expectedPaymaster) || !isAddressEqual(event.paymaster, sponsored.paymaster)) {
    // The account refuses any other paymaster, so this is never a benign race: nothing of ours was
    // charged (the reservation is given back) and the plan is never made ACTIVE.
    await ledger.release(plan.planId, {
      from: IN_FLIGHT_STATES,
      to: "SECURITY_FAILURE",
      error: `UserOperation nonce ${sponsored.userOpNonce} was used by an operation paid by ${event.paymaster}`,
    });
    return reload();
  }
  if (sponsored.userOpHash !== null && event.userOpHash.toLowerCase() !== sponsored.userOpHash.toLowerCase()) {
    // Our paymaster also signed another plan's operation for this nonce after this one was abandoned:
    // this plan's operation can never land, and that plan settles the gas.
    await ledger.release(plan.planId, {
      from: IN_FLIGHT_STATES,
      to: "RELEASED",
      error: `UserOperation nonce ${sponsored.userOpNonce} was used by another sponsored operation ${event.userOpHash}`,
    });
    return reload();
  }
  if (!event.success) {
    await ledger.settle(plan.planId, {
      actualWei: event.actualGasCost,
      from: IN_FLIGHT_STATES,
      to: "REVERTED",
      patch: { txHash: event.txHash, actualGasCost: event.actualGasCost, error: "the UserOperation reverted" },
    });
    return reload();
  }

  const [latest, receipt] = await Promise.all([chain.latestBlock(), chain.getReceipt(event.txHash)]);
  if (receipt === null) {
    await ledger.transition(plan.planId, ["PAYMASTER_DATA_ISSUED"], "SUBMITTED", { txHash: event.txHash });
    return { status: "SUBMITTED", hash: event.txHash, requiredConfirmations: planTerms.confirmations };
  }
  const confirmations = Number(latest.number - receipt.blockNumber + 1n);
  if (confirmations < planTerms.confirmations) {
    await ledger.transition(plan.planId, ["PAYMASTER_DATA_ISSUED"], "SUBMITTED", { txHash: event.txHash });
    return { status: "SUBMITTED", hash: event.txHash, confirmations, requiredConfirmations: planTerms.confirmations };
  }
  await ledger.transition(plan.planId, ["PAYMASTER_DATA_ISSUED", "SUBMITTED"], "CONFIRMED", { txHash: event.txHash });

  const verified = await verifySponsoredActivation(deps, plan, terms, event, receipt);
  if ("mismatch" in verified) {
    await ledger.settle(plan.planId, {
      actualWei: event.actualGasCost,
      from: IN_FLIGHT_STATES,
      to: "VERIFICATION_FAILED",
      patch: { txHash: event.txHash, actualGasCost: event.actualGasCost, error: verified.mismatch },
    });
    return reload();
  }
  await ledger.transition(plan.planId, ["CONFIRMED"], "ONCHAIN_VERIFIED", { grantedAmount: verified.granted });
  await ledger.settle(plan.planId, {
    actualWei: event.actualGasCost,
    from: ["ONCHAIN_VERIFIED"],
    to: "CONSUMED",
    patch: { txHash: event.txHash, grantedAmount: verified.granted, actualGasCost: event.actualGasCost },
  });
  return reload();
}

/** What the wallet's EIP-5792 `wallet_getCallsStatus` reported for the plan's batch. */
export interface WalletCallsReport {
  status: number;
  atomic: boolean | null;
  receipts: readonly { status: "0x0" | "0x1"; transactionHash: Hex }[];
}

/**
 * Records the wallet's own report. 600 (partial execution) or a completed batch the wallet says was
 * not atomic is a SECURITY_FAILURE: the plan is never made ACTIVE, whatever the chain shows later.
 * Anything else is only a hint; ACTIVE is decided by `readActivationStatus` from chain evidence.
 */
export async function reportWalletCallsStatus(
  deps: PermitPlanDeps,
  input: { planId: string; owner: Address; planToken: string; report: WalletCallsReport },
): Promise<ActivationStatusView> {
  const plan = await loadPlan(deps, input.planId, input.owner);
  if (plan.method !== "ACCOUNT_BATCH" || plan.sponsored === null) {
    throw new PermitPlanError(409, "NO_SIGNATURE_STEP", `Plan ${plan.planId} is not a sponsored account batch`);
  }
  if (!matchesPlanToken(plan.sponsored, input.planToken)) {
    throw new PermitPlanError(403, "PLAN_TOKEN_MISMATCH", "Only the plan's creator may report its wallet status");
  }
  const { report } = input;
  const completed = report.status >= 200 && report.status < 300;
  const insecure = report.status === 600 || (completed && report.atomic !== true);
  if (insecure) {
    const error = report.status === 600 ? "WALLET_PARTIAL_EXECUTION" : "WALLET_REPORTED_NON_ATOMIC";
    // The reservation stays open: if the operation landed, recovery settles the real gas cost.
    await deps.ledger.transition(plan.planId, OPEN_STATES, "SECURITY_FAILURE", { error });
  }
  return readActivationStatus(deps, plan.planId);
}

/** The signed nonce is used up: Permit2's for a PermitSingle, the token's for an EIP-2612 permit. */
async function signedNonceConsumed(chain: PermitPlanChain, plan: PermitPlanRecord, signed: SignedPermit): Promise<boolean> {
  if (signed.method === "ERC2612") return (await chain.erc2612Nonce(plan.owner, plan.token)) > signed.permit.nonce;
  return (await chain.permit2Allowance(plan.owner, plan.token)).nonce > signed.permit.details.nonce;
}

/**
 * Settles an in-flight activation from chain evidence. Never broadcasts: a missing receipt is
 * resolved by the activation log, the signed nonce and the signature deadline.
 */
export async function readActivationStatus(deps: PermitPlanDeps, planId: string): Promise<ActivationStatusView> {
  const { chain, store, terms } = deps;
  const plan = await loadPlan(deps, planId);
  if (plan.method === "ACCOUNT_BATCH") return readSponsoredStatus(deps, plan);
  const { activation } = plan;
  if (activation.status === "UNKNOWN" && activation.error) {
    // Surfaced on every status poll so a stuck plan's stored reason is visible without DB access.
    console.warn(
      JSON.stringify({
        at: new Date().toISOString(),
        event: "permit-activation-unknown",
        planId: plan.planId,
        error: activation.error,
        txHash: activation.txHash,
      }),
    );
  }
  if (activation.status === "NONE" || activation.status === "CONFIRMED") {
    return activationView(activation, terms.confirmations);
  }

  const settle = async (patch: ActivationPatch): Promise<ActivationStatusView> => {
    await store.updateActivation(plan.planId, patch);
    return activationView((await loadPlan(deps, plan.planId)).activation, terms.confirmations);
  };

  const confirmMined = async (
    signed: SignedPermit,
    hash: Hex,
    receipt: ChainReceipt,
    latest: { number: bigint; timestamp: bigint },
  ): Promise<ActivationStatusView> => {
    if (receipt.status === "reverted") return settle({ status: "FAILED", txHash: hash, error: "The activation reverted" });
    const confirmations = Number(latest.number - receipt.blockNumber + 1n);
    if (confirmations < terms.confirmations) {
      if (activation.status !== "SUBMITTED" || activation.txHash !== hash) {
        await store.updateActivation(plan.planId, { status: "SUBMITTED", txHash: hash });
      }
      return { status: "SUBMITTED", hash, confirmations, requiredConfirmations: terms.confirmations };
    }
    const tx = await chain.getTransaction(hash);
    if (tx === null) return activationView(activation, terms.confirmations);
    const verified =
      signed.method === "ERC2612"
        ? await verifyErc2612Activation(deps, plan, signed.permit, tx, receipt, latest.timestamp)
        : await verifyActivation(deps, plan, signed.permit, tx, receipt);
    if ("mismatch" in verified) {
      return settle({ status: "FAILED", txHash: hash, error: `Activation mined but ${verified.mismatch}` });
    }
    const confirmed = await settle({ status: "CONFIRMED", txHash: hash, grantedAmount: verified.granted });
    if (plan.method === "ERC2612" && plan.sponsored !== null) {
      await settleSponsoredErc2612Budget(deps, plan, hash, verified.granted);
    }
    return confirmed;
  };

  // Self-heal: sponsored ERC-2612 used to require tx.to === spender and wrongly FAILED EntryPoint bundles.
  if (activation.status === "FAILED") {
    if (
      plan.method === "ERC2612" &&
      plan.sponsored !== null &&
      activation.txHash !== null &&
      activation.error?.includes("activation was not sent to the spender")
    ) {
      const signed = signedPermitOf(plan);
      const receipt = await chain.getReceipt(activation.txHash);
      if (signed !== null && receipt !== null) {
        const latest = await chain.latestBlock();
        return confirmMined(signed, activation.txHash, receipt, latest);
      }
    }
    return activationView(activation, terms.confirmations);
  }

  const signed = signedPermitOf(plan);
  if (!signed) throw new Error(`Plan ${plan.planId} is ${activation.status} without a signed permit`);

  const latest = await chain.latestBlock();
  let hash = activation.txHash;
  let receipt = hash ? await chain.getReceipt(hash) : null;

  if (receipt === null) {
    if (await signedNonceConsumed(chain, plan, signed)) {
      // The permit was consumed: find the activation that did it (ours, possibly under another hash).
      const found = await chain.findActivationTx(plan.owner, plan.token, plan.createdBlock);
      if (found !== null) {
        hash = found;
        receipt = await chain.getReceipt(found);
      } else if (latest.timestamp > signed.deadline) {
        return settle({ status: "FAILED", error: "The permit nonce was consumed without activating the spender" });
      }
    } else if (latest.timestamp > signed.deadline) {
      return settle({ status: "FAILED", error: "The signature expired before an activation was mined" });
    }
  }

  if (receipt === null || hash === null) return activationView(activation, terms.confirmations);
  return confirmMined(signed, hash, receipt, latest);
}
