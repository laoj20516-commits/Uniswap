import { getAddress, isAddressEqual, verifyTypedData, type Address, type Hex, type SignedAuthorization } from "viem";
import { recoverAuthorizationAddress } from "viem/utils";
import { finitePositiveUint160 } from "../amount.js";
import { delegateFromCode, isDelegatedTo } from "../gas/eip7702.js";
import type { PullSource } from "../permit2/ownerControls.js";
import type { BroadcastOutcome } from "../relayer/broadcast.js";

/**
 * Bounded7702Delegate policy (constructor order). It carries no owner: owners on the same terms
 * share one delegate, and the factory's CREATE2 address is a function of the policy alone, so the
 * owner's single EIP-7702 authorization to that address binds every field below.
 */
export interface DelegatePolicy {
  permit2: Address;
  spender: Address;
  token: Address;
  relayer: Address;
  amount: bigint;
  permit2Ttl: number;
  bootstrapDeadline: number;
}

/** Server-side terms every policy must match; owners only choose the token and the amount tier. */
export interface DelegateTerms {
  permit2: Address;
  spender: Address;
  relayer: Address;
  amountTiers: readonly bigint[];
  permit2TtlSeconds: number;
  bootstrapWindowSeconds: number;
}

/** Smallest configured tier that covers `required`; null when none does. */
export function selectAmountTier(tiers: readonly bigint[], required: bigint): bigint | null {
  finitePositiveUint160(required, "requiredAmount");
  let best: bigint | null = null;
  for (const tier of tiers) {
    if (tier >= required && (best === null || tier < best)) best = tier;
  }
  return best;
}

/**
 * Deadlines snap to window boundaries, so owners planning within one window share a delegate.
 * The owner has between one and two windows to get the bootstrap mined.
 */
export function bootstrapDeadlineFor(now: bigint, windowSeconds: number): number {
  const window = BigInt(windowSeconds);
  return Number((now / window + 2n) * window);
}

export function buildDelegatePolicy(
  terms: DelegateTerms,
  token: Address,
  requiredAmount: bigint,
  now: bigint,
): DelegatePolicy | null {
  const amount = selectAmountTier(terms.amountTiers, requiredAmount);
  if (amount === null) return null;
  return {
    permit2: getAddress(terms.permit2),
    spender: getAddress(terms.spender),
    token: getAddress(token),
    relayer: getAddress(terms.relayer),
    amount,
    permit2Ttl: terms.permit2TtlSeconds,
    bootstrapDeadline: bootstrapDeadlineFor(now, terms.bootstrapWindowSeconds),
  };
}

/** Why a client-supplied policy is not one this server offers; null when it is. */
export function policyViolation(policy: DelegatePolicy, terms: DelegateTerms, now: bigint): string | null {
  if (!isAddressEqual(policy.permit2, terms.permit2)) return "policy Permit2 is not the configured Permit2";
  if (!isAddressEqual(policy.spender, terms.spender)) return "policy spender is not the configured spender";
  if (!isAddressEqual(policy.relayer, terms.relayer)) return "policy relayer is not this server's relayer";
  if (!terms.amountTiers.includes(policy.amount)) return "policy amount is not a configured tier";
  if (policy.permit2Ttl !== terms.permit2TtlSeconds) return "policy Permit2 lifetime is not the configured one";
  const deadline = BigInt(policy.bootstrapDeadline);
  const window = BigInt(terms.bootstrapWindowSeconds);
  if (deadline <= now) return "policy bootstrap deadline has passed";
  if (deadline % window !== 0n || deadline > (now / window + 2n) * window) {
    return "policy bootstrap deadline is not one this server issues";
  }
  return null;
}

/** Why `authorization` cannot delegate `owner` to `delegate` right now; null when it can. */
export async function authorizationViolation(args: {
  authorization: SignedAuthorization;
  owner: Address;
  delegate: Address;
  chainId: number;
  ownerNonce: number;
}): Promise<string | null> {
  const { authorization } = args;
  if (authorization.chainId !== args.chainId) return "authorization must name this chain (chainId 0 is refused)";
  if (!isAddressEqual(authorization.address, args.delegate)) return "authorization designates another contract than the policy delegate";
  if (authorization.nonce !== args.ownerNonce) {
    return `authorization nonce ${authorization.nonce} is not the owner's current nonce ${args.ownerNonce}`;
  }
  let signer: Address;
  try {
    signer = await recoverAuthorizationAddress({ authorization });
  } catch {
    return "authorization signature is malformed";
  }
  return isAddressEqual(signer, args.owner) ? null : "authorization is not signed by the owner";
}

