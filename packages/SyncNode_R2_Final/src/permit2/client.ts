import {
  createPublicClient,
  encodeFunctionData,
  getAddress,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { sepolia } from "viem/chains";
import { readErc20Allowance } from "../approval.js";
import { boundedSpenderAbi } from "../relayer/abi.js";
import { rpcTransport, type RpcEndpoints } from "../rpc.js";
import type { PermitBatch, PermitDetails, PermitSingle } from "../types.js";
import { pullSourceFromChain, type SpenderPullState } from "./ownerControls.js";
import { validatePermitBatch, validatePermitSingle } from "./typedData.js";

const SECONDS_PER_DAY = 86_400n;

export const allowanceTransferAbi = [
  {
    type: "function",
    name: "allowance",
    stateMutability: "view",
    inputs: [
      { name: "user", type: "address" },
      { name: "token", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [
      { name: "amount", type: "uint160" },
      { name: "expiration", type: "uint48" },
      { name: "nonce", type: "uint48" },
    ],
  },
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
  {
    type: "function",
    name: "lockdown",
    stateMutability: "nonpayable",
    inputs: [
      {
        name: "approvals",
        type: "tuple[]",
        components: [
          { name: "token", type: "address" },
          { name: "spender", type: "address" },
        ],
      },
    ],
    outputs: [],
  },
] as const;

/**
 * Sepolia reads issued in the same tick are aggregated into one Multicall3 `eth_call`: a status read
 * fans out to ~8 contract reads, which as separate requests trip the RPC's per-second rate limit.
 */
export function createPermit2PublicClient(rpc: RpcEndpoints, chainId: number): PublicClient {
  if (chainId !== sepolia.id) {
    return createPublicClient({ transport: rpcTransport(rpc) }) as PublicClient;
  }
  return createPublicClient({ chain: sepolia, batch: { multicall: true }, transport: rpcTransport(rpc) });
}

export async function readPermit2Allowance(args: {
  client: PublicClient;
  permit2: Address;
  owner: Address;
  token: Address;
  spender: Address;
}): Promise<PermitDetails> {
  const [amount, expiration, nonce] = await args.client.readContract({
    address: args.permit2,
    abi: allowanceTransferAbi,
    functionName: "allowance",
    args: [getAddress(args.owner), getAddress(args.token), getAddress(args.spender)],
  });

  return {
    token: getAddress(args.token),
    amount,
    expiration: BigInt(expiration),
    nonce: BigInt(nonce),
  };
}

export function buildPermitSingleMessage(input: PermitSingle): PermitSingle {
  return validatePermitSingle(input);
}

export function buildPermitBatchMessage(input: PermitBatch): PermitBatch {
  return validatePermitBatch(input);
}

export function buildLockdownCalldata(pairs: Array<{ token: Address; spender: Address }>): Hex {
  if (pairs.length === 0) throw new Error("lockdown pairs cannot be empty");
  return encodeFunctionData({
    abi: allowanceTransferAbi,
    functionName: "lockdown",
    args: [pairs.map((p) => ({ token: getAddress(p.token), spender: getAddress(p.spender) }))],
  });
}

/** Owner-signed kill switch: blocks this spender's pulls of `token` but leaves the Permit2 allowance. */
export function buildSetTokenDisabledCalldata(token: Address, disabled: boolean): Hex {
  return encodeFunctionData({
    abi: boundedSpenderAbi,
    functionName: "setTokenDisabled",
    args: [getAddress(token), disabled],
  });
}

/** `[maxPerPull, maxPerDay]` in raw units, shared by every token this spender serves. */
export async function readSpenderLimits(args: {
  client: PublicClient;
  spender: Address;
}): Promise<readonly [bigint, bigint]> {
  const contract = { address: getAddress(args.spender), abi: boundedSpenderAbi } as const;
  return Promise.all([
    args.client.readContract({ ...contract, functionName: "MAX_PER_PULL" }),
    args.client.readContract({ ...contract, functionName: "MAX_PER_DAY" }),
  ]);
}

/** Reads every on-chain input that bounds `pull()`; day index uses chain time, not the server clock. */
export async function readSpenderPullState(args: {
  client: PublicClient;
  permit2: Address;
  spender: Address;
  owner: Address;
  token: Address;
}): Promise<SpenderPullState> {
  const owner = getAddress(args.owner);
  const token = getAddress(args.token);
  const spender = getAddress(args.spender);
  const block = await args.client.getBlock({ blockTag: "latest" });
  const day = block.timestamp / SECONDS_PER_DAY;
  const contract = { address: spender, abi: boundedSpenderAbi } as const;

  const [
    source,
    permit2Allowance,
    erc20Allowance,
    erc20Expiration,
    remainingLifetime,
    spentToday,
    tokenDisabled,
    [maxPerPull, maxPerDay],
  ] = await Promise.all([
    args.client.readContract({ ...contract, functionName: "pullSource", args: [owner, token] }),
    readPermit2Allowance({ client: args.client, permit2: args.permit2, owner, token, spender }),
    readErc20Allowance({ client: args.client, token, owner, spender }),
    args.client.readContract({ ...contract, functionName: "erc2612AuthorizationExpiry", args: [owner, token] }),
    args.client.readContract({ ...contract, functionName: "remainingLifetime", args: [owner, token] }),
    args.client.readContract({ ...contract, functionName: "spentByDay", args: [owner, token, day] }),
    args.client.readContract({ ...contract, functionName: "tokenDisabled", args: [owner, token] }),
    readSpenderLimits({ client: args.client, spender }),
  ]);

  return {
    source: pullSourceFromChain(source),
    permit2Amount: permit2Allowance.amount,
    permit2Expiration: permit2Allowance.expiration,
    permit2Nonce: permit2Allowance.nonce,
    erc20Allowance,
    erc20Expiration: BigInt(erc20Expiration),
    remainingLifetime,
    spentToday,
    maxPerPull,
    maxPerDay,
    tokenDisabled,
    chainTimestamp: block.timestamp,
  };
}
