import { decodeFunctionData, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";
import { boundedSpenderAbi } from "../src/relayer/abi.js";
import { buildActivateErc2612SponsoredCall, splitErc2612Signature } from "../src/sponsored/sponsoredErc2612Call.js";

const SPENDER = "0xC6Dcb35A2C97d5c9c8eCbB97eA9Fed5f6bD639D3" as Address;
const OWNER = "0x3F665E12f3A0457b1633117F12d3067c3334E38F" as Address;
const TOKEN = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238" as Address;

describe("sponsoredErc2612Call", () => {
  it("should split a 65-byte signature into v, r, s", async () => {
    const account = privateKeyToAccount(("0x" + "22".repeat(32)) as Hex);
    const signature = await account.signMessage({ message: "permit" });
    const parts = splitErc2612Signature(signature);
    expect(parts.r).toMatch(/^0x[0-9a-fA-F]{64}$/);
    expect(parts.s).toMatch(/^0x[0-9a-fA-F]{64}$/);
    expect(parts.v === 27 || parts.v === 28).toBe(true);
  });

  it("should encode activateErc2612Permit for the spender with the permit fields", async () => {
    const account = privateKeyToAccount(("0x" + "33".repeat(32)) as Hex);
    const signature = await account.signMessage({ message: "activate" });
    const call = buildActivateErc2612SponsoredCall({
      spender: SPENDER,
      owner: OWNER,
      token: TOKEN,
      value: 1_000_000n,
      deadline: 1_792_000_000n,
      signature,
    });
    expect(call.to).toBe(SPENDER);
    expect(call.value).toBe(0n);
    expect(call.kind).toBe("ACTIVATE_ERC2612");
    const decoded = decodeFunctionData({ abi: boundedSpenderAbi, data: call.data });
    expect(decoded.functionName).toBe("activateErc2612Permit");
    expect(decoded.args[0]).toBe(OWNER);
    expect(decoded.args[1]).toBe(TOKEN);
    expect(decoded.args[2]).toBe(1_000_000n);
    expect(decoded.args[3]).toBe(1_792_000_000n);
  });
});
