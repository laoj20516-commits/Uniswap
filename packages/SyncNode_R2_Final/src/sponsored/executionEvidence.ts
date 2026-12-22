import {
  concat,
  decodeFunctionData,
  encodeAbiParameters,
  getAddress,
  isAddressEqual,
  keccak256,
  parseAbiParameters,
  size,
  slice,
  type Address,
  type Hex,
} from "viem";
import { entryPoint07Abi } from "viem/account-abstraction";
import { AccountRefusal, controlledAccountFactoryData, decodeControlledAccountCalls } from "./accounts.js";
import { compareCanonicalCalls } from "./callsEquality.js";
import type { SponsoredCall } from "./plan.js";
import { initCodeOf, packUint128Pair, type SignableUserOperation } from "./userOperation.js";

/** EntryPoint v0.7 `PackedUserOperation` as it appears in `handleOps` calldata. */
export interface PackedUserOperation {
  sender: Address;
  nonce: bigint;
  initCode: Hex;
  callData: Hex;
  accountGasLimits: Hex;
  preVerificationGas: bigint;
  gasFees: Hex;
  paymasterAndData: Hex;
  signature: Hex;
}

const packParameters = parseAbiParameters(
  "address sender, uint256 nonce, bytes32 initCodeHash, bytes32 callDataHash, bytes32 accountGasLimits, " +
    "uint256 preVerificationGas, bytes32 gasFees, bytes32 paymasterAndDataHash",
);

/** `EntryPoint.getUserOpHash` (v0.7): keccak(abi.encode(keccak(pack(op)), entryPoint, chainId)). */
export function packedUserOperationHash(op: PackedUserOperation, entryPoint: Address, chainId: number): Hex {
  const packed = keccak256(
    encodeAbiParameters(packParameters, [
      getAddress(op.sender),
      op.nonce,
      keccak256(op.initCode),
      keccak256(op.callData),
      op.accountGasLimits,
      op.preVerificationGas,
      op.gasFees,
      keccak256(op.paymasterAndData),
    ]),
  );
  return keccak256(
    encodeAbiParameters(parseAbiParameters("bytes32, address, uint256"), [packed, getAddress(entryPoint), BigInt(chainId)]),
  );
}

/** `EntryPoint.getUserOpHash` (v0.7) of `op` carrying `paymasterData` from `paymaster` (any signature). */
export function sponsoredUserOperationHash(args: {
  op: SignableUserOperation;
  paymaster: Address;
  paymasterData: Hex;
  entryPoint: Address;
  chainId: number;
}): Hex {
  const { op } = args;
  return packedUserOperationHash(
    {
      sender: op.sender,
      nonce: op.nonce,
      initCode: initCodeOf(op),
      callData: op.callData,
      accountGasLimits: packUint128Pair(op.verificationGasLimit, op.callGasLimit),
      preVerificationGas: op.preVerificationGas,
      gasFees: packUint128Pair(op.maxPriorityFeePerGas, op.maxFeePerGas),
      paymasterAndData: concat([
        getAddress(args.paymaster),
        packUint128Pair(op.paymasterVerificationGasLimit, op.paymasterPostOpGasLimit),
        args.paymasterData,
      ]),
      signature: "0x",
    },
    args.entryPoint,
    args.chainId,
  );
}

/** Offsets of `UserOperationLib`: paymaster(20) | verificationGas(16) | postOpGas(16) | data. */
const PAYMASTER_DATA_OFFSET = 52;

export interface ExecutionExpectation {
  chainId: number;
  entryPoint: Address;
  sender: Address;
  nonce: bigint;
  /** `UserOperationEvent.userOpHash` the chain emitted for this sender and nonce. */
  userOpHash: Hex;
  controller: Address;
  factory: Address;
  paymaster: Address;
  calls: readonly SponsoredCall[];
}

/**
 * Independent check of what actually executed, from the bundle transaction itself rather than the
 * event alone: the transaction calls `handleOps` on the plan's EntryPoint (aggregated bundles and
 * wrapper contracts are refused), it holds exactly one operation for the plan's sender and nonce, that
 * operation hashes to the emitted `userOpHash`, its paymaster is ours, its initCode is empty or
 * exactly `factory.createAccount(controller, 0)`, and its callData executes exactly the plan's calls.
 */
export function verifyExecutedUserOperation(
  tx: { to: Address | null; input: Hex },
  expected: ExecutionExpectation,
): { ok: true } | { mismatch: string } {
  if (tx.to === null || !isAddressEqual(tx.to, expected.entryPoint)) {
    return { mismatch: "the bundle transaction does not call the plan's EntryPoint directly" };
  }
  let decoded;
  try {
    decoded = decodeFunctionData({ abi: entryPoint07Abi, data: tx.input });
  } catch {
    return { mismatch: "the bundle transaction is not an EntryPoint call" };
  }
  if (decoded.functionName !== "handleOps") {
    return { mismatch: `the bundle transaction calls ${decoded.functionName}, not handleOps` };
  }
  const [ops] = decoded.args;
  const matching = ops.filter((op) => isAddressEqual(op.sender, expected.sender) && op.nonce === expected.nonce);
  if (matching.length !== 1) return { mismatch: `the bundle holds ${matching.length} operations for the plan's sender and nonce` };
  const [op] = matching;
  if (op === undefined) return { mismatch: "no operation for the plan's sender and nonce" };

  if (packedUserOperationHash(op, expected.entryPoint, expected.chainId) !== expected.userOpHash.toLowerCase()) {
    return { mismatch: "the executed operation does not hash to the emitted userOpHash" };
  }
  if (size(op.paymasterAndData) < PAYMASTER_DATA_OFFSET) return { mismatch: "the executed operation has no paymaster" };
  const paymaster = getAddress(slice(op.paymasterAndData, 0, 20));
  if (!isAddressEqual(paymaster, expected.paymaster)) return { mismatch: `the executed operation was paid by ${paymaster}` };
  if (op.initCode !== "0x") {
    const expectedInitCode = `${expected.factory}${controlledAccountFactoryData(expected.controller).slice(2)}`.toLowerCase();
    if (op.initCode.toLowerCase() !== expectedInitCode) return { mismatch: "the executed initCode is not createAccount(controller, 0)" };
  }
  try {
    const mismatch = compareCanonicalCalls(expected.calls, decodeControlledAccountCalls(op.callData));
    if (mismatch !== null) return { mismatch: `executed calls differ from the plan (${mismatch.code})` };
  } catch (error) {
    if (error instanceof AccountRefusal) return { mismatch: `executed callData: ${error.code}` };
    throw error;
  }
  return { ok: true };
}
