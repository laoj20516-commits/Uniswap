import { encodeFunctionData, getAddress, type Address } from "viem";
import { finitePositiveUint160, uint48 } from "../amount.js";
import { buildERC20Approval, type ApprovalTransaction } from "../approval.js";
import { allowanceTransferAbi, buildLockdownCalldata, buildSetTokenDisabledCalldata } from "../permit2/client.js";
import { boundedSpenderAbi } from "../relayer/abi.js";

/** One call the owner's account executes (ERC-4337 smart account or wallet-managed batch). */
export type AccountCall = ApprovalTransaction;

/** The Permit2 allowance the account batch grants BoundedSpender. */
export interface Permit2AccountApproval {
  amount: bigint;
  expiration: bigint;
}

/**
 * The owner's whole authorization as one account batch — no Permit2 signature:
 * `[token.approve(Permit2, amount)]`, `Permit2.approve(token, spender, amount, expiration)`,
 * `spender.activatePermit2Allowance(token)`. An ERC-20 allowance to Permit2 that already covers
 * `amount` is left untouched, so other Permit2 spenders (e.g. Uniswap) keep working. Amounts are
 * exact: an unlimited (uint160 max) amount is refused.
 */
export function buildAccountAuthorizationCalls(args: {
  token: Address;
  permit2: Address;
  spender: Address;
  amount: bigint;
  expiration: bigint;
  /** ERC-20 `allowance(owner, Permit2)` now. */
  currentErc20Allowance: bigint;
}): AccountCall[] {
  finitePositiveUint160(args.amount, "Permit2 approval amount");
  uint48(args.expiration, "Permit2 approval expiration");
  const token = getAddress(args.token);
  const permit2 = getAddress(args.permit2);
  const spender = getAddress(args.spender);

  const calls: AccountCall[] = [];
  if (args.currentErc20Allowance < args.amount) {
    // USDT-style tokens revert when a non-zero allowance is changed to another non-zero value.
    if (args.currentErc20Allowance > 0n) calls.push(buildERC20Approval(token, permit2, 0n));
    calls.push(buildERC20Approval(token, permit2, args.amount));
  }
  calls.push({
    to: permit2,
    data: encodeFunctionData({
      abi: allowanceTransferAbi,
      functionName: "approve",
      args: [token, spender, args.amount, Number(args.expiration)],
    }),
    value: 0n,
  });
  calls.push({
    to: spender,
    data: encodeFunctionData({ abi: boundedSpenderAbi, functionName: "activatePermit2Allowance", args: [token] }),
    value: 0n,
  });
  return calls;
}

/**
 * Stops this spender for `token` from the owner's account: kill switch + Permit2 lockdown for this
 * spender only. The ERC-20 allowance to Permit2 is deliberately kept — zeroing it would also cut
 * every other Permit2 spender the owner uses.
 */
export function buildAccountRevocationCalls(args: { token: Address; permit2: Address; spender: Address }): AccountCall[] {
  const token = getAddress(args.token);
  const spender = getAddress(args.spender);
  return [
    { to: spender, data: buildSetTokenDisabledCalldata(token, true), value: 0n },
    { to: getAddress(args.permit2), data: buildLockdownCalldata([{ token, spender }]), value: 0n },
  ];
}
