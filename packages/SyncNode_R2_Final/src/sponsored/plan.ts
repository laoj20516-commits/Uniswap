import {
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  keccak256,
  parseAbiParameters,
  type Address,
  type Hex,
} from "viem";
import { finitePositiveUint160, uint48 } from "../amount.js";
import { buildERC20Approval } from "../approval.js";
import { allowanceTransferAbi } from "../permit2/client.js";
import { boundedSpenderAbi } from "../relayer/abi.js";

/**
 * The one EntryPoint Level 2 sponsors (v0.7). Another version is a separate migration: new
 * endpoint, account generation, UserOperation codec and signing-digest tests.
 */
export const ENTRY_POINT_V07: Address = getAddress("0x0000000071727De22E5E9d8BAf0edAc6f37da032");

export const SPONSORED_PLAN_VERSION = 2;

export type SponsoredCallKind =
  | "ERC20_APPROVE_ZERO"
  | "ERC20_APPROVE_PERMIT2"
  | "PERMIT2_APPROVE"
  | "ACTIVATE"
  /** Project Executor → `BoundedSpender.activateErc2612Permit` (ERC-2612 sponsored path). */
  | "ACTIVATE_ERC2612"
  | "BUSINESS";

export interface SponsoredCall {
  to: Address;
  data: Hex;
  value: bigint;
  kind: SponsoredCallKind;
}

/**
 * Level 2 sponsors one account family: Controlled4337Account, an ERC-4337 account whose
 * `validateUserOp` pins the EntryPoint and the project paymaster and checks its controller's
 * signature. The controller (e.g. a MetaMask EOA) only signs; the account executes.
 */
export type AccountFamily = "ERC4337";

/**
 * Lifecycle of a sponsored plan. Create and issue happen in one request, so a stored plan starts at
 * ISSUED. Open budget reservations exist from RESERVED until CONSUMED or a failure state settles them.
 */
export type SponsorState =
  | "ISSUED"
  | "STUB_VALIDATED"
  | "RESERVED"
  | "PAYMASTER_DATA_ISSUED"
  | "SUBMITTED"
  | "CONFIRMED"
  | "ONCHAIN_VERIFIED"
  | "CONSUMED"
  | "EXPIRED"
  | "FAILED"
  | "REVERTED"
  | "SECURITY_FAILURE"
  | "VERIFICATION_FAILED"
  | "RELEASED";

export const SPONSOR_STATES: readonly SponsorState[] = [
  "ISSUED",
  "STUB_VALIDATED",
  "RESERVED",
  "PAYMASTER_DATA_ISSUED",
  "SUBMITTED",
  "CONFIRMED",
  "ONCHAIN_VERIFIED",
  "CONSUMED",
  "EXPIRED",
  "FAILED",
  "REVERTED",
  "SECURITY_FAILURE",
  "VERIFICATION_FAILED",
  "RELEASED",
];

/** States in which the paymaster may still be asked for this plan. */
export const SPONSORABLE_STATES: readonly SponsorState[] = ["ISSUED", "STUB_VALIDATED"];

/** Terms fixed when the plan is issued; never updated afterwards (a changed account needs a new plan). */
export interface SponsoredPlanTerms {
  version: typeof SPONSORED_PLAN_VERSION;
  planId: string;
  policyId: string;
  chainId: number;
  /** The EOA whose EIP-712 signature the account accepts (the connected wallet). Never `userOp.sender`. */
  controller: Address;
  /**
   * `userOp.sender`: the Controlled4337Account the factory deploys for `controller`. It calls ERC-20,
   * Permit2 and the spender, and owns their allowances.
   */
  executionAccount: Address;
  accountFamily: AccountFamily;
  accountImplementation: Address;
  /** The factory whose `createAccount(controller, 0)` deploys `executionAccount`. */
  accountFactory: Address;
  /** keccak256 of the account's runtime code (the generation's EIP-1167 clone of the implementation). */
  accountCodeHash: Hex;
  entryPoint: Address;
  /** The only paymaster the account's `validateUserOp` accepts, and the one the backend signs for. */
  expectedPaymaster: Address;
  token: Address;
  permit2: Address;
  spender: Address;
  amount: bigint;
  /** Permit2 allowance expiration written by the PERMIT2_APPROVE call. */
  expiration: bigint;
  /** Chain-time seconds. */
  createdAt: bigint;
  expiresAt: bigint;
  calls: readonly SponsoredCall[];
}

function sponsoredCall(to: Address, data: Hex, kind: SponsoredCallKind): SponsoredCall {
  return { to: getAddress(to), data: `0x${data.slice(2).toLowerCase()}`, value: 0n, kind };
}

/**
 * The ordered calls of a Level 2 authorization (exact allowance policy). The execution account is
 * dedicated to this authorization, so its ERC-20 allowance to Permit2 must end at exactly `amount`:
 * equal → no ERC-20 call; zero → `approve(Permit2, amount)`; any other value (above or below) →
 * `approve(Permit2, 0)` then `approve(Permit2, amount)`, which every ERC-20 accepts (USDT-style
 * tokens refuse non-zero → non-zero). Then `Permit2.approve(token, spender, amount, expiration)` and
 * `spender.activatePermit2Allowance(token)`. An unlimited (uint160 max) amount is refused.
 */
