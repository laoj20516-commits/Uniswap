import type { Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";
import {
  ERC2612_PERMIT_TYPEHASH,
  erc2612PermitTypedData,
  readErc2612Context,
  resolveErc2612Domain,
  verifyErc2612PermitSignature,
  type Erc2612Context,
} from "../src/onboarding/erc2612.js";
import { delegationDesignator } from "../src/gas/eip7702.js";
import { fakeUsdcChain, SEPOLIA_USDC, SEPOLIA_USDC_DOMAIN_SEPARATOR, EIP7702_DELEGATED_CODE } from "./erc2612Chain.js";
import { OWNER } from "./fixtures.js";

/** Read from Sepolia USDC (FiatTokenV2_2) with `cast call`. */
const SEPOLIA_USDC_PERMIT_TYPEHASH = "0x6e71edae12b1b97f4d1f60370fef10105fa2faae0126114a169c64845d6126c9" as const;
const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3" as const;

describe("EIP-2612 domain resolution", () => {
  it("matches Sepolia USDC's on-chain DOMAIN_SEPARATOR and PERMIT_TYPEHASH", () => {
    expect(ERC2612_PERMIT_TYPEHASH).toBe(SEPOLIA_USDC_PERMIT_TYPEHASH);
    expect(
      resolveErc2612Domain({
        domainSeparator: SEPOLIA_USDC_DOMAIN_SEPARATOR,
        chainId: 11155111,
        token: SEPOLIA_USDC,
        candidates: [
          { name: "USDC", version: "1" },
          { name: "USDC", version: "2" },
        ],
      }),
    ).toEqual({ name: "USDC", version: "2", chainId: 11155111, verifyingContract: SEPOLIA_USDC });
  });

  it("returns null instead of guessing when no candidate reproduces the separator", () => {
    const base = { domainSeparator: SEPOLIA_USDC_DOMAIN_SEPARATOR, token: SEPOLIA_USDC };
    expect(resolveErc2612Domain({ ...base, chainId: 1, candidates: [{ name: "USDC", version: "2" }] })).toBeNull();
    expect(resolveErc2612Domain({ ...base, chainId: 11155111, candidates: [{ name: "USD Coin", version: "2" }] })).toBeNull();
    expect(resolveErc2612Domain({ ...base, chainId: 11155111, candidates: [] })).toBeNull();
  });
});

describe("verifyErc2612PermitSignature", () => {
  const owner = privateKeyToAccount(generatePrivateKey());
  const context: Erc2612Context = {
    owner: owner.address,
    domain: { name: "USDC", version: "2", chainId: 11155111, verifyingContract: SEPOLIA_USDC },
    nonce: 0n,
    deadline: 1_800_000_000n,
  };

  it("accepts the owner's signature only for the exact spender, value and nonce", async () => {
    const signature = await owner.signTypedData(erc2612PermitTypedData(context, PERMIT2, 20_000_000n));

    expect(await verifyErc2612PermitSignature(context, PERMIT2, 20_000_000n, signature)).toBe(true);
    expect(await verifyErc2612PermitSignature(context, PERMIT2, 20_000_001n, signature)).toBe(false);
    expect(await verifyErc2612PermitSignature({ ...context, nonce: 1n }, PERMIT2, 20_000_000n, signature)).toBe(false);
    expect(await verifyErc2612PermitSignature(context, SEPOLIA_USDC, 20_000_000n, signature)).toBe(false);
  });
});

describe("readErc2612Context", () => {
  const deadline = 1_800_000_000n;
  const read = (ownerCode: Hex | undefined) =>
    readErc2612Context({ client: fakeUsdcChain(ownerCode).client, token: SEPOLIA_USDC, owner: OWNER, deadline });

  it("returns the USDC permit context for a code-less owner", async () => {
    const expected: Erc2612Context = {
      owner: OWNER,
      domain: { name: "USDC", version: "2", chainId: 11155111, verifyingContract: SEPOLIA_USDC },
      nonce: 0n,
      deadline,
    };
    expect(await read(undefined)).toEqual(expected);
    expect(await read("0x")).toEqual(expected);
  });

  it("excludes an EIP-7702 delegated EOA from EIP-2612", async () => {
    expect(await read(EIP7702_DELEGATED_CODE)).toBeNull();
  });

  describe("with allowlisted EIP-7702 delegates", () => {
    const ALLOWED = "0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B" as const;
    const readAllowing = (ownerCode: Hex | undefined) =>
      readErc2612Context({
        client: fakeUsdcChain(ownerCode).client,
        token: SEPOLIA_USDC,
        owner: OWNER,
        deadline,
        allowed7702Delegates: [ALLOWED],
      });

    it("should return the permit context when the owner delegates to an allowlisted implementation", async () => {
      expect(await readAllowing(delegationDesignator(ALLOWED))).toMatchObject({ owner: OWNER, nonce: 0n });
      expect(await readAllowing(`0xef0100${ALLOWED.slice(2)}`)).not.toBeNull();
    });

    it("should still return the permit context for a code-less owner", async () => {
      expect(await readAllowing(undefined)).not.toBeNull();
    });

    it("should exclude a delegation to any implementation outside the allowlist", async () => {
      expect(await readAllowing(EIP7702_DELEGATED_CODE)).toBeNull();
    });

    it("should exclude contract code that only starts like a designator", async () => {
      expect(await readAllowing(`${delegationDesignator(ALLOWED)}00`)).toBeNull();
      expect(await readAllowing("0x6080604052")).toBeNull();
    });
  });
});
