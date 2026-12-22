import { getAddress, toHex, type Address, type Hex, type PublicClient } from "viem";
import type { BroadcastOutcome } from "../relayer/broadcast.js";
import type { PermitPlanRecord } from "../onboarding/permitPlan.js";
import type { Level2Binding } from "./accounts.js";
import type { BundlerProxy } from "./bundlerProxy.js";
import { sponsoredUserOperationHash, type PackedUserOperation } from "./executionEvidence.js";
import type { SponsorLedgerPort } from "./ledger.js";
import type { PaymasterGate } from "./paymasterGate.js";
import { ENTRY_POINT_V07 } from "./plan.js";
import type { SponsoredErc2612Runtime } from "./sponsoredErc2612Settings.js";
import { submitSponsoredErc2612Activation } from "./sponsoredErc2612Executor.js";
import type { SignableUserOperation } from "./userOperation.js";

function hexBigInt(value: unknown, label: string): bigint {
  if (typeof value === "string" && /^0x[0-9a-fA-F]+$/.test(value)) return BigInt(value);
  if (typeof value === "string" && /^\d+$/.test(value)) return BigInt(value);
  throw new Error(`Invalid ${label} from bundler: ${String(value)}`);
}

function userOpRpc(args: {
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
  paymaster?: Address;
  paymasterData?: Hex;
  paymasterVerificationGasLimit?: bigint;
  paymasterPostOpGasLimit?: bigint;
  signature?: Hex;
}): Record<string, string> {
  return {
    sender: args.sender,
    nonce: toHex(args.nonce),
    callData: args.callData,
    callGasLimit: toHex(args.callGasLimit),
    verificationGasLimit: toHex(args.verificationGasLimit),
    preVerificationGas: toHex(args.preVerificationGas),
    maxFeePerGas: toHex(args.maxFeePerGas),
    maxPriorityFeePerGas: toHex(args.maxPriorityFeePerGas),
    ...(args.factory !== undefined && args.factoryData !== undefined
      ? { factory: args.factory, factoryData: args.factoryData }
      : {}),
    // Final may omit stub paymasterData but must still carry paymaster gas limits for signing.
    ...(args.paymaster !== undefined ? { paymaster: args.paymaster } : {}),
    ...(args.paymasterData !== undefined ? { paymasterData: args.paymasterData } : {}),
    ...(args.paymasterVerificationGasLimit !== undefined
      ? { paymasterVerificationGasLimit: toHex(args.paymasterVerificationGasLimit) }
      : {}),
    ...(args.paymasterPostOpGasLimit !== undefined
      ? { paymasterPostOpGasLimit: toHex(args.paymasterPostOpGasLimit) }
      : {}),
    ...(args.signature !== undefined ? { signature: args.signature } : {}),
  };
}

function packedToRpc(packed: PackedUserOperation): Record<string, string> {
  const deployment =
    packed.initCode === "0x" || packed.initCode.length <= 2
      ? undefined
      : {
          factory: getAddress(`0x${packed.initCode.slice(2, 42)}`),
          data: `0x${packed.initCode.slice(42)}` as Hex,
        };
  const paymaster =
    packed.paymasterAndData.length >= 42 ? getAddress(`0x${packed.paymasterAndData.slice(2, 42)}`) : undefined;
  const paymasterVerificationGasLimit =
    packed.paymasterAndData.length >= 74 ? BigInt(`0x${packed.paymasterAndData.slice(42, 74)}`) : undefined;
  const paymasterPostOpGasLimit =
    packed.paymasterAndData.length >= 106 ? BigInt(`0x${packed.paymasterAndData.slice(74, 106)}`) : undefined;
  const paymasterData =
    packed.paymasterAndData.length > 106 ? (`0x${packed.paymasterAndData.slice(106)}` as Hex) : undefined;
  return {
    sender: packed.sender,
    nonce: toHex(packed.nonce),
    callData: packed.callData,
    callGasLimit: toHex(BigInt(`0x${packed.accountGasLimits.slice(34)}`)),
    verificationGasLimit: toHex(BigInt(`0x${packed.accountGasLimits.slice(2, 34)}`)),
    preVerificationGas: toHex(packed.preVerificationGas),
    maxFeePerGas: toHex(BigInt(`0x${packed.gasFees.slice(34)}`)),
    maxPriorityFeePerGas: toHex(BigInt(`0x${packed.gasFees.slice(2, 34)}`)),
    signature: packed.signature,
    ...(deployment ? { factory: deployment.factory, factoryData: deployment.data } : {}),
    ...(paymaster !== undefined && paymasterData !== undefined
      ? {
          paymaster,
          paymasterData,
          paymasterVerificationGasLimit: toHex(paymasterVerificationGasLimit ?? 0n),
          paymasterPostOpGasLimit: toHex(paymasterPostOpGasLimit ?? 0n),
        }
      : { paymasterAndData: packed.paymasterAndData }),
  };
}

