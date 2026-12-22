import { decodeFunctionData, encodeFunctionData, getAddress, toFunctionSelector, type Address, type Hex } from "viem";
import type { CanonicalCall } from "./accountAdapter.js";

const activateByOwnerAbi = [
  {
    type: "function",
    name: "activateByOwner",
    stateMutability: "nonpayable",
    inputs: [{ name: "expectedPolicyHash", type: "bytes32" }],
    outputs: [],
  },
] as const;

const erc20ApproveAbi = [
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
  },
] as const;

const permit2ApproveAbi = [
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "token", type: "address" },
      { name: "spender", type: "address" },
      { name: "amount", type: "uint160" },
      { name: "expiration", type: "uint48" },
    ],
    outputs: [],
  },
] as const;

/**
 * Builds the exact Level 3 activation batch:
 * ERC-20 approve(Permit2) → Permit2.approve(spender) → spender.activateByOwner(policyHash).
 * Activation itself never creates allowances — the wallet must run this whole batch under user auth.
 */
export function buildLevel3ActivationCalls(args: {
  token: Address;
  permit2: Address;
  spender: Address;
  lifetimeBudget: bigint;
  permit2Expiration: number;
  policyHash: Hex;
}): readonly CanonicalCall[] {
  const token = getAddress(args.token);
  const permit2 = getAddress(args.permit2);
  const spender = getAddress(args.spender);
  return [
    {
      to: token,
      value: 0n,
      data: encodeFunctionData({
        abi: erc20ApproveAbi,
        functionName: "approve",
        args: [permit2, args.lifetimeBudget],
      }),
    },
    {
      to: permit2,
      value: 0n,
      data: encodeFunctionData({
        abi: permit2ApproveAbi,
        functionName: "approve",
        args: [token, spender, args.lifetimeBudget, args.permit2Expiration],
      }),
    },
    {
      to: spender,
      value: 0n,
      data: encodeFunctionData({
        abi: activateByOwnerAbi,
        functionName: "activateByOwner",
        args: [args.policyHash],
      }),
    },
  ];
}

/** Selector for activateByOwner(bytes32). */
export const ACTIVATE_BY_OWNER_SELECTOR = toFunctionSelector("activateByOwner(bytes32)");

export function isActivateByOwnerCalldata(data: Hex): boolean {
  return data.slice(0, 10).toLowerCase() === ACTIVATE_BY_OWNER_SELECTOR.toLowerCase();
}

/** Returns the policy hash named by activateByOwner calldata, or null if the calldata is not that call. */
export function decodeActivateByOwnerPolicyHash(data: Hex): Hex | null {
  if (!isActivateByOwnerCalldata(data)) return null;
  try {
    const decoded = decodeFunctionData({ abi: activateByOwnerAbi, data });
    return decoded.args[0];
  } catch {
    return null;
  }
}
