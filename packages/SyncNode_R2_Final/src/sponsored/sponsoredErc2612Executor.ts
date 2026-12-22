import {
  concat,
  encodeFunctionData,
  getAddress,
  isAddressEqual,
  pad,
  toHex,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { entryPoint07Abi } from "viem/account-abstraction";
import { privateKeyToAccount } from "viem/accounts";
import type { BroadcastOutcome } from "../relayer/broadcast.js";
import { boundedSpenderAbi } from "../relayer/abi.js";
import {
  AccountRefusal,
  assertControlledAccount,
  controlled4337AccountAbi,
  controlled4337FactoryAbi,
  controlledUserOperationTypedData,
  predictControlledAccount,
  type ControlledAccountReads,
  type Level2Binding,
} from "./accounts.js";
import { withExecutorLock } from "./executorLock.js";
import { executorNonceKeyForPlan, shouldResumeSponsoredUserOp } from "./executorNonce.js";
import { packedUserOperationHash, type PackedUserOperation } from "./executionEvidence.js";
import { ENTRY_POINT_V07 } from "./plan.js";
import { buildActivateErc2612SponsoredCall } from "./sponsoredErc2612Call.js";
import { isSignedPackedUserOp } from "./persistedUserOp.js";
import type { SponsoredErc2612Runtime, SponsoredErc2612Settings } from "./sponsoredErc2612Settings.js";
import { packUint128Pair } from "./userOperation.js";

export class SponsoredErc2612Refusal extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "SponsoredErc2612Refusal";
  }
}

/**
 * Confirms the configured Executor is this generation's Controlled4337Account for the project
 * controller and is listed as a BoundedSpender operator — otherwise activation must fail closed.
 */
export async function assertExecutorReady(args: {
  settings: Extract<SponsoredErc2612Settings, { enabled: true }>;
  binding: Level2Binding;
  spender: Address;
  reads: ControlledAccountReads & {
    isOperator(spender: Address, account: Address): Promise<boolean>;
  };
}): Promise<{ controller: Address }> {
  const controllerAccount = privateKeyToAccount(args.settings.executorControllerKey);
  const controller = getAddress(controllerAccount.address);
  const predicted = predictControlledAccount({
    factory: args.binding.factory,
    implementation: args.binding.implementation,
    controller,
  });
  if (!isAddressEqual(predicted, args.settings.executor)) {
    throw new SponsoredErc2612Refusal(
      "EXECUTOR_ADDRESS_MISMATCH",
      `SPONSOR_ERC2612_EXECUTOR ${args.settings.executor} is not factory.getAddress(controller, 0) = ${predicted}`,
    );
  }
  const code = await args.reads.getCode(args.settings.executor);
  const deployed = code !== undefined && code !== "0x";
  const deployment = deployed
    ? undefined
    : {
        factory: args.binding.factory,
        data: encodeFunctionData({
          abi: controlled4337FactoryAbi,
          functionName: "createAccount",
          args: [controller, 0n],
        }),
      };
  try {
    await assertControlledAccount({
      binding: args.binding,
      sender: args.settings.executor,
      controller,
      deployment,
      reads: args.reads,
    });
  } catch (error) {
    if (error instanceof AccountRefusal) {
      throw new SponsoredErc2612Refusal(error.code, error.message);
    }
    throw error;
  }
  if (!(await args.reads.isOperator(getAddress(args.spender), args.settings.executor))) {
    throw new SponsoredErc2612Refusal(
      "EXECUTOR_NOT_OPERATOR",
      `Executor ${args.settings.executor} is not an operator of BoundedSpender ${args.spender}; admin must setOperator(executor, true)`,
    );
  }
  return { controller };
}

export interface PaymasterGasFields {
  paymaster: Address;
  paymasterData: Hex;
  paymasterVerificationGasLimit: bigint;
  paymasterPostOpGasLimit: bigint;
}

export interface UserOpGasLimits {
  callGasLimit: bigint;
  verificationGasLimit: bigint;
  preVerificationGas: bigint;
}