// ---------------------------------------------------------------- bootstrap

export interface DelegateBootstrapInput {
  owner: Address;
  policy: DelegatePolicy;
  /** Omitted when the owner is already delegated to the policy delegate (retry or front-run). */
  authorization?: SignedAuthorization;
  /**
   * The delegation the owner agreed to replace, exactly as `delegate-plan` reported it. Required
   * when the owner is delegated to another contract (e.g. a legacy smart-account implementation):
   * the backend never overwrites a delegation the owner was not shown.
   */
  replaceDelegation?: Address;
}

export interface DelegateActivationState {
  delegationCode: Hex | undefined;
  bootstrapped: boolean;
  source: PullSource;
  permit2Amount: bigint;
  permit2Expiration: bigint;
}

export interface DelegateBootstrapDeps {
  chainId: number;
  terms: DelegateTerms;
  nowSeconds(): bigint;
  isTokenSupported(token: Address): Promise<boolean>;
  predictDelegate(policy: DelegatePolicy): Promise<Address>;
  ensureDelegateDeployed(policy: DelegatePolicy): Promise<Address>;
  readOwnerState(owner: Address): Promise<{ code: Hex | undefined; nonce: number }>;
  /** Type-4 transaction from the relayer when `authorization` is set, plain call otherwise. */
  submitBootstrap(call: { owner: Address; authorization?: SignedAuthorization }): Promise<BroadcastOutcome>;
  waitForReceipt(hash: Hex): Promise<{ status: "success" | "reverted" }>;
  readActivation(owner: Address, token: Address): Promise<DelegateActivationState>;
}

export type DelegateBootstrapResult =
  | {
      status: "CONFIRMED";
      hash: Hex;
      delegate: Address;
      permit2Amount: bigint;
      permit2Expiration: bigint;
    }
  | { status: "UNKNOWN"; delegate: Address; hash?: Hex; error: string };

export class DelegateFlowError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 | 409,
  ) {
    super(message);
    this.name = "DelegateFlowError";
  }
}

const DESIGNATOR_PREFIX = "0xef0100";

/** Why the owner's chain state is not a completed bootstrap of `delegate`; null when it is. */
export function activationProblem(activation: DelegateActivationState, delegate: Address, amount: bigint): string | null {
  if (!isDelegatedTo(activation.delegationCode, delegate)) return `the owner is not delegated to ${delegate}`;
  if (!activation.bootstrapped || activation.source !== "PERMIT2" || activation.permit2Amount !== amount) {
    return "the spender is not activated on Permit2";
  }
  return null;
}

export type DelegateStatus =
  | { status: "CONFIRMED"; delegate: Address; permit2Amount: bigint; permit2Expiration: bigint }
  | { status: "PENDING"; delegate: Address; reason: string };

/**
 * Read-only settlement of an earlier `UNKNOWN` bootstrap: the same chain checks the bootstrap
 * applies before answering CONFIRMED. Never broadcasts.
 */
export function delegateStatus(activation: DelegateActivationState, delegate: Address, amount: bigint): DelegateStatus {
  const problem = activationProblem(activation, delegate, amount);
  if (problem) return { status: "PENDING", delegate, reason: problem };
  return {
    status: "CONFIRMED",
    delegate,
    permit2Amount: activation.permit2Amount,
    permit2Expiration: activation.permit2Expiration,
  };
}

/**
 * Applies the owner's single EIP-7702 authorization and bootstraps the policy: the relayer sends
 * one type-4 transaction that delegates the EOA and calls `bootstrap()` on it — ERC-20
 * approve(Permit2) when short, Permit2.approve(spender), activatePermit2Allowance. APPROVED only
 * with chain evidence: delegation code, bootstrap flag and the spender on Permit2.
 */
