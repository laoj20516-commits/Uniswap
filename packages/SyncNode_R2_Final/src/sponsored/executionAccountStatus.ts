import { encodeFunctionData, getAddress, isAddressEqual, keccak256, type Address, type Hex } from "viem";
import { computePullCapacity, type PullLimit, type SpenderPullState } from "../permit2/ownerControls.js";
import { AccountRefusal, controlled4337AccountAbi, predictControlledAccount, type Level2Binding } from "./accounts.js";

export interface ExecutionAccountReads {
  getCode(account: Address): Promise<Hex | undefined>;
  accountController(account: Address): Promise<Address>;
  /** ERC-20 allowance(account → Permit2). */
  erc20Allowance(owner: Address, token: Address): Promise<bigint>;
  erc20Balance(owner: Address, token: Address): Promise<bigint>;
  pullState(owner: Address, token: Address): Promise<SpenderPullState>;
}

/** The generation the account address is derived from, so a client can re-derive it. */
interface ExecutionAccountIdentity {
  controller: Address;
  executionAccount: Address;
  accountFactory: Address;
  accountImplementation: Address;
}

export type ExecutionAccountStatus =
  | (ExecutionAccountIdentity & { deployed: false })
  | (ExecutionAccountIdentity & {
      deployed: true;
      token: Address;
      spender: Address;
      permit2: Address;
      balance: bigint;
      /** ERC-20 allowance(account → Permit2): `emergencyExit` zeroes it. */
      permit2TokenAllowance: bigint;
      authorization: {
        source: SpenderPullState["source"];
        tokenDisabled: boolean;
        permit2Amount: bigint;
        permit2Expiration: bigint;
        remainingLifetime: bigint;
        pullableNow: bigint;
        limitedBy: PullLimit;
        chainTimestamp: bigint;
      };
      /** Sent by the controller itself; it pays the gas (no EntryPoint, no paymaster). */
      emergencyExit: { to: Address; data: Hex; value: "0" };
    });

/** `emergencyExit([token], [spender])`: Permit2 lockdown, approve(Permit2, 0), balance back to the controller. */
export function emergencyExitCalldata(token: Address, spender: Address): Hex {
  return encodeFunctionData({
    abi: controlled4337AccountAbi,
    functionName: "emergencyExit",
    args: [[getAddress(token)], [getAddress(spender)]],
  });
}

/**
 * The controller's Controlled4337Account in this generation and what it still exposes to the
 * spender. A deployed account whose code or controller is not the generation's is refused, never
 * reported: the exit call would go to a contract this backend did not issue.
 */
export async function readExecutionAccountStatus(args: {
  binding: Level2Binding;
  controller: Address;
  token: Address;
  spender: Address;
  reads: ExecutionAccountReads;
}): Promise<ExecutionAccountStatus> {
  const controller = getAddress(args.controller);
  const token = getAddress(args.token);
  const spender = getAddress(args.spender);
  const executionAccount = predictControlledAccount({
    factory: args.binding.factory,
    implementation: args.binding.implementation,
    controller,
  });
  const identity: ExecutionAccountIdentity = {
    controller,
    executionAccount,
    accountFactory: args.binding.factory,
    accountImplementation: args.binding.implementation,
  };
  const code = await args.reads.getCode(executionAccount);
  if (!code || code === "0x") return { ...identity, deployed: false };
  if (keccak256(code) !== args.binding.codeHash) {
    throw new AccountRefusal("ACCOUNT_IMPLEMENTATION_MISMATCH", "The account's code is not this generation's Controlled4337Account");
  }
  if (!isAddressEqual(await args.reads.accountController(executionAccount), controller)) {
    throw new AccountRefusal("CONTROLLER_MISMATCH", "The account's controller is not the requested controller");
  }

  const [balance, permit2TokenAllowance, state] = await Promise.all([
    args.reads.erc20Balance(executionAccount, token),
    args.reads.erc20Allowance(executionAccount, token),
    args.reads.pullState(executionAccount, token),
  ]);
  const capacity = computePullCapacity(state);
  return {
    ...identity,
    deployed: true,
    token,
    spender,
    permit2: args.binding.permit2,
    balance,
    permit2TokenAllowance,
    authorization: {
      source: state.source,
      tokenDisabled: state.tokenDisabled,
      permit2Amount: state.permit2Amount,
      permit2Expiration: state.permit2Expiration,
      remainingLifetime: state.remainingLifetime,
      pullableNow: capacity.pullableNow,
      limitedBy: capacity.limitedBy,
      chainTimestamp: state.chainTimestamp,
    },
    emergencyExit: { to: executionAccount, data: emergencyExitCalldata(token, spender), value: "0" },
  };
}