type GatePaymasterResult = {
  paymaster: Address;
  paymasterData: Hex;
  paymasterVerificationGasLimit: Hex;
  paymasterPostOpGasLimit: Hex;
};

async function gatePaymaster(
  gate: PaymasterGate,
  method: "pm_getPaymasterStubData" | "pm_getPaymasterData",
  userOp: Record<string, string>,
  chainId: number,
  planId: string,
  planToken: Hex,
): Promise<GatePaymasterResult> {
  const response = await gate({
    jsonrpc: "2.0",
    id: 1,
    method,
    params: [userOp, ENTRY_POINT_V07, toHex(chainId), { planId, planToken }],
  });
  if (response.status !== 200) throw new Error(`${method} refused: ${JSON.stringify(response.body)}`);
  const body = response.body as { result?: GatePaymasterResult; error?: unknown };
  if (body.result === undefined) throw new Error(`${method} error: ${JSON.stringify(response.body)}`);
  return body.result;
}

async function bundlerReceipt(
  bundler: BundlerProxy,
  userOpHash: Hex,
): Promise<{ success: boolean; txHash: Hex } | null> {
  const response = await bundler({
    jsonrpc: "2.0",
    id: 1,
    method: "eth_getUserOperationReceipt",
    params: [userOpHash],
  });
  const body = response.body as {
    result?: { success?: boolean; receipt?: { transactionHash?: Hex } } | null;
  };
  if (body.result?.receipt?.transactionHash) {
    return {
      success: body.result.success === true,
      txHash: body.result.receipt.transactionHash,
    };
  }
  return null;
}

