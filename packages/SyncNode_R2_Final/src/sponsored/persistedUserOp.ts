import { getAddress, type Address, type Hex } from "viem";
import type { PackedUserOperation } from "./executionEvidence.js";

/** JSON shape stored on `permit_plans.sponsor_signed_user_op` (bigints as decimal strings). */
export interface StoredPackedUserOp {
  sender: string;
  nonce: string;
  initCode: string;
  callData: string;
  accountGasLimits: string;
  preVerificationGas: string;
  gasFees: string;
  paymasterAndData: string;
  signature: string;
}

export function serializePackedUserOp(op: PackedUserOperation): string {
  const stored: StoredPackedUserOp = {
    sender: getAddress(op.sender),
    nonce: op.nonce.toString(),
    initCode: op.initCode,
    callData: op.callData,
    accountGasLimits: op.accountGasLimits,
    preVerificationGas: op.preVerificationGas.toString(),
    gasFees: op.gasFees,
    paymasterAndData: op.paymasterAndData,
    signature: op.signature,
  };
  return JSON.stringify(stored);
}

export function parsePackedUserOp(json: unknown): PackedUserOperation {
  const raw: unknown = typeof json === "string" ? JSON.parse(json) : json;
  if (typeof raw !== "object" || raw === null) throw new Error("Corrupt signed UserOperation");
  const sender = Reflect.get(raw, "sender");
  const nonce = Reflect.get(raw, "nonce");
  const initCode = Reflect.get(raw, "initCode");
  const callData = Reflect.get(raw, "callData");
  const accountGasLimits = Reflect.get(raw, "accountGasLimits");
  const preVerificationGas = Reflect.get(raw, "preVerificationGas");
  const gasFees = Reflect.get(raw, "gasFees");
  const paymasterAndData = Reflect.get(raw, "paymasterAndData");
  const signature = Reflect.get(raw, "signature");
  if (
    typeof sender !== "string" ||
    typeof nonce !== "string" ||
    !/^\d+$/.test(nonce) ||
    typeof initCode !== "string" ||
    typeof callData !== "string" ||
    typeof accountGasLimits !== "string" ||
    typeof preVerificationGas !== "string" ||
    !/^\d+$/.test(preVerificationGas) ||
    typeof gasFees !== "string" ||
    typeof paymasterAndData !== "string" ||
    typeof signature !== "string" ||
    !signature.startsWith("0x")
  ) {
    throw new Error("Corrupt signed UserOperation fields");
  }
  return {
    sender: getAddress(sender) as Address,
    nonce: BigInt(nonce),
    initCode: initCode as Hex,
    callData: callData as Hex,
    accountGasLimits: accountGasLimits as Hex,
    preVerificationGas: BigInt(preVerificationGas),
    gasFees: gasFees as Hex,
    paymasterAndData: paymasterAndData as Hex,
    signature: signature as Hex,
  };
}

/** True when the persisted op carries a controller signature (not a placeholder). */
export function isSignedPackedUserOp(op: PackedUserOperation): boolean {
  return op.signature !== "0x" && op.signature.length >= 132;
}