export function buildSponsoredCalls(args: {
  token: Address;
  permit2: Address;
  spender: Address;
  amount: bigint;
  expiration: bigint;
  currentErc20Allowance: bigint;
}): SponsoredCall[] {
  finitePositiveUint160(args.amount, "Permit2 approval amount");
  uint48(args.expiration, "Permit2 approval expiration");
  const token = getAddress(args.token);
  const permit2 = getAddress(args.permit2);
  const spender = getAddress(args.spender);

  const calls: SponsoredCall[] = [];
  if (args.currentErc20Allowance !== args.amount) {
    if (args.currentErc20Allowance !== 0n) {
      calls.push(sponsoredCall(token, buildERC20Approval(token, permit2, 0n).data, "ERC20_APPROVE_ZERO"));
    }
    calls.push(sponsoredCall(token, buildERC20Approval(token, permit2, args.amount).data, "ERC20_APPROVE_PERMIT2"));
  }
  calls.push(
    sponsoredCall(
      permit2,
      encodeFunctionData({
        abi: allowanceTransferAbi,
        functionName: "approve",
        args: [token, spender, args.amount, Number(args.expiration)],
      }),
      "PERMIT2_APPROVE",
    ),
  );
  calls.push(
    sponsoredCall(
      spender,
      encodeFunctionData({ abi: boundedSpenderAbi, functionName: "activatePermit2Allowance", args: [token] }),
      "ACTIVATE",
    ),
  );
  return calls;
}

const PLAN_HASH_DOMAIN = "SyncNode.SponsoredApprovalPlan.Level2";

const planHashParameters = parseAbiParameters(
  "string domain, uint8 version, string planId, string policyId, uint256 chainId, address controller, " +
    "address executionAccount, string accountFamily, address accountImplementation, address accountFactory, " +
    "bytes32 accountCodeHash, address entryPoint, address expectedPaymaster, " +
    "address token, address permit2, address spender, uint256 amount, uint256 expiration, uint256 createdAt, " +
    "uint256 expiresAt, (address to, uint256 value, bytes data, string kind)[] calls",
);

/**
 * keccak256 of the canonical ABI encoding of every term. The server recomputes it from the stored
 * plan whenever it acts on it; a client-supplied hash is never trusted.
 */
export function computePlanHash(terms: SponsoredPlanTerms): Hex {
  return keccak256(
    encodeAbiParameters(planHashParameters, [
      PLAN_HASH_DOMAIN,
      terms.version,
      terms.planId,
      terms.policyId,
      BigInt(terms.chainId),
      getAddress(terms.controller),
      getAddress(terms.executionAccount),
      terms.accountFamily,
      getAddress(terms.accountImplementation),
      getAddress(terms.accountFactory),
      terms.accountCodeHash,
      getAddress(terms.entryPoint),
      getAddress(terms.expectedPaymaster),
      getAddress(terms.token),
      getAddress(terms.permit2),
      getAddress(terms.spender),
      terms.amount,
      terms.expiration,
      terms.createdAt,
      terms.expiresAt,
      terms.calls.map((call) => ({ to: getAddress(call.to), value: call.value, data: call.data, kind: call.kind })),
    ]),
  );
}

/** Calls as stored in `permit_plans.sponsor_calls` (JSON; value as a decimal string). */
export interface StoredSponsoredCall {
  to: string;
  data: string;
  value: string;
  kind: string;
}

const CALL_KINDS: readonly SponsoredCallKind[] = [
  "ERC20_APPROVE_ZERO",
  "ERC20_APPROVE_PERMIT2",
  "PERMIT2_APPROVE",
  "ACTIVATE",
  "ACTIVATE_ERC2612",
  "BUSINESS",
];

export function serializeSponsoredCalls(calls: readonly SponsoredCall[]): string {
  const stored: StoredSponsoredCall[] = calls.map((call) => ({
    to: call.to,
    data: call.data,
    value: call.value.toString(),
    kind: call.kind,
  }));
  return JSON.stringify(stored);
}

export function parseSponsoredCalls(json: unknown): SponsoredCall[] {
  const raw: unknown = typeof json === "string" ? JSON.parse(json) : json;
  if (!Array.isArray(raw) || raw.length === 0) throw new Error("Corrupt sponsored calls: not a non-empty array");
  return raw.map((entry: unknown, index) => {
    if (typeof entry !== "object" || entry === null) throw new Error(`Corrupt sponsored call ${index}`);
    const to: unknown = Reflect.get(entry, "to");
    const data: unknown = Reflect.get(entry, "data");
    const value: unknown = Reflect.get(entry, "value");
    const kind = CALL_KINDS.find((k) => k === Reflect.get(entry, "kind"));
    if (
      typeof to !== "string" ||
      typeof data !== "string" ||
      !/^0x([0-9a-f]{2})+$/.test(data) ||
      typeof value !== "string" ||
      !/^\d+$/.test(value) ||
      kind === undefined
    ) {
      throw new Error(`Corrupt sponsored call ${index}`);
    }
    return { to: getAddress(to), data: `0x${data.slice(2)}`, value: BigInt(value), kind };
  });
}