export interface SponsoredErc2612SubmitDeps {
  chainId: number;
  settings: SponsoredErc2612Runtime;
  binding: Level2Binding;
  spender: Address;
  client: Pick<PublicClient, "readContract" | "getCode">;
  fees(): Promise<{ maxFeePerGas: bigint; maxPriorityFeePerGas: bigint }>;
  /** Stub only — no budget reservation. */
  paymasterStub(args: {
    sender: Address;
    nonce: bigint;
    callData: Hex;
    callGasLimit: bigint;
    verificationGasLimit: bigint;
    preVerificationGas: bigint;
    maxFeePerGas: bigint;
    maxPriorityFeePerGas: bigint;
    factory?: Address;
    factoryData?: Hex;
  }): Promise<PaymasterGasFields>;
  /**
   * Final paymaster signature for the **exact** gas/fee fields that will be signed into the UserOp.
   * Reserves budget; after this returns, gas and paymaster fields are frozen for signing.
   */
  paymasterFinal(args: {
    sender: Address;
    nonce: bigint;
    callData: Hex;
    callGasLimit: bigint;
    verificationGasLimit: bigint;
    preVerificationGas: bigint;
    maxFeePerGas: bigint;
    maxPriorityFeePerGas: bigint;
    paymasterVerificationGasLimit: bigint;
    paymasterPostOpGasLimit: bigint;
    factory?: Address;
    factoryData?: Hex;
  }): Promise<PaymasterGasFields & { userOpHash: Hex }>;
  /** Bundler `eth_estimateUserOperationGas` with stub paymasterAndData. */
  estimateUserOperationGas(args: {
    sender: Address;
    nonce: bigint;
    callData: Hex;
    maxFeePerGas: bigint;
    maxPriorityFeePerGas: bigint;
    paymaster: Address;
    paymasterData: Hex;
    paymasterVerificationGasLimit: bigint;
    paymasterPostOpGasLimit: bigint;
    factory?: Address;
    factoryData?: Hex;
  }): Promise<UserOpGasLimits>;
  sendUserOperation(packed: PackedUserOperation, entryPoint: Address): Promise<Hex>;
  /** Single-shot receipt lookup (null when not yet included). */
  peekUserOperationReceipt(userOpHash: Hex): Promise<{ success: boolean; txHash: Hex } | null>;
  waitForUserOperationReceipt(userOpHash: Hex): Promise<{ success: boolean; txHash: Hex }>;
  /** Persist the fully signed UserOperation before the first send (crash recovery). */
  persistSignedUserOp(packed: PackedUserOperation, userOpHash: Hex): Promise<void>;
  /** Mark the plan SUBMITTED after a successful eth_sendUserOperation (idempotent). */
  markSubmitted?(userOpHash: Hex): Promise<void>;
}

const STUB_CALL_GAS = 400_000n;
const STUB_VERIFICATION_GAS = 600_000n;
const STUB_PRE_VERIFICATION_GAS = 100_000n;

/**
 * After the owner's Permit is verified: Stub → estimate → Final → sign → persist → send.
 * If a userOpHash / signed UserOp is already bound, resumes that same operation (never a new nonce).
 */
export async function submitSponsoredErc2612Activation(
  deps: SponsoredErc2612SubmitDeps,
  input: {
    planId: string;
    owner: Address;
    token: Address;
    value: bigint;
    deadline: bigint;
    signature: Hex;
    /** When set, resume instead of building a new UserOperation. */
    existing?: {
      userOpHash: Hex;
      state: string;
      userOpNonce: bigint | null;
      signedUserOp: PackedUserOperation | null;
    };
  },
): Promise<BroadcastOutcome> {
  if (input.existing && shouldResumeSponsoredUserOp(input.existing)) {
    return withExecutorLock(deps.settings.executor, () =>
      resumeUserOp(deps, {
        userOpHash: input.existing!.userOpHash,
        userOpNonce: input.existing!.userOpNonce,
        signedUserOp: input.existing!.signedUserOp,
      }),
    );
  }

  return withExecutorLock(deps.settings.executor, () => buildSignAndSend(deps, input));
}

