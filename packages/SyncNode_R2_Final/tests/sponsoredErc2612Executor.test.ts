import { describe, expect, it } from "vitest";
import type { Address, Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  controlledAccountCodeHash,
  predictControlledAccount,
  type Level2Binding,
} from "../src/sponsored/accounts.js";
import {
  assertExecutorReady,
  SponsoredErc2612Refusal,
} from "../src/sponsored/sponsoredErc2612Executor.js";

const FACTORY = "0x26c0658c19803026Cac9f9125a93f3829F7F59a6" as Address;
const IMPLEMENTATION = "0xAbCdEf0123456789AbCdEf0123456789AbCdEf01" as Address;
const PAYMASTER = "0x12071F2D32bBD1D9715af3D6A097FD538b9f68dC" as Address;
const SPENDER = "0xC6Dcb35A2C97d5c9c8eCbB97eA9Fed5f6bD639D3" as Address;
const CONTROLLER_KEY = ("0x" + "44".repeat(32)) as Hex;
const controller = privateKeyToAccount(CONTROLLER_KEY).address;
const executor = predictControlledAccount({
  factory: FACTORY,
  implementation: IMPLEMENTATION,
  controller,
});

const binding: Level2Binding = {
  chainId: 11155111,
  entryPoint: "0x0000000071727De22E5E9d8BAf0edAc6f37da032",
  factory: FACTORY,
  implementation: IMPLEMENTATION,
  codeHash: controlledAccountCodeHash(IMPLEMENTATION),
  paymaster: PAYMASTER,
  paymasterSigner: controller,
  permit2: "0x000000000022D473030F116dDEE9F6B43aC78BA3",
};

describe("assertExecutorReady", () => {
  it("should refuse when SPONSOR_ERC2612_EXECUTOR is not the predicted Controlled4337Account", async () => {
    await expect(
      assertExecutorReady({
        settings: {
          enabled: true,
          executor: "0x1111111111111111111111111111111111111111",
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
        reads: {
          getCode: async () => undefined,
          accountController: async () => controller,
          isOperator: async () => true,
        },
      }),
    ).rejects.toMatchObject({ code: "EXECUTOR_ADDRESS_MISMATCH" } satisfies Partial<SponsoredErc2612Refusal>);
  });

  it("should refuse when the Executor is not a BoundedSpender operator", async () => {
    await expect(
      assertExecutorReady({
        settings: {
          enabled: true,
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
        reads: {
          getCode: async () => undefined,
          accountController: async () => controller,
          isOperator: async () => false,
        },
      }),
    ).rejects.toMatchObject({ code: "EXECUTOR_NOT_OPERATOR" } satisfies Partial<SponsoredErc2612Refusal>);
  });

  it("should accept a predicted undeployed Executor that is an operator", async () => {
    const ready = await assertExecutorReady({
      settings: {
        enabled: true,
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
      reads: {
        getCode: async () => undefined,
        accountController: async () => controller,
        isOperator: async () => true,
      },
    });
    expect(ready.controller).toBe(controller);
  });
});
