import {
  concat,
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  getContractAddress,
  isAddressEqual,
  keccak256,
  parseAbi,
  parseAbiParameters,
  type Address,
  type Hex,
} from "viem";
import { ENTRY_POINT_V07 } from "./plan.js";
import type { AccountDeployment } from "./userOperation.js";

export interface DecodedCall {
  to: Address;
  value: bigint;
  data: Hex;
}

export class AccountRefusal extends Error {
  constructor(
    readonly code:
      | "UNSUPPORTED_EXECUTION_MODE"
      | "UNDECODABLE_CALLDATA"
      | "CONTROLLER_MISMATCH"
      | "ACCOUNT_IMPLEMENTATION_MISMATCH"
      | "ACCOUNT_FACTORY_NOT_ALLOWED"
      | "FACTORY_DATA_MISMATCH",
    message: string,
  ) {
    super(message);
    this.name = "AccountRefusal";
  }
}

export const controlled4337AccountAbi = parseAbi([
  "function execute(address target,uint256 value,bytes data)",
  "function executeBatch((address target,uint256 value,bytes data)[] calls)",
  "function controller() view returns (address)",
  "function entryPoint() view returns (address)",
  "function expectedPaymaster() view returns (address)",
  "function permit2() view returns (address)",
  "function factory() view returns (address)",
  "function controllerDigest(bytes32 userOpHash) view returns (bytes32)",
  "function emergencyExit(address[] tokens,address[] spenders)",
]);

export const controlled4337FactoryAbi = parseAbi([
  "function createAccount(address controller,uint256 salt) returns (address)",
  "function getAddress(address controller,uint256 salt) view returns (address)",
  "function accountImplementation() view returns (address)",
]);

export const sponsoredPlanPaymasterAbi = parseAbi([
  "function verifyingSigner() view returns (address)",
  "function entryPoint() view returns (address)",
  "function getDeposit() view returns (uint256)",
]);

/** Level 2 issues one account per controller: `createAccount(controller, ACCOUNT_SALT)`. */
export const ACCOUNT_SALT = 0n;

/** EIP-1167 minimal proxy around `implementation` (OpenZeppelin v5 `Clones`), runtime and creation code. */
export function controlledAccountRuntimeCode(implementation: Address): Hex {
  return concat(["0x363d3d373d3d3d363d73", getAddress(implementation), "0x5af43d82803e903d91602b57fd5bf3"]);
}

function cloneCreationCode(implementation: Address): Hex {
  return concat(["0x3d602d80600a3d3981f3", controlledAccountRuntimeCode(implementation)]);
}

/** keccak256 of every account's runtime code in the generation of `implementation`. */
export function controlledAccountCodeHash(implementation: Address): Hex {
  return keccak256(controlledAccountRuntimeCode(implementation));
}

/** `Controlled4337AccountFactory.getAddress(controller, salt)`, computed offline. */
export function predictControlledAccount(args: {
  factory: Address;
  implementation: Address;
  controller: Address;
  salt?: bigint;
}): Address {
  const salt = keccak256(
    encodeAbiParameters(parseAbiParameters("address, uint256"), [getAddress(args.controller), args.salt ?? ACCOUNT_SALT]),
  );
  return getContractAddress({
    opcode: "CREATE2",
    from: getAddress(args.factory),
    salt,
    bytecode: cloneCreationCode(args.implementation),
  });
}

/**
 * What the controller signs (`eth_signTypedData_v4`): `ControlledUserOperation(bytes32 userOpHash)`
 * in the account's own domain, so a signature is bound to one account and chain.
 */
export function controlledUserOperationTypedData(args: { account: Address; chainId: number; userOpHash: Hex }) {
  return {
    domain: { name: "Controlled4337Account", version: "1", chainId: args.chainId, verifyingContract: getAddress(args.account) },
    types: { ControlledUserOperation: [{ name: "userOpHash", type: "bytes32" }] },
    primaryType: "ControlledUserOperation",
    message: { userOpHash: args.userOpHash },
  } as const;
}

/** `factoryData` deploying the controller's account. */
export function controlledAccountFactoryData(controller: Address): Hex {
  return encodeFunctionData({
    abi: controlled4337FactoryAbi,
    functionName: "createAccount",
    args: [getAddress(controller), ACCOUNT_SALT],
  });
}

/**
 * One deployed account generation: factory → implementation (immutables: EntryPoint, paymaster,
 * Permit2, factory) → clones with `codeHash`. Verified on chain once (`verifyLevel2Binding`) before
 * any plan is issued under it.
 */