/** Server-side ERC-2612 activation: Stub → estimate → Final → sign → persist → send. */
export async function runSponsoredErc2612Activation(args: {
  chainId: number;
  spender: Address;
  settings: SponsoredErc2612Runtime;
  binding: Level2Binding;
  plan: PermitPlanRecord;
  signature: Hex;
  planToken?: Hex;
  client: PublicClient;
  baseFeePerGas(): Promise<bigint>;
  maxPriorityFeeWei: bigint;
  gate: PaymasterGate;
  bundler: BundlerProxy;
  ledger: SponsorLedgerPort;
  persistSignedUserOp(packed: PackedUserOperation, userOpHash: Hex): Promise<void>;
}): Promise<BroadcastOutcome> {
  const { plan, signature } = args;
  const permit = plan.erc2612Permit;
  if (permit === null) {
    return { kind: "rejected", error: "EIP-2612 permit missing on plan" };
  }
  const planToken = args.planToken ?? plan.sponsored?.planToken ?? undefined;

  const input = {
    planId: plan.planId,
    owner: plan.owner,
    token: plan.token,
    value: plan.amount,
    deadline: permit.deadline,
    signature,
    ...(plan.sponsored !== null && plan.sponsored.userOpHash !== null
      ? {
          existing: {
            userOpHash: plan.sponsored.userOpHash,
            state: plan.sponsored.state,
            userOpNonce: plan.sponsored.userOpNonce,
            signedUserOp: plan.sponsored.signedUserOp,
          },
        }
      : {}),
  };

  const requirePlanToken = (): Hex => {
    if (planToken === undefined) {
      throw new Error("planToken required for Stub/Final paymaster requests");
    }
    return planToken;
  };

  return submitSponsoredErc2612Activation(
    {
      chainId: args.chainId,
      settings: args.settings,
      binding: args.binding,
      spender: args.spender,
      client: args.client,
      fees: async () => {
        const base = await args.baseFeePerGas();
        const priority = args.maxPriorityFeeWei < 1_500_000_000n ? args.maxPriorityFeeWei : 1_500_000_000n;
        return { maxFeePerGas: base * 2n + priority, maxPriorityFeePerGas: priority };
      },
      paymasterStub: async (opArgs) => {
        const token = requirePlanToken();
        const result = await gatePaymaster(
          args.gate,
          "pm_getPaymasterStubData",
          userOpRpc(opArgs),
          args.chainId,
          plan.planId,
          token,
        );
        return {
          paymaster: getAddress(result.paymaster),
          paymasterData: result.paymasterData,
          paymasterVerificationGasLimit: BigInt(result.paymasterVerificationGasLimit),
          paymasterPostOpGasLimit: BigInt(result.paymasterPostOpGasLimit),
        };
      },
      paymasterFinal: async (opArgs) => {
        const token = requirePlanToken();
        const result = await gatePaymaster(
          args.gate,
          "pm_getPaymasterData",
          userOpRpc(opArgs),
          args.chainId,
          plan.planId,
          token,
        );
        const paymaster = getAddress(result.paymaster);
        const paymasterData = result.paymasterData;
        const paymasterVerificationGasLimit = BigInt(result.paymasterVerificationGasLimit);
        const paymasterPostOpGasLimit = BigInt(result.paymasterPostOpGasLimit);
        const signable: SignableUserOperation = {
          sender: opArgs.sender,
          nonce: opArgs.nonce,
          callData: opArgs.callData,
          callGasLimit: opArgs.callGasLimit,
          verificationGasLimit: opArgs.verificationGasLimit,
          preVerificationGas: opArgs.preVerificationGas,
          maxFeePerGas: opArgs.maxFeePerGas,
          maxPriorityFeePerGas: opArgs.maxPriorityFeePerGas,
          paymasterVerificationGasLimit,
          paymasterPostOpGasLimit,
          ...(opArgs.factory !== undefined && opArgs.factoryData !== undefined
            ? { deployment: { factory: opArgs.factory, data: opArgs.factoryData } }
            : {}),
        };
        const userOpHash = sponsoredUserOperationHash({
          op: signable,
          paymaster,
          paymasterData,
          entryPoint: ENTRY_POINT_V07,
          chainId: args.chainId,
        });
        return {
          paymaster,
          paymasterData,
          paymasterVerificationGasLimit,
          paymasterPostOpGasLimit,
          userOpHash,
        };
      },
      estimateUserOperationGas: async (estimateArgs) => {
        // EntryPoint v0.7 wire only — never attach v0.6 `paymasterAndData` (bundler proxy refuses it).
        const userOp = userOpRpc({
          sender: estimateArgs.sender,
          nonce: estimateArgs.nonce,
          callData: estimateArgs.callData,
          callGasLimit: STUB_CALL_GAS,
          verificationGasLimit: STUB_VERIFICATION_GAS,
          preVerificationGas: STUB_PRE_VERIFICATION_GAS,
          maxFeePerGas: estimateArgs.maxFeePerGas,
          maxPriorityFeePerGas: estimateArgs.maxPriorityFeePerGas,
          ...(estimateArgs.factory !== undefined && estimateArgs.factoryData !== undefined
            ? { factory: estimateArgs.factory, factoryData: estimateArgs.factoryData }
            : {}),
          paymaster: estimateArgs.paymaster,
          paymasterData: estimateArgs.paymasterData,
          paymasterVerificationGasLimit: estimateArgs.paymasterVerificationGasLimit,
          paymasterPostOpGasLimit: estimateArgs.paymasterPostOpGasLimit,
          signature: "0x",
        });
        const response = await args.bundler({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_estimateUserOperationGas",
          params: [userOp, ENTRY_POINT_V07],
        });
        if (response.status !== 200) throw new Error(`estimate refused: ${JSON.stringify(response.body)}`);
        const body = response.body as {
          result?: {
            callGasLimit?: string;
            verificationGasLimit?: string;
            preVerificationGas?: string;
          };
          error?: { message?: string };
        };
        if (body.result === undefined) {
          throw new Error(body.error?.message ?? `estimate error: ${JSON.stringify(response.body)}`);
        }
        return {
          callGasLimit: hexBigInt(body.result.callGasLimit, "callGasLimit"),
          verificationGasLimit: hexBigInt(body.result.verificationGasLimit, "verificationGasLimit"),
          preVerificationGas: hexBigInt(body.result.preVerificationGas, "preVerificationGas"),
        };
      },
      sendUserOperation: async (packed, entryPoint) => {
        const response = await args.bundler({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_sendUserOperation",
          params: [packedToRpc(packed), entryPoint],
        });
        if (response.status !== 200) throw new Error(`bundler refused: ${JSON.stringify(response.body)}`);
        const body = response.body as { result?: Hex; error?: { message?: string } };
        if (typeof body.result === "string" && body.result.startsWith("0x")) return body.result;
        throw new Error(body.error?.message ?? `bundler error: ${JSON.stringify(response.body)}`);
      },
      peekUserOperationReceipt: (userOpHash) => bundlerReceipt(args.bundler, userOpHash),
      waitForUserOperationReceipt: async (userOpHash) => {
        for (let i = 0; i < 30; i++) {
          const found = await bundlerReceipt(args.bundler, userOpHash);
          if (found !== null) return found;
          await new Promise((resolve) => setTimeout(resolve, 2_000));
        }
        throw new Error(`UserOperation receipt not found for ${userOpHash}`);
      },
      persistSignedUserOp: args.persistSignedUserOp,
      markSubmitted: async (userOpHash) => {
        await args.ledger.transition(plan.planId, ["PAYMASTER_DATA_ISSUED"], "SUBMITTED", { userOpHash });
      },
    },
    input,
  );
}

const STUB_CALL_GAS = 400_000n;
const STUB_VERIFICATION_GAS = 600_000n;
const STUB_PRE_VERIFICATION_GAS = 100_000n;
