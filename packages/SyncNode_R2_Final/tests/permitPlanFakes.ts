import {
  concat,
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionData,
  getAddress,
  isAddressEqual,
  keccak256,
  parseSignature,
  verifyTypedData,
  type Address,
  type Hex,
} from "viem";
import { entryPoint07Abi } from "viem/account-abstraction";
import { packedUserOperationHash, type PackedUserOperation } from "../src/sponsored/executionEvidence.js";
import { STUB_SIGNATURE, encodeSponsorPaymasterData, packUint128Pair } from "../src/sponsored/userOperation.js";
import {
  sponsoredTermsOf,
  type AccountBatchSponsorship,
  type ActivationPatch,
  type ChainReceipt,
  type ChainTransaction,
  type Erc2612DomainFields,
  type Erc2612PlanPermit,
  type PermitPlanChain,
  type PermitPlanRecord,
  type PermitPlanStorePort,
  type ReserveOutcome,
  type SponsoredRecord,
  type SpenderSnapshot,
  type UserOperationEventView,
} from "../src/onboarding/permitPlan.js";
import { PERMIT_SINGLE_TYPES, permit2Domain, toViemPermitSingle } from "../src/permit2/typedData.js";
import { boundedSpenderAbi } from "../src/relayer/abi.js";
import type {
  BudgetLine,
  BudgetScope,
  OpenReservation,
  ReserveSponsorOutcome,
  SponsorLedgerPort,
  SponsorPatch,
  StubOutcome,
} from "../src/sponsored/ledger.js";
import {
  controlledAccountCodeHash,
  controlledAccountRuntimeCode,
  predictControlledAccount,
  type Level2Binding,
} from "../src/sponsored/accounts.js";
import { ENTRY_POINT_V07, SPONSORED_PLAN_VERSION, buildSponsoredCalls, computePlanHash, type SponsorState } from "../src/sponsored/plan.js";
import type { PermitSingle } from "../src/types.js";
import { CHAIN_ID, SPENDER } from "./fixtures.js";

export const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3" as const;
export const POLICY_ID = "syncnode-level2-test";
export const PAYMASTER = getAddress("0x777777777777aec03fd955926dbf81597e66834c");
export const ACCOUNT_FACTORY = getAddress("0x4337fac700000000000000000000000000000001");
export const ACCOUNT_IMPLEMENTATION = getAddress("0x4337a11c00000000000000000000000000000002");
/** Anvil account #2 — a public test key, never funded on a real network. */
export const PAYMASTER_SIGNER_KEY: Hex = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a";
export const PAYMASTER_SIGNER = getAddress("0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC");
/** The plan token `createPermitPlan` hands the creator in tests (`newPlanToken`). */
export const PLAN_TOKEN: Hex = `0x${"7a".repeat(32)}`;
/** Runtime code of every account of the test generation (EIP-1167 clone of the implementation). */
export const ACCOUNT_CODE: Hex = controlledAccountRuntimeCode(ACCOUNT_IMPLEMENTATION);

export const LEVEL2_BINDING: Level2Binding = {
  chainId: CHAIN_ID,
  entryPoint: ENTRY_POINT_V07,
  factory: ACCOUNT_FACTORY,
  implementation: ACCOUNT_IMPLEMENTATION,
  codeHash: controlledAccountCodeHash(ACCOUNT_IMPLEMENTATION),
  paymaster: PAYMASTER,
  paymasterSigner: PAYMASTER_SIGNER,
  permit2: getAddress(PERMIT2),
};

/** The controller's Controlled4337Account in the test generation. */
export function executionAccountOf(controller: Address): Address {
  return predictControlledAccount({ factory: ACCOUNT_FACTORY, implementation: ACCOUNT_IMPLEMENTATION, controller });
}

/** Level 2 sponsorship over the test generation. */
export function testSponsorship(): AccountBatchSponsorship {
  return { policyId: POLICY_ID, binding: async () => LEVEL2_BINDING };
}

/**
 * `base` (an ACCOUNT_BATCH record with a Permit2 expiration) issued as a Level 2 plan: the owner
 * is the controller, the execution account its Controlled4337Account, with exactly the calls and
 * planHash `createPermitPlan` gives it.
 */
