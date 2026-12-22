/**
 * Regression: runSponsoredErc2612Activation must speak EntryPoint v0.7 wire format only —
 * estimate must not carry v0.6 `paymasterAndData`; Final must keep paymaster gas fields
 * even when stub paymasterData is omitted.
 */
import { toHex, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";
import type { PermitPlanRecord } from "../src/onboarding/permitPlan.js";
import {
  controlledAccountCodeHash,
  controlledAccountRuntimeCode,
  predictControlledAccount,
  type Level2Binding,
} from "../src/sponsored/accounts.js";
import type { PackedUserOperation } from "../src/sponsored/executionEvidence.js";
import {
  ENTRY_POINT_V07,
  SPONSORED_PLAN_VERSION,
  computePlanHash,
  type SponsoredPlanTerms,
} from "../src/sponsored/plan.js";
import { buildActivateErc2612SponsoredCall } from "../src/sponsored/sponsoredErc2612Call.js";
import { runSponsoredErc2612Activation } from "../src/sponsored/sponsoredErc2612AppSubmit.js";
import { parseUserOperation } from "../src/sponsored/userOperation.js";

const FACTORY = "0x26c0658c19803026Cac9f9125a93f3829F7F59a6" as Address;
const IMPLEMENTATION = "0xAbCdEf0123456789AbCdEf0123456789AbCdEf01" as Address;
const PAYMASTER = "0x12071F2D32bBD1D9715af3D6A097FD538b9f68dC" as Address;
const SPENDER = "0xC6Dcb35A2C97d5c9c8eCbB97eA9Fed5f6bD639D3" as Address;
const OWNER = "0x3F665E12f3A0457b1633117F12d3067c3334E38F" as Address;
const TOKEN = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238" as Address;
const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3" as Address;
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
  permit2: PERMIT2,
};

const PLAN_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const PLAN_TOKEN = ("0x" + "ab".repeat(32)) as Hex;
const V06_FIELDS = ["initCode", "paymasterAndData", "eip7702Auth", "authorization"] as const;

function planWithCall(call: ReturnType<typeof buildActivateErc2612SponsoredCall>, signature: Hex): PermitPlanRecord {
  const issued: SponsoredPlanTerms = {
    version: SPONSORED_PLAN_VERSION,
    planId: PLAN_ID,
    policyId: "test-policy",
    chainId: 11155111,
    controller,
    executionAccount: executor,
    accountFamily: "ERC4337",
    accountImplementation: IMPLEMENTATION,
    accountFactory: FACTORY,
    accountCodeHash: binding.codeHash,
    entryPoint: ENTRY_POINT_V07,
    expectedPaymaster: PAYMASTER,
    token: TOKEN,
    permit2: PERMIT2,
    spender: SPENDER,
    amount: 1_000_000n,
    expiration: 2_000_000_000n,
    createdAt: 1_700_000_000n,
    expiresAt: 2_000_000_000n,
    calls: [call],
  };
  return {
    planId: PLAN_ID,
    owner: OWNER,
    chainId: 11155111,
    token: TOKEN,
    permit2: PERMIT2,
    spender: SPENDER,
    amount: 1_000_000n,
    method: "ERC2612",
    permitTtlSeconds: 2_592_000,
    permit2Expiration: issued.expiration,
    createdBlock: 1n,
    expiresAt: issued.expiresAt,
    erc2612Domain: { name: "T", version: "1" },
    permit: null,
    erc2612Permit: { nonce: 0n, deadline: 2_000_000_000n },
    signature,
    activation: { status: "NONE", txHash: null, relayerNonce: null, grantedAmount: null, error: null },
    sponsored: {
      version: SPONSORED_PLAN_VERSION,
      policyId: issued.policyId,
      controller: issued.controller,
      executionAccount: issued.executionAccount,
      accountFamily: "ERC4337",
      accountImplementation: issued.accountImplementation,
      accountFactory: issued.accountFactory,
      accountCodeHash: issued.accountCodeHash,
      entryPoint: issued.entryPoint,
      expectedPaymaster: issued.expectedPaymaster,
      createdAt: issued.createdAt,
      calls: [call],
      planHash: computePlanHash(issued),
      clientTokenHash: ("0x" + "cd".repeat(32)) as Hex,
      state: "ISSUED",
      stubCount: 0,
      userOpNonce: null,
      costWei: null,
      paymaster: null,
      userOpHash: null,
      signedUserOp: null,
      planToken: PLAN_TOKEN,
      txHash: null,
      grantedAmount: null,
      actualGasCost: null,
      error: null,
    },
  };
}