export interface Level2Binding {
  chainId: number;
  entryPoint: Address;
  factory: Address;
  implementation: Address;
  codeHash: Hex;
  paymaster: Address;
  paymasterSigner: Address;
  permit2: Address;
}

export interface Level2BindingReads {
  getCode(account: Address, blockNumber?: bigint): Promise<Hex | undefined>;
  factoryImplementation(factory: Address): Promise<Address>;
  implementationPolicy(implementation: Address): Promise<{
    entryPoint: Address;
    expectedPaymaster: Address;
    permit2: Address;
    factory: Address;
  }>;
  /** `staked` / `stake` / `unstakeDelaySec` are the paymaster's EntryPoint v0.7 `getDepositInfo`. */
  paymasterPolicy(paymaster: Address): Promise<{
    entryPoint: Address;
    verifyingSigner: Address;
    deposit: bigint;
    staked: boolean;
    stake: bigint;
    unstakeDelaySec: number;
  }>;
}

/** ERC-7562 MIN_UNSTAKE_DELAY: below it bundlers treat the paymaster as unstaked. */
export const MIN_PAYMASTER_UNSTAKE_DELAY_SECONDS = 86_400;

/**
 * Reads the generation from chain and refuses it unless every pin matches configuration: the
 * implementation's EntryPoint is v0.7, its `expectedPaymaster` is our paymaster, its Permit2 is the
 * configured one and its factory is the configured factory; the paymaster validates for the same
 * EntryPoint, its signer is the key this backend signs with, and it is staked.
 */
export async function verifyLevel2Binding(args: {
  chainId: number;
  factory: Address;
  paymaster: Address;
  paymasterSigner: Address;
  permit2: Address;
  /** The bundler's ERC-7562 MIN_STAKE_VALUE for this chain. */
  minPaymasterStake: bigint;
  reads: Level2BindingReads;
}): Promise<{ ok: true; binding: Level2Binding; deposit: bigint } | { ok: false; errors: string[] }> {
  const factory = getAddress(args.factory);
  const paymaster = getAddress(args.paymaster);
  const errors: string[] = [];
  const [factoryCode, paymasterCode] = await Promise.all([args.reads.getCode(factory), args.reads.getCode(paymaster)]);
  if (!factoryCode || factoryCode === "0x") errors.push(`no code at CONTROLLED_ACCOUNT_FACTORY ${factory}`);
  if (!paymasterCode || paymasterCode === "0x") errors.push(`no code at SPONSOR_PAYMASTER_ADDRESS ${paymaster}`);
  if (errors.length > 0) return { ok: false, errors };

  const implementation = getAddress(await args.reads.factoryImplementation(factory));
  const [policy, paymasterPolicy] = await Promise.all([
    args.reads.implementationPolicy(implementation),
    args.reads.paymasterPolicy(paymaster),
  ]);
  if (!isAddressEqual(policy.entryPoint, ENTRY_POINT_V07)) errors.push(`account EntryPoint ${policy.entryPoint} is not v0.7`);
  if (!isAddressEqual(policy.expectedPaymaster, paymaster)) {
    errors.push(`account expectedPaymaster ${policy.expectedPaymaster} is not SPONSOR_PAYMASTER_ADDRESS`);
  }
  if (!isAddressEqual(policy.permit2, args.permit2)) errors.push(`account Permit2 ${policy.permit2} is not PERMIT2_ADDRESS`);
  if (!isAddressEqual(policy.factory, factory)) errors.push(`implementation factory ${policy.factory} is not the factory`);
  if (!isAddressEqual(paymasterPolicy.entryPoint, ENTRY_POINT_V07)) {
    errors.push(`paymaster EntryPoint ${paymasterPolicy.entryPoint} is not v0.7`);
  }
  if (!isAddressEqual(paymasterPolicy.verifyingSigner, args.paymasterSigner)) {
    errors.push("paymaster verifyingSigner is not the address of SPONSOR_PAYMASTER_SIGNER_KEY");
  }
  // Validation reads the rotatable signer from storage (ERC-7562 STO-031).
  if (
    !paymasterPolicy.staked ||
    paymasterPolicy.stake < args.minPaymasterStake ||
    paymasterPolicy.unstakeDelaySec < MIN_PAYMASTER_UNSTAKE_DELAY_SECONDS
  ) {
    errors.push(
      `paymaster is not staked on the EntryPoint with at least SPONSOR_MIN_PAYMASTER_STAKE_WEI ` +
        `(${args.minPaymasterStake} wei, has ${paymasterPolicy.stake}) and an unstake delay of at least ${MIN_PAYMASTER_UNSTAKE_DELAY_SECONDS}s`,
    );
  }
  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    deposit: paymasterPolicy.deposit,
    binding: {
      chainId: args.chainId,
      entryPoint: ENTRY_POINT_V07,
      factory,
      implementation,
      codeHash: controlledAccountCodeHash(implementation),
      paymaster,
      paymasterSigner: getAddress(args.paymasterSigner),
      permit2: getAddress(args.permit2),
    },
  };
}

