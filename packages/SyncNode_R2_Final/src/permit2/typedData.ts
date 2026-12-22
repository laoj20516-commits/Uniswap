import type { Address, PermitBatch, PermitDetails, PermitSingle } from "../types.js";
import { finitePositiveUint160, uint48, uint256 } from "../amount.js";

export const PERMIT_DETAILS_TYPES = [
  { name: "token", type: "address" },
  { name: "amount", type: "uint160" },
  { name: "expiration", type: "uint48" },
  { name: "nonce", type: "uint48" },
] as const;

export const PERMIT_SINGLE_TYPES = {
  PermitDetails: PERMIT_DETAILS_TYPES,
  PermitSingle: [
    { name: "details", type: "PermitDetails" },
    { name: "spender", type: "address" },
    { name: "sigDeadline", type: "uint256" },
  ],
} as const;

export const PERMIT_BATCH_TYPES = {
  PermitDetails: PERMIT_DETAILS_TYPES,
  PermitBatch: [
    { name: "details", type: "PermitDetails[]" },
    { name: "spender", type: "address" },
    { name: "sigDeadline", type: "uint256" },
  ],
} as const;

export function validatePermitSingle(permit: PermitSingle): PermitSingle {
  finitePositiveUint160(permit.details.amount, "Permit2 amount");
  uint48(permit.details.expiration, "Permit2 expiration");
  uint48(permit.details.nonce, "Permit2 nonce");
  uint256(permit.sigDeadline, "Permit2 sigDeadline");
  if (permit.sigDeadline === 0n) throw new RangeError("sigDeadline must be positive");
  return permit;
}

export function validatePermitBatch(permit: PermitBatch): PermitBatch {
  if (permit.details.length === 0) throw new Error("PermitBatch cannot be empty");
  for (const details of permit.details) {
    finitePositiveUint160(details.amount, "Permit2 amount");
    uint48(details.expiration, "Permit2 expiration");
    uint48(details.nonce, "Permit2 nonce");
  }
  uint256(permit.sigDeadline, "Permit2 sigDeadline");
  if (permit.sigDeadline === 0n) throw new RangeError("sigDeadline must be positive");
  return permit;
}

/**
 * viem/abitype maps uint48 to `number`; PermitDetails keeps bigint internally.
 * uint48 always fits in a JS safe integer, so the conversion is lossless once bounds-checked.
 */
function toViemPermitDetails(details: PermitDetails) {
  return {
    token: details.token,
    amount: details.amount,
    expiration: Number(uint48(details.expiration, "Permit2 expiration")),
    nonce: Number(uint48(details.nonce, "Permit2 nonce")),
  };
}

export function toViemPermitSingle(permit: PermitSingle) {
  const valid = validatePermitSingle(permit);
  return {
    details: toViemPermitDetails(valid.details),
    spender: valid.spender,
    sigDeadline: valid.sigDeadline,
  };
}

export function toViemPermitBatch(permit: PermitBatch) {
  const valid = validatePermitBatch(permit);
  return {
    details: valid.details.map(toViemPermitDetails),
    spender: valid.spender,
    sigDeadline: valid.sigDeadline,
  };
}

export function permit2Domain(chainId: number, permit2: Address) {
  return {
    name: "Permit2",
    chainId,
    verifyingContract: permit2,
  } as const;
}
