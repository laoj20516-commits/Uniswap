import { getAddress, type Address, type Hex } from "viem";
import { finitePositiveUint160 } from "../amount.js";
import type { BroadcastOutcome } from "../relayer/broadcast.js";
import { verifyErc2612PermitSignature, type Erc2612Context } from "./erc2612.js";

/** `BoundedSpender.activateErc2612Permit(owner, token, value, deadline, v, r, s)`. */
export interface Erc2612ActivationCall {
  token: Address;
  owner: Address;
  value: bigint;
  deadline: bigint;
  signature: Hex;
}

export interface Erc2612RelayInput {
  owner: Address;
  token: Address;
  value: bigint;
  deadline: bigint;
  signature: Hex;
}

export interface Erc2612RelayDeps {
  /** BoundedSpender: the permit's `spender` and the contract that relays it. */
  spender: Address;
  nowSeconds(): bigint;
  isTokenSupported(token: Address): Promise<boolean>;
  readContext(args: { token: Address; owner: Address; deadline: bigint }): Promise<Erc2612Context | null>;
  submitActivation(call: Erc2612ActivationCall): Promise<BroadcastOutcome>;
  waitForReceipt(hash: Hex): Promise<{ status: "success" | "reverted" }>;
}

export type Erc2612RelayResult =
  | { status: "CONFIRMED"; hash: Hex }
  | { status: "UNKNOWN"; hash?: Hex; error: string };

export class Erc2612RelayError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401,
  ) {
    super(message);
    this.name = "Erc2612RelayError";
  }
}

const SIGN_AGAIN = "the permit was not applied; ask the owner for a new signature";

/**
 * Activates the owner's single EIP-2612 signature `permit(owner, spender, value, …)` on
 * BoundedSpender, which then pulls with the ERC-20 allowance directly — no Permit2 step and no
 * owner gas. The contract only accepts a permit that executes inside the activation, so a
 * signature someone else already submitted (or a replay) fails and the owner must sign again.
 */
export async function relayErc2612Permit(deps: Erc2612RelayDeps, input: Erc2612RelayInput): Promise<Erc2612RelayResult> {
  const owner = getAddress(input.owner);
  const token = getAddress(input.token);
  finitePositiveUint160(input.value, "EIP-2612 value");
  if (input.deadline <= deps.nowSeconds()) throw new Erc2612RelayError("EIP-2612 permit deadline has passed", 400);
  if (!(await deps.isTokenSupported(token))) {
    throw new Erc2612RelayError(`Token ${token} is not configured on the spender`, 400);
  }

  const context = await deps.readContext({ token, owner, deadline: input.deadline });
  if (!context) throw new Erc2612RelayError("Token does not accept EIP-2612 permits from this owner", 400);
  if (!(await verifyErc2612PermitSignature(context, deps.spender, input.value, input.signature))) {
    throw new Erc2612RelayError("Invalid EIP-2612 permit signature", 401);
  }

  const outcome = await deps.submitActivation({
    token,
    owner,
    value: input.value,
    deadline: input.deadline,
    signature: input.signature,
  });
  if (outcome.kind === "rejected") {
    throw new Erc2612RelayError(`EIP-2612 activation rejected (${outcome.error}); ${SIGN_AGAIN}`, 400);
  }
  if (outcome.kind === "uncertain") {
    return { status: "UNKNOWN", error: outcome.error, ...(outcome.hash ? { hash: outcome.hash } : {}) };
  }

  let receipt: { status: "success" | "reverted" };
  try {
    receipt = await deps.waitForReceipt(outcome.hash);
  } catch (error) {
    return { status: "UNKNOWN", hash: outcome.hash, error: error instanceof Error ? error.message : String(error) };
  }
  if (receipt.status === "success") return { status: "CONFIRMED", hash: outcome.hash };
  throw new Erc2612RelayError(`EIP-2612 activation reverted in ${outcome.hash}; ${SIGN_AGAIN}`, 400);
}
