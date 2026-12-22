import { encodeFunctionData, getAddress, parseAbi, type Address, type Hex, type PublicClient } from "viem";
import { uint256 } from "./amount.js";

const erc20Abi = parseAbi([
  "function approve(address spender,uint256 amount) returns (bool)",
  "function allowance(address owner,address spender) view returns (uint256)",
]);

export interface ApprovalTransaction {
  to: Address;
  data: Hex;
  value: bigint;
}

export function buildERC20Approval(token: Address, spender: Address, amount: bigint): ApprovalTransaction {
  uint256(amount, "ERC20 approval amount");
  return {
    to: getAddress(token),
    data: encodeFunctionData({
      abi: erc20Abi,
      functionName: "approve",
      args: [getAddress(spender), amount],
    }),
    value: 0n,
  };
}

export async function readErc20Allowance(args: {
  client: PublicClient;
  token: Address;
  owner: Address;
  spender: Address;
}): Promise<bigint> {
  return args.client.readContract({
    address: getAddress(args.token),
    abi: erc20Abi,
    functionName: "allowance",
    args: [getAddress(args.owner), getAddress(args.spender)],
  });
}
