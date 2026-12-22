import { concat, encodeFunctionData, pad, toHex, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it, vi } from "vitest";
import {
  controlled4337AccountAbi,
  controlledAccountCodeHash,
  controlledAccountRuntimeCode,
  predictControlledAccount,
  type Level2Binding,
} from "../src/sponsored/accounts.js";
import { packedUserOperationHash } from "../src/sponsored/executionEvidence.js";
import { ENTRY_POINT_V07 } from "../src/sponsored/plan.js";
import { buildActivateErc2612SponsoredCall } from "../src/sponsored/sponsoredErc2612Call.js";
import { submitSponsoredErc2612Activation } from "../src/sponsored/sponsoredErc2612Executor.js";
import { packUint128Pair } from "../src/sponsored/userOperation.js";

const FACTORY = "0x26c0658c19803026Cac9f9125a93f3829F7F59a6" as Address;
const IMPLEMENTATION = "0xAbCdEf0123456789AbCdEf0123456789AbCdEf01" as Address;
const PAYMASTER = "0x12071F2D32bBD1D9715af3D6A097FD538b9f68dC" as Address;
const SPENDER = "0xC6Dcb35A2C97d5c9c8eCbB97eA9Fed5f6bD639D3" as Address;
const OWNER = "0x3F665E12f3A0457b1633117F12d3067c3334E38F" as Address;
const TOKEN = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238" as Address;
const CONTROLLER_KEY = ("0x" + "55".repeat(32)) as Hex;
const controller = privateKeyToAccount(CONTROLLER_KEY).address;
const executor = predictControlledAccount({
  factory: FACTORY,
  implementation: IMPLEMENTATION,
  controller,
});
const runtimeCode = controlledAccountRuntimeCode(IMPLEMENTATION);

const binding: Level2Binding = {
  chainId: 11155111,
  entryPoint: ENTRY_POINT_V07,
  factory: FACTORY,
  implementation: IMPLEMENTATION,
  codeHash: controlledAccountCodeHash(IMPLEMENTATION),
  paymaster: PAYMASTER,
  paymasterSigner: controller,
  permit2: "0x000000000022D473030F116dDEE9F6B43aC78BA3",
};

const PLAN_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const PLAN_B = "bbbbbbbb-cccc-dddd-eeee-ffffffffffff";

function baseDeps(overrides: Record<string, unknown> = {}) {
  return {
    chainId: 11155111,
    settings: {
      enabled: true as const,
      executor,
      executorControllerKey: CONTROLLER_KEY,
      factory: FACTORY,
      paymaster: PAYMASTER,
      paymasterSignerKey: CONTROLLER_KEY,
      policyId: "test",
      bundlerUrl: "http://bundler",
      minPaymasterStakeWei: 1n,
    },
    binding,
    spender: SPENDER,
    client: {
      getCode: async () => runtimeCode,
      readContract: async ({ functionName }: { functionName: string }) => {
        if (functionName === "getNonce") return 0n;
        if (functionName === "controller") return controller;
        if (functionName === "operator") return true;
        throw new Error(functionName);
      },
    },
    fees: async () => ({ maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 50_000_000n }),
    ...overrides,
  };
}