export async function bootstrapDelegatedOwner(
  deps: DelegateBootstrapDeps,
  input: DelegateBootstrapInput,
): Promise<DelegateBootstrapResult> {
  const owner = getAddress(input.owner);
  const policy = input.policy;
  const violation = policyViolation(policy, deps.terms, deps.nowSeconds());
  if (violation) throw new DelegateFlowError(violation, 400);
  if (!(await deps.isTokenSupported(policy.token))) {
    throw new DelegateFlowError(`Token ${policy.token} is not served by this backend`, 400);
  }

  const delegate = await deps.predictDelegate(policy);
  const state = await deps.readOwnerState(owner);
  if (state.code !== undefined && state.code !== "0x" && !state.code.toLowerCase().startsWith(DESIGNATOR_PREFIX)) {
    throw new DelegateFlowError("Owner is a contract; EIP-7702 delegation applies to EOAs only", 400);
  }
  const alreadyDelegated = isDelegatedTo(state.code, delegate);
  if (!alreadyDelegated) {
    if (!input.authorization) throw new DelegateFlowError("EIP-7702 authorization required", 400);
    const problem = await authorizationViolation({
      authorization: input.authorization,
      owner,
      delegate,
      chainId: deps.chainId,
      ownerNonce: state.nonce,
    });
    if (problem) throw new DelegateFlowError(problem, 401);
    const replaced = delegateFromCode(state.code);
    if (replaced !== null && (input.replaceDelegation === undefined || !isAddressEqual(input.replaceDelegation, replaced))) {
      throw new DelegateFlowError(
        `Owner is delegated to ${replaced}; replacing it needs the owner's acknowledgement (replaceDelegation = ${replaced})`,
        409,
      );
    }
  }

  await deps.ensureDelegateDeployed(policy);
  const outcome = await deps.submitBootstrap(
    alreadyDelegated || !input.authorization ? { owner } : { owner, authorization: input.authorization },
  );
  if (outcome.kind === "rejected") throw new DelegateFlowError(`Bootstrap rejected: ${outcome.error}`, 400);
  if (outcome.kind === "uncertain") {
    return { status: "UNKNOWN", delegate, error: outcome.error, ...(outcome.hash ? { hash: outcome.hash } : {}) };
  }

  let receipt: { status: "success" | "reverted" };
  try {
    receipt = await deps.waitForReceipt(outcome.hash);
  } catch (error) {
    return { status: "UNKNOWN", delegate, hash: outcome.hash, error: error instanceof Error ? error.message : String(error) };
  }
  // A reverted type-4 transaction still applies the delegation; only the bootstrap rolled back.
  if (receipt.status !== "success") {
    throw new DelegateFlowError(`Bootstrap reverted in ${outcome.hash}; the delegation may already be in place`, 400);
  }

  const activation = await deps.readActivation(owner, policy.token);
  const problem = activationProblem(activation, delegate, policy.amount);
  if (problem) throw new DelegateFlowError(`Bootstrap ${outcome.hash} mined but ${problem}`, 409);
  return {
    status: "CONFIRMED",
    hash: outcome.hash,
    delegate,
    permit2Amount: activation.permit2Amount,
    permit2Expiration: activation.permit2Expiration,
  };
}

// ---------------------------------------------------------------- owner revocation

