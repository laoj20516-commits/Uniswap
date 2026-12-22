import { describe, expect, it, vi } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import {
  type LockdownSignatureVerifier,
  REQUEST_LOCKDOWN_TYPES,
  requestLockdownMessage,
  syncNodeAuthDomain,
  timingSafeEqualString,
  verifyOwnerLockdownRequest,
} from "../src/auth/eip712.js";

const verifyingContract = "0x2f2a702c6CfFFB20262CE82f6cBB6deEE95cFA38" as const;
const chainId = 11155111;
const token = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238" as const;

async function signLockdown(key: `0x${string}`, owner: `0x${string}`, deadline: number) {
  return privateKeyToAccount(key).signTypedData({
    domain: syncNodeAuthDomain(chainId, verifyingContract),
    types: REQUEST_LOCKDOWN_TYPES,
    primaryType: "RequestLockdownCalldata",
    message: requestLockdownMessage({ owner, token, spender: verifyingContract, chainId, deadline }),
  });
}

describe("EIP-712 owner auth", () => {
  it("accepts a lockdown calldata request signed by the owner and rejects another signer", async () => {
    const ownerKey = generatePrivateKey();
    const owner = privateKeyToAccount(ownerKey).address;
    const deadline = 2_000;
    const verify = (signature: `0x${string}`) =>
      verifyOwnerLockdownRequest({
        chainId,
        verifyingContract,
        owner,
        token,
        spender: verifyingContract,
        deadline,
        signature,
        now: 1_000,
      });

    expect(await verify(await signLockdown(ownerKey, owner, deadline))).toBe(true);
    expect(await verify(await signLockdown(generatePrivateKey(), owner, deadline))).toBe(false);
  });

  it("rejects expired lockdown requests", async () => {
    const ownerKey = generatePrivateKey();
    const owner = privateKeyToAccount(ownerKey).address;
    const deadline = 1_000;
    expect(
      await verifyOwnerLockdownRequest({
        chainId,
        verifyingContract,
        owner,
        token,
        spender: verifyingContract,
        deadline,
        signature: await signLockdown(ownerKey, owner, deadline),
        now: deadline + 1,
      }),
    ).toBe(false);
  });

  it("should delegate signature checks to an injected verifier (ERC-1271 accounts) after the deadline check", async () => {
    const owner = privateKeyToAccount(generatePrivateKey()).address;
    const signature = `0x${"ab".repeat(100)}` as const;
    const verify = vi.fn<LockdownSignatureVerifier>().mockResolvedValue(true);
    const request = { chainId, verifyingContract, owner, token, spender: verifyingContract, signature, verify };

    expect(await verifyOwnerLockdownRequest({ ...request, deadline: 2_000, now: 1_000 })).toBe(true);
    expect(verify).toHaveBeenCalledWith(
      expect.objectContaining({ address: owner, primaryType: "RequestLockdownCalldata", signature }),
    );

    verify.mockClear();
    expect(await verifyOwnerLockdownRequest({ ...request, deadline: 1_000, now: 1_001 })).toBe(false);
    expect(verify).not.toHaveBeenCalled();
  });

  it("compares internal API keys in constant time for equal length", () => {
    expect(timingSafeEqualString("abcdefghijklmnop", "abcdefghijklmnop")).toBe(true);
    expect(timingSafeEqualString("abcdefghijklmnop", "abcdefghijklmnoX")).toBe(false);
    expect(timingSafeEqualString("short", "longer")).toBe(false);
  });
});