async function resumeUserOp(
  deps: SponsoredErc2612SubmitDeps,
  existing: {
    userOpHash: Hex;
    userOpNonce: bigint | null;
    signedUserOp: PackedUserOperation | null;
  },
): Promise<BroadcastOutcome> {
  const { userOpHash, userOpNonce, signedUserOp } = existing;

  // Prefer an inclusion receipt if the op already landed (single-shot; do not wait out the hold window).
  const peeked = await deps.peekUserOperationReceipt(userOpHash);
  if (peeked !== null) {
    if (!peeked.success) {
      return { kind: "uncertain", error: "UserOperation reverted on chain", hash: peeked.txHash };
    }
    return {
      kind: "submitted",
      hash: peeked.txHash,
      nonce: userOpNonce !== null && userOpNonce <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(userOpNonce) : 0,
    };
  }

  if (signedUserOp !== null && isSignedPackedUserOp(signedUserOp)) {
    const recomputed = packedUserOperationHash(signedUserOp, ENTRY_POINT_V07, deps.chainId);
    if (recomputed.toLowerCase() !== userOpHash.toLowerCase()) {
      return {
        kind: "rejected",
        error: `persisted UserOperation hashes to ${recomputed}, expected bound ${userOpHash}`,
      };
    }
    try {
      const sent = await deps.sendUserOperation(signedUserOp, ENTRY_POINT_V07);
      if (sent.toLowerCase() !== userOpHash.toLowerCase()) {
        return { kind: "uncertain", error: `bundler returned ${sent}, expected ${userOpHash}`, hash: sent };
      }
      if (deps.markSubmitted) await deps.markSubmitted(userOpHash).catch(() => undefined);
    } catch (error) {
      // Already-known / mempool conflicts are uncertain — keep polling the same hash.
      return {
        kind: "uncertain",
        error: error instanceof Error ? error.message : String(error),
        hash: userOpHash,
      };
    }
    try {
      const receipt = await deps.waitForUserOperationReceipt(userOpHash);
      if (!receipt.success) {
        return { kind: "uncertain", error: "UserOperation reverted on chain", hash: receipt.txHash };
      }
      return {
        kind: "submitted",
        hash: receipt.txHash,
        nonce: userOpNonce !== null && userOpNonce <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(userOpNonce) : 0,
      };
    } catch (error) {
      return { kind: "uncertain", error: error instanceof Error ? error.message : String(error), hash: userOpHash };
    }
  }

  return {
    kind: "uncertain",
    error:
      "userOpHash is bound but the signed UserOperation was not persisted; keep polling — do not rebuild a new nonce or assume the prior op will never execute",
    hash: userOpHash,
  };
}