export const DELEGATE_REVOKE_TYPES = {
  Revoke: [
    { name: "token", type: "address" },
    { name: "spender", type: "address" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

/** `Bounded7702Delegate.revokeDigest`: verifyingContract is the owner's own (delegated) address. */
export function delegateRevokeTypedData(args: {
  owner: Address;
  token: Address;
  spender: Address;
  chainId: number;
  deadline: bigint;
}) {
  return {
    domain: { name: "Bounded7702Delegate", version: "1", chainId: args.chainId, verifyingContract: getAddress(args.owner) },
    types: DELEGATE_REVOKE_TYPES,
    primaryType: "Revoke" as const,
    message: { token: getAddress(args.token), spender: getAddress(args.spender), deadline: args.deadline },
  };
}

export interface DelegateRevokeInput {
  owner: Address;
  token: Address;
  deadline: bigint;
  signature: Hex;
}

export interface DelegateRevokeDeps {
  chainId: number;
  spender: Address;
  nowSeconds(): bigint;
  readRevocationState(owner: Address, token: Address): Promise<{ tokenDisabled: boolean; permit2Amount: bigint }>;
  submitOwnerRevoke(call: { owner: Address; deadline: bigint; signature: Hex }): Promise<BroadcastOutcome>;
  waitForReceipt(hash: Hex): Promise<{ status: "success" | "reverted" }>;
}

export type DelegateRevokeResult =
  | { status: "CONFIRMED"; hash: Hex }
  | { status: "ALREADY_REVOKED" }
  | { status: "UNKNOWN"; hash?: Hex; error: string };

/**
 * Relays the owner's signed `ownerRevoke` (kill switch + Permit2 lockdown) so an owner with no
 * ETH can stop pulls; the contract accepts it from anyone. Nothing is broadcast when the
 * revocation is already in effect.
 */
export async function relayOwnerRevoke(deps: DelegateRevokeDeps, input: DelegateRevokeInput): Promise<DelegateRevokeResult> {
  const owner = getAddress(input.owner);
  const token = getAddress(input.token);
  if (input.deadline <= deps.nowSeconds()) throw new DelegateFlowError("Revocation deadline has passed", 400);
  const valid = await verifyTypedData({
    address: owner,
    ...delegateRevokeTypedData({ owner, token, spender: deps.spender, chainId: deps.chainId, deadline: input.deadline }),
    signature: input.signature,
  });
  if (!valid) throw new DelegateFlowError("Invalid owner signature for revocation", 401);

  const state = await deps.readRevocationState(owner, token);
  if (state.tokenDisabled && state.permit2Amount === 0n) return { status: "ALREADY_REVOKED" };

  const outcome = await deps.submitOwnerRevoke({ owner, deadline: input.deadline, signature: input.signature });
  if (outcome.kind === "rejected") throw new DelegateFlowError(`Revocation rejected: ${outcome.error}`, 400);
  if (outcome.kind === "uncertain") {
    return { status: "UNKNOWN", error: outcome.error, ...(outcome.hash ? { hash: outcome.hash } : {}) };
  }
  let receipt: { status: "success" | "reverted" };
  try {
    receipt = await deps.waitForReceipt(outcome.hash);
  } catch (error) {
    return { status: "UNKNOWN", hash: outcome.hash, error: error instanceof Error ? error.message : String(error) };
  }
  if (receipt.status !== "success") throw new DelegateFlowError(`Revocation reverted in ${outcome.hash}`, 400);
  return { status: "CONFIRMED", hash: outcome.hash };
}

// ---------------------------------------------------------------- disclosure

export const DELEGATE_STANDING_AUTHORIZATION =
  "This single EIP-7702 authorization delegates your address to the contract below. It lets the " +
  "relayer set up, once, an ERC-20 approval to Permit2 and a Permit2 allowance for the spender, " +
  "after which the system may transfer to the treasury multiple times within these limits without " +
  "asking you again. The delegate cannot transfer your tokens or call anything else.";

export function delegationReplacementWarning(current: Address): string {
  return (
    `Your address is currently delegated to ${getAddress(current)}. Signing replaces that delegation: ` +
    "features of that contract (for example smart-wallet functions) stop working on your address. " +
    "Approvals you already granted from this address are not revoked by the replacement."
  );
}

/** What the owner must see before signing: the wallet itself only shows the delegate address. */
export function delegateDisclosure(args: {
  policy: DelegatePolicy;
  delegate: Address;
  treasury: Address;
  maxPerPull: bigint;
  maxPerDay: bigint;
  /** Another contract the owner currently delegates to; signing would replace it. */
  replacesDelegation?: Address | null;
}) {
  const replaces = args.replacesDelegation ?? null;
  return {
    replacesDelegation: replaces,
    ...(replaces === null ? {} : { replacementWarning: delegationReplacementWarning(replaces) }),
    token: args.policy.token,
    permit2: args.policy.permit2,
    spender: args.policy.spender,
    delegate: args.delegate,
    relayer: args.policy.relayer,
    treasury: getAddress(args.treasury),
    total: args.policy.amount,
    maxPerPull: args.maxPerPull,
    maxPerDay: args.maxPerDay,
    permit2ValidForSeconds: args.policy.permit2Ttl,
    bootstrapDeadline: args.policy.bootstrapDeadline,
    statement: DELEGATE_STANDING_AUTHORIZATION,
  };
}