export function sponsoredPlanRecord(base: PermitPlanRecord, currentErc20Allowance = 0n): PermitPlanRecord {
  if (base.permit2Expiration === null) throw new Error("sponsored plans need a Permit2 expiration");
  const sponsored: SponsoredRecord = {
    version: SPONSORED_PLAN_VERSION,
    policyId: POLICY_ID,
    controller: base.owner,
    executionAccount: executionAccountOf(base.owner),
    accountFamily: "ERC4337",
    accountImplementation: ACCOUNT_IMPLEMENTATION,
    accountFactory: ACCOUNT_FACTORY,
    accountCodeHash: LEVEL2_BINDING.codeHash,
    entryPoint: ENTRY_POINT_V07,
    expectedPaymaster: PAYMASTER,
    createdAt: base.expiresAt - 1_800n,
    calls: buildSponsoredCalls({
      token: base.token,
      permit2: base.permit2,
      spender: base.spender,
      amount: base.amount,
      expiration: base.permit2Expiration,
      currentErc20Allowance,
    }),
    planHash: `0x${"00".repeat(32)}`,
    clientTokenHash: keccak256(PLAN_TOKEN),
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
  const issued: PermitPlanRecord = { ...base, method: "ACCOUNT_BATCH", sponsored };
  sponsored.planHash = computePlanHash(sponsoredTermsOf(issued));
  return issued;
}

/** Same contract as PostgresPermitPlanStore (see permitPlanStore.integration.test.ts). */
export class MemoryPermitPlanStore implements PermitPlanStorePort {
  readonly plans = new Map<string, PermitPlanRecord>();

  async insert(plan: PermitPlanRecord): Promise<void> {
    if (this.plans.has(plan.planId)) throw new Error(`duplicate plan ${plan.planId}`);
    this.plans.set(plan.planId, structuredClone(plan));
  }

  async get(planId: string): Promise<PermitPlanRecord | null> {
    const plan = this.plans.get(planId);
    return plan ? structuredClone(plan) : null;
  }

  async savePermit(planId: string, permit: PermitSingle, previousSigDeadline: bigint | null): Promise<boolean> {
    const plan = this.plans.get(planId);
    if (!plan || plan.method !== "PERMIT2" || plan.activation.status !== "NONE") return false;
    if ((plan.permit?.sigDeadline ?? null) !== previousSigDeadline) return false;
    plan.permit = structuredClone(permit);
    return true;
  }

  async saveErc2612Permit(planId: string, permit: Erc2612PlanPermit, previousDeadline: bigint | null): Promise<boolean> {
    const plan = this.plans.get(planId);
    if (!plan || plan.method !== "ERC2612" || plan.activation.status !== "NONE") return false;
    if ((plan.erc2612Permit?.deadline ?? null) !== previousDeadline) return false;
    plan.erc2612Permit = structuredClone(permit);
    return true;
  }

  async attachErc2612Sponsorship(
    planId: string,
    sponsored: SponsoredRecord,
    authorizationExpiration: bigint,
    planToken: Hex,
  ): Promise<boolean> {
    const plan = this.plans.get(planId);
    if (!plan || plan.method !== "ERC2612" || plan.activation.status !== "NONE") return false;
    plan.permit2Expiration = authorizationExpiration;
    plan.sponsored = structuredClone({ ...sponsored, planToken });
    return true;
  }

  async saveSponsoredSignedUserOp(planId: string, userOp: import("../src/sponsored/executionEvidence.js").PackedUserOperation, userOpHash: Hex): Promise<boolean> {
    const plan = this.plans.get(planId);
    if (!plan || plan.method !== "ERC2612" || plan.sponsored === null) return false;
    plan.sponsored.signedUserOp = structuredClone(userOp);
    plan.sponsored.userOpHash = userOpHash;
    return true;
  }

  async reserveActivation(planId: string, signature: Hex): Promise<ReserveOutcome> {
    const plan = this.plans.get(planId);
    const signed = plan?.method === "ERC2612" ? plan.erc2612Permit : plan?.permit;
    if (!plan || plan.activation.status !== "NONE" || !signed) return "ALREADY_STARTED";
    for (const other of this.plans.values()) {
      if (
        other.planId !== planId &&
        other.owner === plan.owner &&
        other.token === plan.token &&
        ["RESERVED", "SUBMITTED", "UNKNOWN"].includes(other.activation.status)
      ) {
        return "OWNER_BUSY";
      }
    }
    plan.activation.status = "RESERVED";
    plan.signature = `0x${signature.slice(2).toLowerCase()}`;
    return "RESERVED";
  }

  async updateActivation(planId: string, patch: ActivationPatch): Promise<void> {
    const plan = this.plans.get(planId);
    if (!plan) return;
    if (plan.activation.status === "NONE" || plan.activation.status === "CONFIRMED") return;
    if (plan.activation.status === "FAILED" && patch.status !== "CONFIRMED") return;
    plan.activation = {
      status: patch.status,
      txHash: patch.txHash ?? plan.activation.txHash,
      relayerNonce: patch.relayerNonce ?? plan.activation.relayerNonce,
      grantedAmount: patch.grantedAmount ?? plan.activation.grantedAmount,
      error: patch.error ?? null,
    };
  }

  async hasSponsorablePlan(executionAccount: Address, nowSeconds: bigint): Promise<boolean> {
    const open: readonly SponsorState[] = ["ISSUED", "STUB_VALIDATED", "RESERVED", "PAYMASTER_DATA_ISSUED"];
    return [...this.plans.values()].some(
      (plan) =>
        plan.sponsored !== null &&
        isAddressEqual(plan.sponsored.executionAccount, executionAccount) &&
        open.includes(plan.sponsored.state) &&
        plan.expiresAt >= nowSeconds,
    );
  }
}

interface MemoryReservation {
  windowStart: number;
  lines: { scope: BudgetScope; key: string }[];
  costWei: bigint;
  status: "OPEN" | "SETTLED" | "RELEASED";
  reservedAtMs: number;
  actualWei: bigint | null;
}

/** Same contract as PostgresSponsorLedger (see sponsorLedger.integration.test.ts), over the memory store. */
export class MemorySponsorLedger implements SponsorLedgerPort {
  readonly counters = new Map<string, { reserved: bigint; spent: bigint }>();
  readonly reservations = new Map<string, MemoryReservation>();

  constructor(
    private readonly store: MemoryPermitPlanStore,
    private readonly nowMs: () => number = () => Date.now(),
  ) {}

  private counter(scope: BudgetScope, key: string, windowStart: number) {
    const id = `${scope}|${key}|${windowStart}`;
    let entry = this.counters.get(id);
    if (!entry) {
      entry = { reserved: 0n, spent: 0n };
      this.counters.set(id, entry);
    }
    return entry;
  }

  async markStubValidated(planId: string, maxStubs: number): Promise<StubOutcome> {
    const s = this.store.plans.get(planId)?.sponsored;
    if (!s || (s.state !== "ISSUED" && s.state !== "STUB_VALIDATED")) return "NOT_SPONSORABLE";
    if (s.stubCount >= maxStubs) return "STUB_LIMIT";
    s.state = "STUB_VALIDATED";
    s.stubCount += 1;
    return "OK";
  }

  async budgetShortfall(lines: readonly BudgetLine[], windowStart: number, costWei: bigint): Promise<BudgetScope | null> {
    for (const line of lines) {
      if (line.limitWei === null) continue;
      const entry = this.counters.get(`${line.scope}|${line.key}|${windowStart}`);
      if ((entry ? entry.reserved + entry.spent : 0n) + costWei > line.limitWei) return line.scope;
    }
    return null;
  }

  async reserve(args: {
    planId: string;
    userOpNonce: bigint;
    costWei: bigint;
    windowStart: number;
    lines: readonly BudgetLine[];
  }): Promise<ReserveSponsorOutcome> {
    const s = this.store.plans.get(args.planId)?.sponsored;
    if (!s || (s.state !== "ISSUED" && s.state !== "STUB_VALIDATED")) return { kind: "NOT_SPONSORABLE" };
    for (const line of args.lines) {
      const entry = this.counters.get(`${line.scope}|${line.key}|${args.windowStart}`);
      const used = entry ? entry.reserved + entry.spent : 0n;
      if (line.limitWei !== null && used + args.costWei > line.limitWei) return { kind: "BUDGET_EXCEEDED", scope: line.scope };
    }
    for (const line of args.lines) this.counter(line.scope, line.key, args.windowStart).reserved += args.costWei;
    s.state = "RESERVED";
    s.userOpNonce = args.userOpNonce;
    s.costWei = args.costWei;
    this.reservations.set(args.planId, {
      windowStart: args.windowStart,
      lines: args.lines.map((l) => ({ scope: l.scope, key: l.key })),
      costWei: args.costWei,
      status: "OPEN",
      reservedAtMs: this.nowMs(),
      actualWei: null,
    });
    return { kind: "RESERVED" };
  }

  async transition(planId: string, from: readonly SponsorState[], to: SponsorState, patch: SponsorPatch = {}): Promise<boolean> {
    const s = this.store.plans.get(planId)?.sponsored;
    if (!s || !from.includes(s.state)) return false;
    s.state = to;
    if (patch.txHash !== undefined) s.txHash = patch.txHash;
    if (patch.paymaster !== undefined) s.paymaster = patch.paymaster;
    if (patch.userOpHash !== undefined) s.userOpHash = patch.userOpHash;
    if (patch.grantedAmount !== undefined) s.grantedAmount = patch.grantedAmount;
    if (patch.actualGasCost !== undefined) s.actualGasCost = patch.actualGasCost;
    if (patch.error !== undefined) s.error = patch.error;
    return true;
  }

  private close(planId: string, status: "SETTLED" | "RELEASED", charge: bigint): boolean {
    const r = this.reservations.get(planId);
    if (!r || r.status !== "OPEN") return false;
    r.status = status;
    r.actualWei = status === "SETTLED" ? charge : null;
    for (const line of r.lines) {
      const entry = this.counter(line.scope, line.key, r.windowStart);
      entry.reserved = entry.reserved > r.costWei ? entry.reserved - r.costWei : 0n;
      entry.spent += charge;
    }
    return true;
  }

  async release(planId: string, args: { from: readonly SponsorState[]; to: SponsorState; error: string }): Promise<boolean> {
    const budget = this.close(planId, "RELEASED", 0n);
    const plan = await this.transition(planId, args.from, args.to, { error: args.error });
    return budget || plan;
  }

  async settle(
    planId: string,
    args: { actualWei: bigint; from: readonly SponsorState[]; to: SponsorState; patch?: SponsorPatch },
  ): Promise<boolean> {
    const budget = this.close(planId, "SETTLED", args.actualWei);
    const plan = await this.transition(planId, args.from, args.to, args.patch);
    return budget || plan;
  }

  async listOpenReservations(): Promise<OpenReservation[]> {
    return [...this.reservations.entries()]
      .filter(([, r]) => r.status === "OPEN")
      .map(([planId, r]) => ({ planId, costWei: r.costWei, reservedAtMs: r.reservedAtMs }));
  }
}

export interface FakeErc2612State {
  /** null: the token takes no EIP-2612 permit from the owner (no `permit`, or the owner has code). */
  domain: Erc2612DomainFields | null;
  nonce: bigint;
  /** `BoundedSpender.ERC2612_AUTHORIZATION_TTL`. */
  ttl: bigint;
}

export interface FakeChainState {
  block: { number: bigint; timestamp: bigint };
  /** ERC-20 allowance(owner → Permit2) as of a block (undefined = latest). */
  allowance: (blockNumber?: bigint) => bigint;
  permit2: { amount: bigint; expiration: bigint; nonce: bigint };
  spender: SpenderSnapshot;
  /** ERC-20 allowance(owner → spender); 0 when omitted. */
  spenderAllowance?: bigint;
  /** Omitted: the token has no EIP-2612 permit. */
  erc2612?: FakeErc2612State;
  transactions: Map<Hex, ChainTransaction>;
  receipts: Map<Hex, ChainReceipt>;
  activationTx: Hex | null;
  /** Thrown by every receipt read (an RPC outage). */
  receiptError?: Error;
  /** `eth_getCode` of every account (as of a block); undefined = no code. */
  code?: Hex | undefined | ((blockNumber?: bigint) => Hex | undefined);
  /** `Controlled4337Account.controller()` of every account. */
  accountController?: Address;
  /** `BoundedSpender.operator(account)`; false when omitted. */
  isSpenderOperator?: boolean;
  /** ERC-20 balance of every account; 0 when omitted. */
  tokenBalance?: bigint;
  /** EntryPoint `UserOperationEvent`s on chain. */
  userOperationEvents?: UserOperationEventView[];
  /** Block numbers each block-pinned read (Permit2 / spender) was made at. */
  pinnedReads?: Array<bigint | undefined>;
}

export function defaultSpender(overrides: Partial<SpenderSnapshot> = {}): SpenderSnapshot {
  return {
    source: "NONE",
    tokenDisabled: false,
    lifetimeBudget: 0n,
    spentLifetime: 0n,
    remainingLifetime: 0n,
    maxPerPull: 1_000_000n,
    maxPerDay: 5_000_000n,
    erc2612Expiry: 0n,
    ...overrides,
  };
}

export function fakeChain(state: FakeChainState): PermitPlanChain {
  return {
    latestBlock: async () => ({ ...state.block }),
    getCode: async (_account, blockNumber) => (typeof state.code === "function" ? state.code(blockNumber) : state.code),
    accountController: async () => {
      if (state.accountController === undefined) throw new Error("not a Controlled4337Account");
      return state.accountController;
    },
    erc20Balance: async () => state.tokenBalance ?? 0n,
    erc20Allowance: async (_owner, _token, blockNumber) => state.allowance(blockNumber),
    permit2Allowance: async (_owner, _token, blockNumber) => {
      state.pinnedReads?.push(blockNumber);
      return { ...state.permit2 };
    },
    spenderState: async (_owner, _token, blockNumber) => {
      state.pinnedReads?.push(blockNumber);
      return { ...state.spender };
    },
    isSpenderOperator: async () => state.isSpenderOperator ?? false,
    findUserOperationEvent: async ({ sender, nonce, fromBlock }) =>
      state.userOperationEvents?.find(
        (e) => getAddress(e.sender) === getAddress(sender) && e.nonce === nonce && e.blockNumber >= fromBlock,
      ) ?? null,
    spenderAllowance: async () => state.spenderAllowance ?? 0n,
    erc2612Domain: async () => (state.erc2612?.domain ? { ...state.erc2612.domain } : null),
    erc2612Nonce: async () => {
      if (!state.erc2612) throw new Error("token has no nonces()");
      return state.erc2612.nonce;
    },
    erc2612AuthorizationTtl: async () => state.erc2612?.ttl ?? 0n,
    getTransaction: async (hash) => state.transactions.get(hash) ?? null,
    getReceipt: async (hash) => {
      if (state.receiptError) throw state.receiptError;
      return state.receipts.get(hash) ?? null;
    },
    findActivationTx: async () => state.activationTx,
    verifyPermitSignature: (owner, permit, signature) =>
      verifyTypedData({
        address: owner,
        domain: permit2Domain(CHAIN_ID, PERMIT2),
        types: PERMIT_SINGLE_TYPES,
        primaryType: "PermitSingle",
        message: toViemPermitSingle(permit),
        signature,
      }),
  };
}

export function permitTypedData(permit: PermitSingle) {
  return {
    domain: permit2Domain(CHAIN_ID, PERMIT2),
    types: PERMIT_SINGLE_TYPES,
    primaryType: "PermitSingle",
    message: toViemPermitSingle(permit),
  } as const;
}

/** The relayer's mined `activatePermitSingle` call. */
export function activationTransaction(owner: Address, permit: PermitSingle, signature: Hex, from: Address): ChainTransaction {
  return {
    from,
    to: SPENDER,
    value: 0n,
    input: encodeFunctionData({
      abi: boundedSpenderAbi,
      functionName: "activatePermitSingle",
      args: [owner, toViemPermitSingle(permit), signature],
    }),
  };
}

/** The relayer's mined `activateErc2612Permit(owner, token, value, deadline, v, r, s)` call. */
export function erc2612ActivationTransaction(
  call: { owner: Address; token: Address; value: bigint; deadline: bigint; signature: Hex },
  from: Address,
): ChainTransaction {
  const signature = parseSignature(call.signature);
  const v = signature.v ?? BigInt(signature.yParity + 27);
  return {
    from,
    to: SPENDER,
    value: 0n,
    input: encodeFunctionData({
      abi: boundedSpenderAbi,
      functionName: "activateErc2612Permit",
      args: [call.owner, call.token, call.value, call.deadline, Number(v), signature.r, signature.s],
    }),
  };
}

/** A bundler's `EntryPoint.handleOps([op], beneficiary)` transaction carrying one Level 2 operation. */
export function handleOpsTransaction(args: {
  sender: Address;
  nonce: bigint;
  callData: Hex;
  initCode?: Hex;
  paymaster?: Address;
  /** Other operations in the same bundle. */
  others?: PackedUserOperation[];
}): { tx: ChainTransaction; op: PackedUserOperation; userOpHash: Hex } {
  const op: PackedUserOperation = {
    sender: getAddress(args.sender),
    nonce: args.nonce,
    initCode: args.initCode ?? "0x",
    callData: args.callData,
    accountGasLimits: packUint128Pair(300_000n, 400_000n),
    preVerificationGas: 60_000n,
    gasFees: packUint128Pair(1_000_000_000n, 2_000_000_000n),
    paymasterAndData: concat([
      args.paymaster ?? PAYMASTER,
      packUint128Pair(60_000n, 0n),
      encodeSponsorPaymasterData({ validUntil: 2_000_000_000, validAfter: 0, signature: STUB_SIGNATURE }),
    ]),
    signature: `0x${"11".repeat(65)}`,
  };
  const tx: ChainTransaction = {
    from: getAddress("0x00000000000000000000000000000000000b0b01"),
    to: ENTRY_POINT_V07,
    value: 0n,
    input: encodeFunctionData({
      abi: entryPoint07Abi,
      functionName: "handleOps",
      args: [[...(args.others ?? []), op], getAddress("0x00000000000000000000000000000000000b0b01")],
    }),
  };
  return { tx, op, userOpHash: packedUserOperationHash(op, ENTRY_POINT_V07, CHAIN_ID) };
}

/** Receipt carrying `AuthorizationActivated(owner, token, source, signed, granted, expiration, cap)`. */
function authorizationActivatedReceipt(
  owner: Address,
  token: Address,
  event: { source: number; signedAmount: bigint; granted: bigint; expiration: bigint },
  args: { blockNumber: bigint; status?: "success" | "reverted"; emitter?: Address },
): ChainReceipt {
  const topics = encodeEventTopics({
    abi: boundedSpenderAbi,
    eventName: "AuthorizationActivated",
    args: { owner, token },
  });
  const data = encodeAbiParameters(
    [{ type: "uint8" }, { type: "uint160" }, { type: "uint160" }, { type: "uint48" }, { type: "uint160" }],
    [event.source, event.signedAmount, event.granted, Number(event.expiration), event.granted],
  );
  const [first, ...rest] = topics;
  if (first === null || first === undefined) throw new Error("missing event topic");
  return {
    status: args.status ?? "success",
    blockNumber: args.blockNumber,
    logs: [
      {
        address: getAddress(args.emitter ?? SPENDER),
        topics: [first, ...rest.filter((t): t is Hex => typeof t === "string")],
        data,
      },
    ],
  };
}

/** Receipt of a Permit2 activation (source 1). */
export function activationReceipt(
  owner: Address,
  permit: PermitSingle,
  args: { blockNumber: bigint; granted?: bigint; status?: "success" | "reverted"; emitter?: Address },
): ChainReceipt {
  return authorizationActivatedReceipt(
    owner,
    permit.details.token,
    {
      source: 1,
      signedAmount: permit.details.amount,
      granted: args.granted ?? permit.details.amount,
      expiration: permit.details.expiration,
    },
    args,
  );
}

/** Receipt of an owner's account batch ending in `activatePermit2Allowance` (source 1 unless overridden). */
export function accountBatchActivationReceipt(
  owner: Address,
  token: Address,
  amount: bigint,
  args: {
    blockNumber: bigint;
    expiration: bigint;
    granted?: bigint;
    source?: number;
    status?: "success" | "reverted";
    emitter?: Address;
  },
): ChainReceipt {
  return authorizationActivatedReceipt(
    owner,
    token,
    { source: args.source ?? 1, signedAmount: amount, granted: args.granted ?? amount, expiration: args.expiration },
    args,
  );
}

/** Receipt of an EIP-2612 activation (source 2, ERC20_ALLOWANCE). */
export function erc2612ActivationReceipt(
  owner: Address,
  token: Address,
  amount: bigint,
  args: { blockNumber: bigint; expiration: bigint; granted?: bigint; source?: number; status?: "success" | "reverted" },
): ChainReceipt {
  return authorizationActivatedReceipt(
    owner,
    token,
    { source: args.source ?? 2, signedAmount: amount, granted: args.granted ?? amount, expiration: args.expiration },
    args,
  );
}
