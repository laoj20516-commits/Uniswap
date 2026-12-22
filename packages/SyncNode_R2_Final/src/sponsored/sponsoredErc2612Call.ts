import { encodeFunctionData, getAddress, hexToSignature, type Address, type Hex } from "viem";
import { boundedSpenderAbi } from "../relayer/abi.js";
import type { SponsoredCall } from "./plan.js";

/** Splits a 65-byte EIP-2612 signature into the `(v,r,s)` `activateErc2612Permit` expects. */
export function splitErc2612Signature(signature: Hex): { v: number; r: Hex; s: Hex } {
  const { v, r, s } = hexToSignature(signature);
  if (v === undefined || r === undefined || s === undefined) {
    throw new Error("EIP-2612 signature must be a 65-byte ECDSA signature");
  }
  return { v: Number(v), r, s };
}

/**
 * The single call the project Executor must execute: BoundedSpender runs `token.permit` inside
 * this function — do not call `permit` first or the nonce is consumed and activation fails.
 */
export function buildActivateErc2612SponsoredCall(args: {
  spender: Address;
  owner: Address;
  token: Address;
  value: bigint;
  deadline: bigint;
  signature: Hex;
}): SponsoredCall {
  const { v, r, s } = splitErc2612Signature(args.signature);
  return {
    to: getAddress(args.spender),
    value: 0n,
    kind: "ACTIVATE_ERC2612",
    data: encodeFunctionData({
      abi: boundedSpenderAbi,
      functionName: "activateErc2612Permit",
      args: [getAddress(args.owner), getAddress(args.token), args.value, args.deadline, v, r, s],
    }),
  };
}
