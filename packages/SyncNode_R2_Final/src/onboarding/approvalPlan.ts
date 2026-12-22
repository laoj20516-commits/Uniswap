import { getAddress, type Address } from "viem";
import { finitePositiveUint160, uint48 } from "../amount.js";
import { selectGasStrategy, type RuntimeAvailability } from "../strategy.js";
import type { GasStrategy } from "../types.js";
import { buildAccountAuthorizationCalls, type AccountCall, type Permit2AccountApproval } from "./accountAuthorization.js";
import { erc2612PermitTypedData, type Erc2612Context, type Erc2612PermitTypedData } from "./erc2612.js";

export interface WalletSupport {
  supports4337: boolean;
  /** Deprecated compatibility input; raw 7702 uses delegate-plan, never a UserOperation. */
  supports7702?: boolean;
}

export interface ApprovalPlanInput {
  token: Address;
  permit2: Address;
  /** BoundedSpender: the EIP-2612 permit's spender, or the Permit2 spender of the account batch. */
  spender: Address;
  /** Amount the owner authorizes; the allowance (to the spender or to Permit2) must cover it. */
  requiredAmount: bigint;
  /** ERC-20 allowance from the owner to Permit2. */
  currentAllowance: bigint;
  wallet: WalletSupport;
  runtime: RuntimeAvailability;
  /** Permit2 allowance expiration (unix seconds) the account batch sets; required for account plans. */
  permit2Expiration?: bigint;
  /** Present when the token accepts an EIP-2612 permit from this owner. */
  erc2612?: Erc2612Context;
}

/**
 * What authorizes pulls once the plan's step is done:
 * - `ERC2612_DIRECT`: the single EIP-2612 signature to BoundedSpender is the whole authorization;
 *   the relayer submits it via `POST /api/onboarding/erc2612-permit`.
 * - `PERMIT2_ACCOUNT`: the owner's account batch (`calls`) sets both allowances and activates the
 *   spender itself; nothing is signed or relayed afterwards.
 * - `PERMIT2`: the ERC-20 allowance to Permit2 already exists; the owner signs a Permit2
 *   PermitSingle, relayed by `POST /api/permit2/activate`.
 */
export type PullAuthorization = "ERC2612_DIRECT" | "PERMIT2_ACCOUNT" | "PERMIT2";

/**
 * The owner never pays gas. ERC-4337 smart accounts (`ERC4337_PAYMASTER`) sign one
 * paymaster-sponsored UserOperation whose `calls` set both Permit2 allowances and
 * activate the spender. Code-less owners with an existing Permit2 allowance sign a PermitSingle
 * (`RELAYER`); with an EIP-2612 token they sign one permit to the spender (`EIP2612_PERMIT`).
 */
export type ApprovalPlan =
  | { strategy: "RELAYER"; authorization: "PERMIT2"; calls: null; sponsored: true }
  | {
      strategy: "EIP2612_PERMIT";
      authorization: "ERC2612_DIRECT";
      calls: null;
      sponsored: true;
      typedData: Erc2612PermitTypedData;
    }
  | {
      strategy: "ERC4337_PAYMASTER";
      authorization: "PERMIT2_ACCOUNT";
      calls: AccountCall[];
      sponsored: true;
      permit2Approval: Permit2AccountApproval;
    };

export class ApprovalPlanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApprovalPlanError";
  }
}

/** No gas-free path exists for this owner and token; the owner is never asked to self-pay. */
export class NoSponsoredApprovalError extends ApprovalPlanError {
  readonly code = "NO_SPONSORED_PATH";
  constructor(token: Address) {
    super(
      `No sponsored approval path for token ${getAddress(token)}: it has no EIP-2612 permit for this owner, ` +
        "and sponsored ERC-4337 is unavailable; raw 7702 signers must use /api/onboarding/delegate-plan",
    );
    this.name = "NoSponsoredApprovalError";
  }
}

function accountBatch(input: ApprovalPlanInput): { calls: AccountCall[]; permit2Approval: Permit2AccountApproval } {
  if (input.permit2Expiration === undefined) throw new ApprovalPlanError("Permit2 approval expiration missing");
  const expiration = uint48(input.permit2Expiration, "permit2Expiration");
  const calls = buildAccountAuthorizationCalls({
    token: input.token,
    permit2: input.permit2,
    spender: input.spender,
    amount: input.requiredAmount,
    expiration,
    currentErc20Allowance: input.currentAllowance,
  });
  return { calls, permit2Approval: { amount: input.requiredAmount, expiration } };
}

export function planApproval(input: ApprovalPlanInput): ApprovalPlan {
  finitePositiveUint160(input.requiredAmount, "requiredAmount");
  if (input.currentAllowance < 0n) throw new ApprovalPlanError("currentAllowance must be non-negative");
  if (!input.runtime.relayerReady) throw new ApprovalPlanError("Relayer unavailable: activation and pulls cannot run");

  // A 4337 owner is the smart account: it may not be deployed yet (no code), but it cannot
  // produce the ECDSA signature an EIP-2612 permit for its own address needs.
  const strategy: GasStrategy | null = selectGasStrategy(
    {
      ...input.wallet,
      existingPermit2Allowance: input.currentAllowance >= input.requiredAmount,
      erc2612PermitAvailable: input.erc2612 !== undefined && !input.wallet.supports4337,
    },
    input.runtime,
  );
  if (strategy === null) throw new NoSponsoredApprovalError(input.token);

  switch (strategy) {
    case "RELAYER":
      return { strategy, authorization: "PERMIT2", calls: null, sponsored: true };
    case "EIP2612_PERMIT":
      if (input.erc2612 === undefined) throw new ApprovalPlanError("EIP-2612 context missing");
      if (getAddress(input.erc2612.domain.verifyingContract) !== getAddress(input.token)) {
        throw new ApprovalPlanError("EIP-2612 context belongs to another token");
      }
      return {
        strategy,
        authorization: "ERC2612_DIRECT",
        calls: null,
        sponsored: true,
        typedData: erc2612PermitTypedData(input.erc2612, input.spender, input.requiredAmount),
      };
    case "ERC4337_PAYMASTER":
      return { strategy, authorization: "PERMIT2_ACCOUNT", sponsored: true, ...accountBatch(input) };
  }
}
