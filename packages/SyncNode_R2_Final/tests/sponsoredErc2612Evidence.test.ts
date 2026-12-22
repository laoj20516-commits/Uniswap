import { encodeFunctionData, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";
import { controlled4337AccountAbi } from "../src/sponsored/accounts.js";
import { buildActivateErc2612SponsoredCall } from "../src/sponsored/sponsoredErc2612Call.js";
import {
  assertOwnerActivationReadback,
  bindErc2612ActivationEvidence,
} from "../src/sponsored/sponsoredErc2612Evidence.js";

const SPENDER = "0xC6Dcb35A2C97d5c9c8eCbB97eA9Fed5f6bD639D3" as Address;
const OWNER = "0x3F665E12f3A0457b1633117F12d3067c3334E38F" as Address;
const TOKEN = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238" as Address;
const EXECUTOR = "0x1111111111111111111111111111111111111111" as Address;
const HASH = ("0x" + "ab".repeat(32)) as Hex;

describe("bindErc2612ActivationEvidence", () => {
  it("should bind Permit → plan calldata → Executor UserOp callData → userOpHash", async () => {
    const account = privateKeyToAccount(("0x" + "88".repeat(32)) as Hex);
    const permitSignature = await account.signMessage({ message: "evidence" });
    const planned = buildActivateErc2612SponsoredCall({
      spender: SPENDER,
      owner: OWNER,
      token: TOKEN,
      value: 42_000n,
      deadline: 1_800_000_000n,
      signature: permitSignature,
    });
    const userOpCallData = encodeFunctionData({
      abi: controlled4337AccountAbi,
      functionName: "execute",
      args: [planned.to, planned.value, planned.data],
    });
    expect(
      bindErc2612ActivationEvidence({
        owner: OWNER,
        token: TOKEN,
        spender: SPENDER,
        value: 42_000n,
        deadline: 1_800_000_000n,
        permitSignature,
        plannedCalls: [planned],
        executor: EXECUTOR,
        userOpSender: EXECUTOR,
        userOpCallData,
        boundUserOpHash: HASH,
        computedUserOpHash: HASH,
      }),
    ).toBeNull();
  });

  it("should refuse when userOp.sender is not the project Executor", async () => {
    const account = privateKeyToAccount(("0x" + "99".repeat(32)) as Hex);
    const permitSignature = await account.signMessage({ message: "bad-sender" });
    const planned = buildActivateErc2612SponsoredCall({
      spender: SPENDER,
      owner: OWNER,
      token: TOKEN,
      value: 1n,
      deadline: 1n,
      signature: permitSignature,
    });
    const mismatch = bindErc2612ActivationEvidence({
      owner: OWNER,
      token: TOKEN,
      spender: SPENDER,
      value: 1n,
      deadline: 1n,
      permitSignature,
      plannedCalls: [planned],
      executor: EXECUTOR,
      userOpSender: OWNER,
      userOpCallData: encodeFunctionData({
        abi: controlled4337AccountAbi,
        functionName: "execute",
        args: [planned.to, planned.value, planned.data],
      }),
      boundUserOpHash: HASH,
      computedUserOpHash: HASH,
    });
    expect(mismatch?.code).toBe("EXECUTOR_SENDER_MISMATCH");
  });

  it("should refuse when bound userOpHash does not match the computed hash", async () => {
    const account = privateKeyToAccount(("0x" + "aa".repeat(32)) as Hex);
    const permitSignature = await account.signMessage({ message: "hash" });
    const planned = buildActivateErc2612SponsoredCall({
      spender: SPENDER,
      owner: OWNER,
      token: TOKEN,
      value: 1n,
      deadline: 1n,
      signature: permitSignature,
    });
    const mismatch = bindErc2612ActivationEvidence({
      owner: OWNER,
      token: TOKEN,
      spender: SPENDER,
      value: 1n,
      deadline: 1n,
      permitSignature,
      plannedCalls: [planned],
      executor: EXECUTOR,
      userOpSender: EXECUTOR,
      userOpCallData: encodeFunctionData({
        abi: controlled4337AccountAbi,
        functionName: "execute",
        args: [planned.to, planned.value, planned.data],
      }),
      boundUserOpHash: HASH,
      computedUserOpHash: ("0x" + "00".repeat(32)) as Hex,
    });
    expect(mismatch?.code).toBe("USEROP_HASH_MISMATCH");
  });
});

describe("assertOwnerActivationReadback", () => {
  it("should require the user EOA allowance, ERC20_ALLOWANCE source, lifetime and expiry", () => {
    expect(
      assertOwnerActivationReadback({
        owner: OWNER,
        token: TOKEN,
        spender: SPENDER,
        allowance: 100n,
        expectedAmount: 100n,
        pullSource: "ERC20_ALLOWANCE",
        remainingLifetime: 100n,
        erc2612Expiry: 2_000n,
        nowSeconds: 1_000n,
      }),
    ).toBeNull();
  });

  it("should refuse when owner allowance is below the plan amount", () => {
    expect(
      assertOwnerActivationReadback({
        owner: OWNER,
        token: TOKEN,
        spender: SPENDER,
        allowance: 50n,
        expectedAmount: 100n,
        pullSource: "ERC20_ALLOWANCE",
        remainingLifetime: 100n,
        erc2612Expiry: 2_000n,
        nowSeconds: 1_000n,
      })?.code,
    ).toBe("OWNER_ALLOWANCE_TOO_LOW");
  });

  it("should refuse Executor-shaped success that leaves the owner inactive", () => {
    expect(
      assertOwnerActivationReadback({
        owner: OWNER,
        token: TOKEN,
        spender: SPENDER,
        allowance: 100n,
        expectedAmount: 100n,
        pullSource: "PERMIT2",
        remainingLifetime: 100n,
        erc2612Expiry: 2_000n,
        nowSeconds: 1_000n,
      })?.code,
    ).toBe("OWNER_SOURCE_NOT_ERC20");
  });
});