describe("runSponsoredErc2612Activation wire format", () => {
  it("should estimate without v0.6 paymasterAndData and keep paymaster gas fields on Final", async () => {
    const account = privateKeyToAccount(("0x" + "66".repeat(32)) as Hex);
    const permitSig = await account.signMessage({ message: "app-submit-wire" });
    const call = buildActivateErc2612SponsoredCall({
      spender: SPENDER,
      owner: OWNER,
      token: TOKEN,
      value: 1_000_000n,
      deadline: 2_000_000_000n,
      signature: permitSig,
    });
    const plan = planWithCall(call, permitSig);

    const gas = { callGasLimit: 210_000n, verificationGasLimit: 180_000n, preVerificationGas: 55_000n };
    const stubData = ("0x" + "11".repeat(129)) as Hex;
    const finalData = ("0x" + "22".repeat(129)) as Hex;
    const pmVerif = 60_000n;
    const pmPost = 0n;

    let estimateOp: Record<string, unknown> | undefined;
    let finalOp: Record<string, unknown> | undefined;
    let sendOp: Record<string, unknown> | undefined;
    let persistedHash: Hex | undefined;

    const outcome = await runSponsoredErc2612Activation({
      chainId: 11155111,
      spender: SPENDER,
      settings: {
        executor,
        executorControllerKey: CONTROLLER_KEY,
        factory: FACTORY,
        paymaster: PAYMASTER,
        paymasterSignerKey: CONTROLLER_KEY,
        policyId: "test-policy",
        bundlerUrl: "http://bundler",
        minPaymasterStakeWei: 1n,
      },
      binding,
      plan,
      signature: permitSig,
      planToken: PLAN_TOKEN,
      client: {
        getCode: async () => runtimeCode,
        readContract: async ({ functionName }: { functionName: string }) => {
          if (functionName === "getNonce") return 0n;
          if (functionName === "controller") return controller;
          if (functionName === "operator") return true;
          throw new Error(functionName);
        },
      } as never,
      baseFeePerGas: async () => 1_000_000_000n,
      maxPriorityFeeWei: 50_000_000n,
      gate: async (body: unknown) => {
        const req = body as { method: string; params: unknown[] };
        const op = req.params[0] as Record<string, unknown>;
        if (req.method === "pm_getPaymasterStubData") {
          return {
            status: 200,
            body: {
              result: {
                paymaster: PAYMASTER,
                paymasterData: stubData,
                paymasterVerificationGasLimit: toHex(pmVerif),
                paymasterPostOpGasLimit: toHex(pmPost),
              },
            },
          };
        }
        if (req.method === "pm_getPaymasterData") {
          finalOp = op;
          for (const field of V06_FIELDS) {
            expect(op).not.toHaveProperty(field);
          }
          expect(op.paymasterVerificationGasLimit).toBe(toHex(pmVerif));
          expect(op.paymasterPostOpGasLimit).toBe(toHex(pmPost));
          expect(op.callGasLimit).toBe(toHex(gas.callGasLimit));
          expect(op.verificationGasLimit).toBe(toHex(gas.verificationGasLimit));
          expect(op.preVerificationGas).toBe(toHex(gas.preVerificationGas));
          // Final may omit stub paymasterData; gas fields must still parse as signable.
          expect(op.paymasterData).toBeUndefined();
          const parsed = parseUserOperation(op);
          expect(parsed.ok).toBe(true);
          if (parsed.ok) {
            expect(parsed.userOp.paymasterVerificationGasLimit).toBe(pmVerif);
            expect(parsed.userOp.paymasterPostOpGasLimit).toBe(pmPost);
          }
          return {
            status: 200,
            body: {
              result: {
                paymaster: PAYMASTER,
                paymasterData: finalData,
                paymasterVerificationGasLimit: toHex(pmVerif),
                paymasterPostOpGasLimit: toHex(pmPost),
              },
            },
          };
        }
        throw new Error(`unexpected gate method ${req.method}`);
      },
      bundler: async (body: unknown) => {
        const req = body as { method: string; params: unknown[] };
        if (req.method === "eth_estimateUserOperationGas") {
          estimateOp = req.params[0] as Record<string, unknown>;
          for (const field of V06_FIELDS) {
            expect(estimateOp).not.toHaveProperty(field);
          }
          expect(estimateOp.paymaster).toBe(PAYMASTER);
          expect(typeof estimateOp.paymasterData).toBe("string");
          expect(estimateOp.paymasterVerificationGasLimit).toBe(toHex(pmVerif));
          expect(estimateOp.paymasterPostOpGasLimit).toBe(toHex(pmPost));
          expect(parseUserOperation(estimateOp).ok).toBe(true);
          return {
            status: 200,
            body: {
              result: {
                callGasLimit: toHex(gas.callGasLimit),
                verificationGasLimit: toHex(gas.verificationGasLimit),
                preVerificationGas: toHex(gas.preVerificationGas),
              },
            },
          };
        }
        if (req.method === "eth_sendUserOperation") {
          sendOp = req.params[0] as Record<string, unknown>;
          for (const field of V06_FIELDS) {
            expect(sendOp).not.toHaveProperty(field);
          }
          expect(sendOp.paymaster).toBe(PAYMASTER);
          expect(typeof sendOp.paymasterData).toBe("string");
          expect(sendOp.paymasterVerificationGasLimit).toBeDefined();
          expect(sendOp.paymasterPostOpGasLimit).toBeDefined();
          if (persistedHash === undefined) throw new Error("persist must run before send");
          return { status: 200, body: { result: persistedHash } };
        }
        if (req.method === "eth_getUserOperationReceipt") {
          return {
            status: 200,
            body: {
              result: {
                success: true,
                receipt: { transactionHash: ("0x" + "99".repeat(32)) as Hex },
              },
            },
          };
        }
        throw new Error(`unexpected bundler method ${req.method}`);
      },
      ledger: {
        transition: async () => true,
      } as never,
      persistSignedUserOp: async (_packed: PackedUserOperation, userOpHash: Hex) => {
        persistedHash = userOpHash;
      },
    });

    expect(estimateOp).toBeDefined();
    expect(finalOp).toBeDefined();
    expect(sendOp).toBeDefined();
    expect(outcome).toEqual({
      kind: "submitted",
      hash: "0x" + "99".repeat(32),
      nonce: 0,
    });
  });
});
