import { hashTypedData } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";
import { PERMIT_SINGLE_TYPES, permit2Domain, toViemPermitSingle } from "../src/permit2/typedData.js";
import type { PermitSingle } from "../src/types.js";

// Shared with test/BoundedPermit2Spender.realPermit2.t.sol: the Forge suite submits this exact
// signature to the deployed Sepolia Permit2 bytecode, so both sides must change together.
const ANVIL_KEY_0 = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3";
const SEPOLIA_CHAIN_ID = 11155111;
const EXPECTED_DIGEST = "0x050a693bf0955e9a84b3eae1af0c54f2934c0e947aa7ac274f000db15281b949";
const EXPECTED_SIGNATURE =
  "0xb09b505661c436b2f768e1346e814b7f989a1c28b3f3e9d5ef1d21514cf7257475d5429ee852a4c58ffa68c78561c61372dfe1a33cce58056cb73350bae13dd31c";

const vectorPermit: PermitSingle = {
  details: {
    token: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
    amount: 20_000_000n,
    expiration: 1794155761n,
    nonce: 0n,
  },
  spender: "0x0000000000000000000000000000000000b0ded5",
  sigDeadline: 1791565561n,
};

const typedData = {
  domain: permit2Domain(SEPOLIA_CHAIN_ID, PERMIT2),
  types: PERMIT_SINGLE_TYPES,
  primaryType: "PermitSingle",
  message: toViemPermitSingle(vectorPermit),
} as const;

describe("Permit2 PermitSingle cross-layer vector", () => {
  it("hashes to the digest the real Permit2 verifies on Sepolia", () => {
    expect(hashTypedData(typedData)).toBe(EXPECTED_DIGEST);
  });

  it("produces the deterministic signature replayed by the Forge real-Permit2 suite", async () => {
    const account = privateKeyToAccount(ANVIL_KEY_0);
    expect(account.address).toBe("0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266");
    expect(await account.signTypedData(typedData)).toBe(EXPECTED_SIGNATURE);
  });
});