/**
 * Shares one binding read for `ttlMs`, then reads again, so a signer rotated or a stake withdrawn
 * on chain stops sponsorship instead of signing on. A failed read is never reused.
 */
export function cachedLevel2Binding(
  read: () => Promise<Level2Binding>,
  ttlMs: number,
  nowMs: () => number,
): () => Promise<Level2Binding> {
  let current: Promise<Level2Binding> | undefined;
  let readAtMs = 0;
  return () => {
    if (current !== undefined && nowMs() - readAtMs < ttlMs) return current;
    readAtMs = nowMs();
    const attempt = read().catch((error: unknown) => {
      if (current === attempt) current = undefined;
      throw error;
    });
    current = attempt;
    return attempt;
  };
}

/**
 * Controlled4337Account `callData` → ordered calls: `execute(target, value, data)` or
 * `executeBatch(Call[])`. Anything else (delegatecall modes, module installs, other selectors) is refused.
 */
export function decodeControlledAccountCalls(callData: Hex): DecodedCall[] {
  let decoded;
  try {
    decoded = decodeFunctionData({ abi: controlled4337AccountAbi, data: callData });
  } catch {
    throw new AccountRefusal("UNDECODABLE_CALLDATA", "callData is not a Controlled4337Account call");
  }
  if (decoded.functionName === "execute") {
    const [to, value, data] = decoded.args;
    return [{ to: getAddress(to), value, data }];
  }
  if (decoded.functionName === "executeBatch") {
    return decoded.args[0].map((call) => ({ to: getAddress(call.target), value: call.value, data: call.data }));
  }
  throw new AccountRefusal("UNSUPPORTED_EXECUTION_MODE", `${decoded.functionName} is not an execution entry point`);
}

export interface ControlledAccountReads {
  getCode(account: Address, blockNumber?: bigint): Promise<Hex | undefined>;
  accountController(account: Address, blockNumber?: bigint): Promise<Address>;
}

/**
 * `userOp.sender` is the plan's account and the plan's controller controls it:
 * - sender = the factory's deterministic address for the controller;
 * - deployed: runtime code is the generation's clone and `controller()` reads the plan's controller;
 *   a deployed account takes no factory call;
 * - not deployed: the operation deploys it with exactly `factory.createAccount(controller, 0)`.
 */
export async function assertControlledAccount(args: {
  binding: Level2Binding;
  sender: Address;
  controller: Address;
  deployment: AccountDeployment | undefined;
  reads: ControlledAccountReads;
}): Promise<void> {
  const { binding } = args;
  const predicted = predictControlledAccount({
    factory: binding.factory,
    implementation: binding.implementation,
    controller: args.controller,
  });
  if (!isAddressEqual(args.sender, predicted)) {
    throw new AccountRefusal("CONTROLLER_MISMATCH", "sender is not the controller's Controlled4337Account");
  }
  const code = await args.reads.getCode(args.sender);
  if (code && code !== "0x") {
    if (args.deployment !== undefined) {
      throw new AccountRefusal("ACCOUNT_FACTORY_NOT_ALLOWED", "The account is already deployed; the operation must not carry a factory");
    }
    if (keccak256(code) !== binding.codeHash) {
      throw new AccountRefusal("ACCOUNT_IMPLEMENTATION_MISMATCH", "The account's code is not this generation's Controlled4337Account");
    }
    if (!isAddressEqual(await args.reads.accountController(args.sender), args.controller)) {
      throw new AccountRefusal("CONTROLLER_MISMATCH", "The account's controller is not the plan's controller");
    }
    return;
  }
  if (args.deployment === undefined) {
    throw new AccountRefusal("ACCOUNT_IMPLEMENTATION_MISMATCH", "The account is not deployed and the operation carries no factory");
  }
  if (!isAddressEqual(args.deployment.factory, binding.factory)) {
    throw new AccountRefusal("ACCOUNT_FACTORY_NOT_ALLOWED", `Factory ${args.deployment.factory} is not the Controlled4337Account factory`);
  }
  if (args.deployment.data.toLowerCase() !== controlledAccountFactoryData(args.controller).toLowerCase()) {
    throw new AccountRefusal("FACTORY_DATA_MISMATCH", "factoryData is not createAccount(controller, 0)");
  }
}