describe("submitSponsoredErc2612Activation pipeline", () => {
  it("should run Stub → estimate → Final → send with frozen gas from Final", async () => {
    const account = privateKeyToAccount(("0x" + "66".repeat(32)) as Hex);
    const permitSig = await account.signMessage({ message: "permit-pipeline" });
    const order: string[] = [];
    const gas = { callGasLimit: 210_000n, verificationGasLimit: 180_000n, preVerificationGas: 55_000n };
    const fees = { maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 50_000_000n };
    const paymasterData = ("0x" + "22".repeat(129)) as Hex;
    const paymasterVerificationGasLimit = 60_000n;
    const paymasterPostOpGasLimit = 0n;

    const outcome = await submitSponsoredErc2612Activation(
      {
        ...baseDeps({
          fees: async () => {
            order.push("fees");
            return fees;
          },
          paymasterStub: async () => {
            order.push("stub");
            return {
              paymaster: PAYMASTER,
              paymasterData: ("0x" + "11".repeat(129)) as Hex,
              paymasterVerificationGasLimit,
              paymasterPostOpGasLimit,
            };
          },
          estimateUserOperationGas: async () => {
            order.push("estimate");
            return gas;
          },
          paymasterFinal: async (args: {
            nonce: bigint;
            callGasLimit: bigint;
            verificationGasLimit: bigint;
            preVerificationGas: bigint;
            maxFeePerGas: bigint;
            maxPriorityFeePerGas: bigint;
            paymasterVerificationGasLimit: bigint;
            paymasterPostOpGasLimit: bigint;
          }) => {
            order.push("final");
            expect(args.callGasLimit).toBe(gas.callGasLimit);
            expect(args.verificationGasLimit).toBe(gas.verificationGasLimit);
            expect(args.preVerificationGas).toBe(gas.preVerificationGas);
            const call = buildActivateErc2612SponsoredCall({
              spender: SPENDER,
              owner: OWNER,
              token: TOKEN,
              value: 1_000n,
              deadline: 2_000_000_000n,
              signature: permitSig,
            });
            const callData = encodeFunctionData({
              abi: controlled4337AccountAbi,
              functionName: "execute",
              args: [call.to, call.value, call.data],
            });
            const userOpHash = packedUserOperationHash(
              {
                sender: executor,
                nonce: args.nonce,
                initCode: "0x",
                callData,
                accountGasLimits: packUint128Pair(args.verificationGasLimit, args.callGasLimit),
                preVerificationGas: args.preVerificationGas,
                gasFees: packUint128Pair(args.maxPriorityFeePerGas, args.maxFeePerGas),
                paymasterAndData: concat([
                  PAYMASTER,
                  pad(toHex(args.paymasterVerificationGasLimit), { size: 16 }),
                  pad(toHex(args.paymasterPostOpGasLimit), { size: 16 }),
                  paymasterData,
                ]),
                signature: "0x",
              },
              ENTRY_POINT_V07,
              11155111,
            );
            return {
              paymaster: PAYMASTER,
              paymasterData,
              paymasterVerificationGasLimit: args.paymasterVerificationGasLimit,
              paymasterPostOpGasLimit: args.paymasterPostOpGasLimit,
              userOpHash,
            };
          },
          persistSignedUserOp: async () => {
            order.push("persist");
          },
          peekUserOperationReceipt: async () => null,
          sendUserOperation: async (packed: {
            sender: Address;
            nonce: bigint;
            initCode: Hex;
            callData: Hex;
            accountGasLimits: Hex;
            preVerificationGas: bigint;
            gasFees: Hex;
            paymasterAndData: Hex;
            signature: Hex;
          }) => {
            order.push("send");
            expect(BigInt(`0x${packed.accountGasLimits.slice(34)}`)).toBe(gas.callGasLimit);
            expect(BigInt(`0x${packed.accountGasLimits.slice(2, 34)}`)).toBe(gas.verificationGasLimit);
            expect(packed.preVerificationGas).toBe(gas.preVerificationGas);
            expect(BigInt(`0x${packed.gasFees.slice(34)}`)).toBe(fees.maxFeePerGas);
            expect(packed.signature).not.toBe("0x");
            return packedUserOperationHash(packed, ENTRY_POINT_V07, 11155111);
          },
          waitForUserOperationReceipt: async () => {
            order.push("receipt");
            return { success: true, txHash: ("0x" + "99".repeat(32)) as Hex };
          },
        }),
      } as never,
      {
        planId: PLAN_ID,
        owner: OWNER,
        token: TOKEN,
        value: 1_000n,
        deadline: 2_000_000_000n,
        signature: permitSig,
      },
    );

    expect(order).toEqual(["fees", "stub", "estimate", "final", "persist", "send", "receipt"]);
    expect(outcome.kind).toBe("submitted");
  });

  it("should resume with a receipt when the op already landed (no resubmit)", async () => {
    const stub = vi.fn();
    const estimate = vi.fn();
    const final = vi.fn();
    const send = vi.fn();
    const existingHash = ("0x" + "ab".repeat(32)) as Hex;
    const txHash = ("0x" + "cd".repeat(32)) as Hex;

    const outcome = await submitSponsoredErc2612Activation(
      {
        ...baseDeps({
          paymasterStub: stub,
          estimateUserOperationGas: estimate,
          paymasterFinal: final,
          persistSignedUserOp: async () => undefined,
          peekUserOperationReceipt: async (hash: Hex) => {
            expect(hash).toBe(existingHash);
            return { success: true, txHash };
          },
          sendUserOperation: send,
          waitForUserOperationReceipt: async () => {
            throw new Error("should peek, not wait");
          },
        }),
      } as never,
      {
        planId: PLAN_ID,
        owner: OWNER,
        token: TOKEN,
        value: 1n,
        deadline: 1n,
        signature: ("0x" + "11".repeat(65)) as Hex,
        existing: {
          userOpHash: existingHash,
          state: "PAYMASTER_DATA_ISSUED",
          userOpNonce: 0n,
          signedUserOp: null,
        },
      },
    );

    expect(outcome).toEqual({ kind: "submitted", hash: txHash, nonce: 0 });
    expect(stub).not.toHaveBeenCalled();
    expect(estimate).not.toHaveBeenCalled();
    expect(final).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("should resubmit the persisted signed UserOp when no receipt yet (pre-send crash window)", async () => {
    const existingHash = ("0x" + "ef".repeat(32)) as Hex;
    const txHash = ("0x" + "12".repeat(32)) as Hex;
    const signedUserOp = {
      sender: executor,
      nonce: 0n,
      initCode: "0x" as Hex,
      callData: "0xdead" as Hex,
      accountGasLimits: packUint128Pair(1n, 1n),
      preVerificationGas: 1n,
      gasFees: packUint128Pair(1n, 1n),
      paymasterAndData: ("0x" + PAYMASTER.slice(2) + "00".repeat(32) + "11".repeat(65)) as Hex,
      signature: ("0x" + "99".repeat(65)) as Hex,
    };
    // Align hash with what resume recomputes.
    const realHash = packedUserOperationHash(signedUserOp, ENTRY_POINT_V07, 11155111);
    const send = vi.fn(async (packed: typeof signedUserOp) => {
      expect(packed.signature).toBe(signedUserOp.signature);
      expect(packed.nonce).toBe(0n);
      return realHash;
    });

    const outcome = await submitSponsoredErc2612Activation(
      {
        ...baseDeps({
          paymasterStub: async () => {
            throw new Error("no stub on resume");
          },
          estimateUserOperationGas: async () => {
            throw new Error("no estimate on resume");
          },
          paymasterFinal: async () => {
            throw new Error("no final on resume");
          },
          persistSignedUserOp: async () => undefined,
          peekUserOperationReceipt: async () => null,
          sendUserOperation: send,
          waitForUserOperationReceipt: async (hash: Hex) => {
            expect(hash).toBe(realHash);
            return { success: true, txHash };
          },
        }),
      } as never,
      {
        planId: PLAN_ID,
        owner: OWNER,
        token: TOKEN,
        value: 1n,
        deadline: 1n,
        signature: ("0x" + "11".repeat(65)) as Hex,
        existing: {
          userOpHash: realHash,
          state: "PAYMASTER_DATA_ISSUED",
          userOpNonce: 0n,
          signedUserOp,
        },
      },
    );

    expect(outcome).toEqual({ kind: "submitted", hash: txHash, nonce: 0 });
    expect(send).toHaveBeenCalledTimes(1);
    void existingHash;
  });

  it("should return uncertain with the bound hash when send fails (no new nonce on retry)", async () => {
    const account = privateKeyToAccount(("0x" + "77".repeat(32)) as Hex);
    const permitSig = await account.signMessage({ message: "lost-response" });
    let boundHash: Hex = "0x";

    const outcome = await submitSponsoredErc2612Activation(
      {
        ...baseDeps({
          paymasterStub: async () => ({
            paymaster: PAYMASTER,
            paymasterData: ("0x" + "11".repeat(129)) as Hex,
            paymasterVerificationGasLimit: 60_000n,
            paymasterPostOpGasLimit: 0n,
          }),
          estimateUserOperationGas: async () => ({
            callGasLimit: 100_000n,
            verificationGasLimit: 120_000n,
            preVerificationGas: 40_000n,
          }),
          paymasterFinal: async (args: {
            nonce: bigint;
            callGasLimit: bigint;
            verificationGasLimit: bigint;
            preVerificationGas: bigint;
            maxFeePerGas: bigint;
            maxPriorityFeePerGas: bigint;
            paymasterVerificationGasLimit: bigint;
            paymasterPostOpGasLimit: bigint;
          }) => {
            const call = buildActivateErc2612SponsoredCall({
              spender: SPENDER,
              owner: OWNER,
              token: TOKEN,
              value: 5_000n,
              deadline: 3_000_000_000n,
              signature: permitSig,
            });
            const callData = encodeFunctionData({
              abi: controlled4337AccountAbi,
              functionName: "execute",
              args: [call.to, call.value, call.data],
            });
            const paymasterData = ("0x" + "22".repeat(129)) as Hex;
            boundHash = packedUserOperationHash(
              {
                sender: executor,
                nonce: args.nonce,
                initCode: "0x",
                callData,
                accountGasLimits: packUint128Pair(args.verificationGasLimit, args.callGasLimit),
                preVerificationGas: args.preVerificationGas,
                gasFees: packUint128Pair(args.maxPriorityFeePerGas, args.maxFeePerGas),
                paymasterAndData: concat([
                  PAYMASTER,
                  pad(toHex(args.paymasterVerificationGasLimit), { size: 16 }),
                  pad(toHex(args.paymasterPostOpGasLimit), { size: 16 }),
                  paymasterData,
                ]),
                signature: "0x",
              },
              ENTRY_POINT_V07,
              11155111,
            );
            return {
              paymaster: PAYMASTER,
              paymasterData,
              paymasterVerificationGasLimit: args.paymasterVerificationGasLimit,
              paymasterPostOpGasLimit: args.paymasterPostOpGasLimit,
              userOpHash: boundHash,
            };
          },
          persistSignedUserOp: async () => undefined,
          peekUserOperationReceipt: async () => null,
          sendUserOperation: async () => {
            throw new Error("network timeout after broadcast");
          },
          waitForUserOperationReceipt: async () => {
            throw new Error("should not wait when send threw");
          },
        }),
      } as never,
      {
        planId: PLAN_ID,
        owner: OWNER,
        token: TOKEN,
        value: 5_000n,
        deadline: 3_000_000_000n,
        signature: permitSig,
      },
    );

    expect(outcome.kind).toBe("uncertain");
    if (outcome.kind !== "uncertain") throw new Error("expected uncertain");
    expect(outcome.hash).toBe(boundHash);
  });

  it("should request distinct EntryPoint nonce keys for concurrent plan ids", async () => {
    const keys: bigint[] = [];
    const account = privateKeyToAccount(("0x" + "12".repeat(32)) as Hex);
    const permitSig = await account.signMessage({ message: "nonce-keys" });

    const makeSubmit = (planId: string) =>
      submitSponsoredErc2612Activation(
        {
          ...baseDeps({
            client: {
              getCode: async () => runtimeCode,
              readContract: async ({ functionName, args }: { functionName: string; args?: readonly unknown[] }) => {
                if (functionName === "getNonce") {
                  keys.push(args![1] as bigint);
                  return 0n;
                }
                if (functionName === "controller") return controller;
                if (functionName === "operator") return true;
                throw new Error(functionName);
              },
            },
            paymasterStub: async () => ({
              paymaster: PAYMASTER,
              paymasterData: ("0x" + "11".repeat(129)) as Hex,
              paymasterVerificationGasLimit: 60_000n,
              paymasterPostOpGasLimit: 0n,
            }),
            estimateUserOperationGas: async () => ({
              callGasLimit: 1n,
              verificationGasLimit: 1n,
              preVerificationGas: 1n,
            }),
            paymasterFinal: async () => {
              throw new Error("stop-after-nonce");
            },
            persistSignedUserOp: async () => undefined,
            peekUserOperationReceipt: async () => null,
            sendUserOperation: async () => ("0x" + "00".repeat(32)) as Hex,
            waitForUserOperationReceipt: async () => ({ success: true, txHash: ("0x" + "00".repeat(32)) as Hex }),
          }),
        } as never,
        {
          planId,
          owner: OWNER,
          token: TOKEN,
          value: 1n,
          deadline: 1n,
          signature: permitSig,
        },
      );

    await Promise.allSettled([makeSubmit(PLAN_ID), makeSubmit(PLAN_B)]);
    expect(keys).toHaveLength(2);
    expect(keys[0]).not.toBe(keys[1]);
  });
});
