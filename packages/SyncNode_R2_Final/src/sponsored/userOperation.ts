import {
  concat,
  decodeAbiParameters,
  encodeAbiParameters,
  getAddress,
  isAddress,
  keccak256,
  pad,
  parseAbiParameters,
  size,
  slice,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { z } from "zod";

const hexData = z.string().regex(/^0x([0-9a-fA-F]{2})*$/);
const hexQuantity = z.string().regex(/^0x[0-9a-fA-F]{1,64}$/);
const address = z.string().refine((value) => isAddress(value, { strict: false }));

/** The factory call deploying `sender` inside the UserOperation (v0.7 `factory` / `factoryData`). */
export interface AccountDeployment {
  factory: Address;
  data: Hex;
}

/**
 * EntryPoint v0.7 UserOperation in bundler-RPC (unpacked) form. Level 2 accounts are plain contract
 * accounts: an EIP-7702 `eip7702Auth` or `authorization` field is refused, as are v0.6 fields.
 */
const userOperationV07 = z
  .object({
    sender: address,
    nonce: hexQuantity,
    callData: hexData,
    factory: address.nullish(),
    factoryData: hexData.nullish(),
    callGasLimit: hexQuantity.optional(),
    verificationGasLimit: hexQuantity.optional(),
    preVerificationGas: hexQuantity.optional(),
    maxFeePerGas: hexQuantity.optional(),
    maxPriorityFeePerGas: hexQuantity.optional(),
    paymaster: address.nullish(),
    paymasterVerificationGasLimit: hexQuantity.nullish(),
    paymasterPostOpGasLimit: hexQuantity.nullish(),
    paymasterData: hexData.nullish(),
  })
  .passthrough();

export interface UserOperation {
  sender: Address;
  nonce: bigint;
  callData: Hex;
  /** The factory deploying `sender` in this operation; absent when the account already exists. */
  deployment?: AccountDeployment;
  /** The paymaster the request already names (a final request after a stub); absent on a first stub. */
  paymaster?: Address;
  callGasLimit?: bigint;
  verificationGasLimit?: bigint;
  preVerificationGas?: bigint;
  maxFeePerGas?: bigint;
  maxPriorityFeePerGas?: bigint;
  paymasterVerificationGasLimit?: bigint;
  paymasterPostOpGasLimit?: bigint;
  /** What the operation carries for the paymaster (stub or final); never trusted, only verified. */
  paymasterData?: Hex;
}

export type UserOperationRefusal = "ENTRYPOINT_FORMAT_UNSUPPORTED" | "MALFORMED_USER_OPERATION";

export type ParsedUserOperation =
  | { ok: true; userOp: UserOperation }
  | { ok: false; code: UserOperationRefusal; message: string };

/** v0.6 wire fields and EIP-7702 authorizations; a request carrying any of them is refused, not translated. */
const FOREIGN_FIELDS = ["initCode", "paymasterAndData", "eip7702Auth", "authorization"] as const;

function quantity(value: string | null | undefined): bigint | undefined {
  return value === undefined || value === null ? undefined : BigInt(value);
}

function lowerHex(value: string): Hex {
  return `0x${value.slice(2).toLowerCase()}`;
}

/** Parses the UserOperation of an ERC-7677 request (EntryPoint v0.7 wire format only). */
export function parseUserOperation(value: unknown): ParsedUserOperation {
  if (typeof value !== "object" || value === null) {
    return { ok: false, code: "MALFORMED_USER_OPERATION", message: "UserOperation is not an object" };
  }
  if (FOREIGN_FIELDS.some((field) => field in value)) {
    return {
      ok: false,
      code: "ENTRYPOINT_FORMAT_UNSUPPORTED",
      message: "EntryPoint v0.7 takes a v0.7 UserOperation without v0.6 fields or EIP-7702 authorizations",
    };
  }
  const parsed = userOperationV07.safeParse(value);
  if (!parsed.success) return { ok: false, code: "MALFORMED_USER_OPERATION", message: "Malformed v0.7 UserOperation" };
  const op = parsed.data;
  const userOp: UserOperation = { sender: getAddress(op.sender), nonce: BigInt(op.nonce), callData: lowerHex(op.callData) };
  if (op.factory) userOp.deployment = { factory: getAddress(op.factory), data: lowerHex(op.factoryData ?? "0x") };
  else if (op.factoryData && op.factoryData !== "0x") {
    return { ok: false, code: "MALFORMED_USER_OPERATION", message: "factoryData without a factory" };
  }
  if (op.paymaster) userOp.paymaster = getAddress(op.paymaster);
  const callGasLimit = quantity(op.callGasLimit);
  const verificationGasLimit = quantity(op.verificationGasLimit);
  const preVerificationGas = quantity(op.preVerificationGas);
  const maxFeePerGas = quantity(op.maxFeePerGas);
  const maxPriorityFeePerGas = quantity(op.maxPriorityFeePerGas);
  const paymasterVerificationGasLimit = quantity(op.paymasterVerificationGasLimit);
  const paymasterPostOpGasLimit = quantity(op.paymasterPostOpGasLimit);
  if (callGasLimit !== undefined) userOp.callGasLimit = callGasLimit;
  if (verificationGasLimit !== undefined) userOp.verificationGasLimit = verificationGasLimit;
  if (preVerificationGas !== undefined) userOp.preVerificationGas = preVerificationGas;
  if (maxFeePerGas !== undefined) userOp.maxFeePerGas = maxFeePerGas;
  if (maxPriorityFeePerGas !== undefined) userOp.maxPriorityFeePerGas = maxPriorityFeePerGas;
  if (paymasterVerificationGasLimit !== undefined) userOp.paymasterVerificationGasLimit = paymasterVerificationGasLimit;
  if (paymasterPostOpGasLimit !== undefined) userOp.paymasterPostOpGasLimit = paymasterPostOpGasLimit;
  if (op.paymasterData) userOp.paymasterData = lowerHex(op.paymasterData);
  return { ok: true, userOp };
}

/** A UserOperation with every field the paymaster signature and the EntryPoint hash cover. */
export interface SignableUserOperation {
  sender: Address;
  nonce: bigint;
  deployment?: AccountDeployment;
  callData: Hex;
  callGasLimit: bigint;
  verificationGasLimit: bigint;
  preVerificationGas: bigint;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
  paymasterVerificationGasLimit: bigint;
  paymasterPostOpGasLimit: bigint;
}

/** The final request must carry every gas field: the paymaster signs over all of them. */
export function signableUserOperation(op: UserOperation): SignableUserOperation | null {
  if (
    op.callGasLimit === undefined ||
    op.verificationGasLimit === undefined ||
    op.preVerificationGas === undefined ||
    op.maxFeePerGas === undefined ||
    op.maxPriorityFeePerGas === undefined ||
    op.paymasterVerificationGasLimit === undefined ||
    op.paymasterPostOpGasLimit === undefined
  ) {
    return null;
  }
  return {
    sender: op.sender,
    nonce: op.nonce,
    ...(op.deployment ? { deployment: op.deployment } : {}),
    callData: op.callData,
    callGasLimit: op.callGasLimit,
    verificationGasLimit: op.verificationGasLimit,
    preVerificationGas: op.preVerificationGas,
    maxFeePerGas: op.maxFeePerGas,
    maxPriorityFeePerGas: op.maxPriorityFeePerGas,
    paymasterVerificationGasLimit: op.paymasterVerificationGasLimit,
    paymasterPostOpGasLimit: op.paymasterPostOpGasLimit,
  };
}

/**
 * Most the EntryPoint can charge the paymaster for this UserOperation (v0.7): (preVerification +
 * verification + call + paymaster verification + postOp gas) × maxFeePerGas.
 */
export function maxUserOperationCost(op: SignableUserOperation): bigint {
  const gas =
    op.preVerificationGas +
    op.verificationGasLimit +
    op.callGasLimit +
    op.paymasterVerificationGasLimit +
    op.paymasterPostOpGasLimit;
  return gas * op.maxFeePerGas;
}

/** Two uint128 packed into one word, high first (`accountGasLimits`, `gasFees`, paymaster gas limits). */
export function packUint128Pair(high: bigint, low: bigint): Hex {
  const limit = 2n ** 128n;
  if (high < 0n || high >= limit || low < 0n || low >= limit) throw new Error("Value does not fit uint128");
  return pad(toHex((high << 128n) | low), { size: 32 });
}

/** v0.7 `initCode`: factory ++ factoryData, or empty when the account exists. */
export function initCodeOf(op: { deployment?: AccountDeployment }): Hex {
  return op.deployment ? concat([op.deployment.factory, op.deployment.data]) : "0x";
}

const paymasterHashParameters = parseAbiParameters(
  "address sender, uint256 nonce, bytes32 initCodeHash, bytes32 callDataHash, bytes32 accountGasLimits, " +
    "uint256 paymasterGasLimits, uint256 preVerificationGas, bytes32 gasFees, uint256 chainId, address paymaster, " +
    "uint48 validUntil, uint48 validAfter",
);

/**
 * `SponsoredPlanPaymaster.getHash(userOp, validUntil, validAfter)`: every UserOperation field except
 * the signature and the paymaster's own signature, bound to chain and paymaster. The backend signs
 * its EIP-191 message form.
 */
export function sponsorPaymasterHash(args: {
  op: SignableUserOperation;
  chainId: number;
  paymaster: Address;
  validUntil: number;
  validAfter: number;
}): Hex {
  const { op } = args;
  return keccak256(
    encodeAbiParameters(paymasterHashParameters, [
      getAddress(op.sender),
      op.nonce,
      keccak256(initCodeOf(op)),
      keccak256(op.callData),
      packUint128Pair(op.verificationGasLimit, op.callGasLimit),
      BigInt(packUint128Pair(op.paymasterVerificationGasLimit, op.paymasterPostOpGasLimit)),
      op.preVerificationGas,
      packUint128Pair(op.maxPriorityFeePerGas, op.maxFeePerGas),
      BigInt(args.chainId),
      getAddress(args.paymaster),
      args.validUntil,
      args.validAfter,
    ]),
  );
}

const validityParameters = parseAbiParameters("uint48 validUntil, uint48 validAfter");

/** `paymasterData` for SponsoredPlanPaymaster: abi.encode(validUntil, validAfter) ++ 65-byte signature. */
export function encodeSponsorPaymasterData(args: { validUntil: number; validAfter: number; signature: Hex }): Hex {
  return concat([encodeAbiParameters(validityParameters, [args.validUntil, args.validAfter]), args.signature]);
}

/** Inverse of `encodeSponsorPaymasterData`; null unless exactly 64 bytes of validity + a 65-byte signature. */
export function decodeSponsorPaymasterData(data: Hex): { validUntil: number; validAfter: number; signature: Hex } | null {
  if (size(data) !== 64 + 65) return null;
  const [validUntil, validAfter] = decodeAbiParameters(validityParameters, slice(data, 0, 64));
  return { validUntil, validAfter, signature: slice(data, 64) };
}

/**
 * A well-formed but invalid 65-byte signature for stub data: same length and the same `ecrecover`
 * cost as a real one, so gas estimation matches the final operation.
 */
export const STUB_SIGNATURE: Hex = concat([pad("0x01", { size: 32 }), pad("0x01", { size: 32 }), "0x1b"]);