async function buildSignAndSend(
  deps: SponsoredErc2612SubmitDeps,
  input: {
    planId: string;
    owner: Address;
    token: Address;
    value: bigint;
    deadline: bigint;
    signature: Hex;
  },
): Promise<BroadcastOutcome> {
  const reads = {
    getCode: (address: Address) => deps.client.getCode({ address }),
    accountController: (account: Address) =>
      deps.client.readContract({ address: account, abi: controlled4337AccountAbi, functionName: "controller" }),
    isOperator: (spender: Address, account: Address) =>
      deps.client.readContract({ address: spender, abi: boundedSpenderAbi, functionName: "operator", args: [account] }),
  };
  const { controller } = await assertExecutorReady({
    settings: { enabled: true, ...deps.settings },
    binding: deps.binding,
    spender: deps.spender,
    reads,
  });

  const call = buildActivateErc2612SponsoredCall({
    spender: deps.spender,
    owner: input.owner,
    token: input.token,
    value: input.value,
    deadline: input.deadline,
    signature: input.signature,
  });
  const callData = encodeFunctionData({
    abi: controlled4337AccountAbi,
    functionName: "execute",
    args: [call.to, call.value, call.data],
  });

  const sender = deps.settings.executor;
  const code = await deps.client.getCode({ address: sender });
  const deployed = code !== undefined && code !== "0x";
  const nonceKey = executorNonceKeyForPlan(input.planId);
  const nonce = await deps.client.readContract({
    address: ENTRY_POINT_V07,
    abi: entryPoint07Abi,
    functionName: "getNonce",
    args: [sender, nonceKey],
  });
  const deployment = deployed
    ? undefined
    : {
        factory: deps.binding.factory,
        factoryData: encodeFunctionData({
          abi: controlled4337FactoryAbi,
          functionName: "createAccount",
          args: [controller, 0n],
        }),
      };
  const deployFields = deployment
    ? { factory: deployment.factory, factoryData: deployment.factoryData }
    : {};

  const fees = await deps.fees();

  // 1) Stub — estimate-shaped gas only; no budget reservation.
  const stubPm = await deps.paymasterStub({
    sender,
    nonce,
    callData,
    callGasLimit: STUB_CALL_GAS,
    verificationGasLimit: STUB_VERIFICATION_GAS,
    preVerificationGas: STUB_PRE_VERIFICATION_GAS,
    ...fees,
    ...deployFields,
  });

  // 2) Real bundler estimate with stub paymasterAndData.
  const gas = await deps.estimateUserOperationGas({
    sender,
    nonce,
    callData,
    ...fees,
    paymaster: stubPm.paymaster,
    paymasterData: stubPm.paymasterData,
    paymasterVerificationGasLimit: stubPm.paymasterVerificationGasLimit,
    paymasterPostOpGasLimit: stubPm.paymasterPostOpGasLimit,
    ...deployFields,
  });

  // 3) Final — reserves budget for these exact gas/fee fields; userOpHash bound on the plan.
  const finalPm = await deps.paymasterFinal({
    sender,
    nonce,
    callData,
    ...gas,
    ...fees,
    paymasterVerificationGasLimit: stubPm.paymasterVerificationGasLimit,
    paymasterPostOpGasLimit: stubPm.paymasterPostOpGasLimit,
    ...deployFields,
  });

  // 4) Freeze: sign the UserOp that matches Final (no further gas/paymaster mutation).
  const packedWithoutSig: PackedUserOperation = {
    sender,
    nonce,
    initCode: deployment ? concat([deployment.factory, deployment.factoryData]) : "0x",
    callData,
    accountGasLimits: packUint128Pair(gas.verificationGasLimit, gas.callGasLimit),
    preVerificationGas: gas.preVerificationGas,
    gasFees: packUint128Pair(fees.maxPriorityFeePerGas, fees.maxFeePerGas),
    paymasterAndData: concat([
      finalPm.paymaster,
      pad(toHex(finalPm.paymasterVerificationGasLimit), { size: 16 }),
      pad(toHex(finalPm.paymasterPostOpGasLimit), { size: 16 }),
      finalPm.paymasterData,
    ]),
    signature: "0x",
  };
  const userOpHash = packedUserOperationHash(packedWithoutSig, ENTRY_POINT_V07, deps.chainId);
  if (userOpHash.toLowerCase() !== finalPm.userOpHash.toLowerCase()) {
    return {
      kind: "rejected",
      error: `signed userOpHash ${userOpHash} does not match paymaster-bound ${finalPm.userOpHash}`,
    };
  }
  const controllerKey = privateKeyToAccount(deps.settings.executorControllerKey);
  const signature = await controllerKey.signTypedData(
    controlledUserOperationTypedData({ account: sender, chainId: deps.chainId, userOpHash }),
  );
  const packed: PackedUserOperation = { ...packedWithoutSig, signature };

  // Persist before send so a crash leaves a resubmittable op (same nonce / hash).
  await deps.persistSignedUserOp(packed, userOpHash);

  let sent: Hex;
  try {
    sent = await deps.sendUserOperation(packed, ENTRY_POINT_V07);
  } catch (error) {
    // Paymaster already bound userOpHash — treat as uncertain so recovery resubmits/polls the same hash.
    return {
      kind: "uncertain",
      error: error instanceof Error ? error.message : String(error),
      hash: userOpHash,
    };
  }
  if (sent.toLowerCase() !== userOpHash.toLowerCase()) {
    return { kind: "uncertain", error: `bundler returned ${sent}, expected ${userOpHash}`, hash: sent };
  }
  if (deps.markSubmitted) {
    try {
      await deps.markSubmitted(userOpHash);
    } catch {
      // Non-fatal: recovery can still settle from the bound hash.
    }
  }
  try {
    const receipt = await deps.waitForUserOperationReceipt(userOpHash);
    if (!receipt.success) {
      return { kind: "uncertain", error: "UserOperation reverted on chain", hash: receipt.txHash };
    }
    return {
      kind: "submitted",
      hash: receipt.txHash,
      nonce: nonce <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(nonce) : 0,
    };
  } catch (error) {
    return { kind: "uncertain", error: error instanceof Error ? error.message : String(error), hash: userOpHash };
  }
}
