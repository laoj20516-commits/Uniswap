import { hashTypedData, type Address, type Hex, type SignedAuthorization } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { describe, expect, it, vi } from "vitest";
import { NumericBoundsError, UINT160_MAX } from "../src/amount.js";
import { delegateFromCode, delegationDesignator } from "../src/gas/eip7702.js";
import {
  authorizationViolation,
  bootstrapDeadlineFor,
  bootstrapDelegatedOwner,
  buildDelegatePolicy,
  DelegateFlowError,
  delegateDisclosure,
  delegateRevokeTypedData,
  delegateStatus,
  policyViolation,
  relayOwnerRevoke,
  selectAmountTier,
  type DelegateBootstrapDeps,
  type DelegatePolicy,
  type DelegateRevokeDeps,
  type DelegateTerms,
} from "../src/onboarding/delegate7702.js";
import { CHAIN_ID, OTHER_TOKEN, SPENDER, TOKEN, TREASURY } from "./fixtures.js";

const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3" as const;
const RELAYER = "0x979e3c91D6e9B03BDD8bD269C5FD5af4E3535af6" as const;
const DELEGATE = "0x5F5F5f5F5F5F5F5F5f5F5F5f5f5F5f5F5f5F5F5f" as const;
const HASH = "0x4444444444444444444444444444444444444444444444444444444444444444" as const;
const WINDOW = 86_400;
const NOW = 1_790_000_000n;

const terms: DelegateTerms = {
  permit2: PERMIT2,
  spender: SPENDER,
  relayer: RELAYER,
  amountTiers: [5_000_000n, 1_000_000n, 2_000_000n],
  permit2TtlSeconds: 30 * 86_400,
  bootstrapWindowSeconds: WINDOW,
};

function policyFor(required = 1_500_000n): DelegatePolicy {
  const policy = buildDelegatePolicy(terms, TOKEN, required, NOW);
  if (policy === null) throw new Error("fixture policy must exist");
  return policy;
}

const owner = privateKeyToAccount(generatePrivateKey());
const stranger = privateKeyToAccount(generatePrivateKey());

function signAuthorization(
  signer = owner,
  overrides: { chainId?: number; contractAddress?: Address; nonce?: number } = {},
): Promise<SignedAuthorization> {
  return signer.signAuthorization({
    chainId: overrides.chainId ?? CHAIN_ID,
    contractAddress: overrides.contractAddress ?? DELEGATE,
    nonce: overrides.nonce ?? 0,
  });
}

async function rejection(promise: Promise<unknown>): Promise<DelegateFlowError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DelegateFlowError) return error;
    throw error;
  }
  throw new Error("expected a DelegateFlowError");
}

describe("delegate policy", () => {
  it("should pick the smallest tier that covers the required amount", () => {
    expect(selectAmountTier(terms.amountTiers, 1_500_000n)).toBe(2_000_000n);
    expect(selectAmountTier(terms.amountTiers, 1_000_000n)).toBe(1_000_000n);
    expect(selectAmountTier(terms.amountTiers, 5_000_001n)).toBeNull();
  });

  it("should refuse zero and unlimited required amounts", () => {
    expect(() => selectAmountTier(terms.amountTiers, 0n)).toThrow(NumericBoundsError);
    expect(() => selectAmountTier(terms.amountTiers, UINT160_MAX)).toThrow(NumericBoundsError);
  });

  it("should give owners planning in the same window the same deadline, one to two windows ahead", () => {
    const start = (NOW / BigInt(WINDOW)) * BigInt(WINDOW);
    const early = bootstrapDeadlineFor(start, WINDOW);
    const late = bootstrapDeadlineFor(start + BigInt(WINDOW) - 1n, WINDOW);
    expect(early).toBe(late);
    expect(BigInt(early) - (start + BigInt(WINDOW) - 1n)).toBeGreaterThan(BigInt(WINDOW) - 1n);
    expect(BigInt(early) - start).toBe(2n * BigInt(WINDOW));
  });

  it("should build a policy with no owner field, so owners on the same terms share a delegate", () => {
    const policy = policyFor();
    expect(policy).toEqual({
      permit2: PERMIT2,
      spender: SPENDER,
      token: TOKEN,
      relayer: RELAYER,
      amount: 2_000_000n,
      permit2Ttl: 30 * 86_400,
      bootstrapDeadline: bootstrapDeadlineFor(NOW, WINDOW),
    });
    expect(buildDelegatePolicy(terms, TOKEN.toLowerCase() as Address, 1_500_000n, NOW)).toEqual(policy);
  });

  it("should accept only policies this server issues", () => {
    const policy = policyFor();
    expect(policyViolation(policy, terms, NOW)).toBeNull();
    expect(policyViolation({ ...policy, relayer: stranger.address }, terms, NOW)).toMatch(/relayer/);
    expect(policyViolation({ ...policy, spender: TREASURY }, terms, NOW)).toMatch(/spender/);
    expect(policyViolation({ ...policy, amount: 3_000_000n }, terms, NOW)).toMatch(/tier/);
    expect(policyViolation({ ...policy, permit2Ttl: 365 * 86_400 }, terms, NOW)).toMatch(/lifetime/);
    expect(policyViolation(policy, terms, BigInt(policy.bootstrapDeadline))).toMatch(/passed/);
    expect(policyViolation({ ...policy, bootstrapDeadline: policy.bootstrapDeadline + 1 }, terms, NOW)).toMatch(/issues/);
    expect(policyViolation({ ...policy, bootstrapDeadline: policy.bootstrapDeadline + WINDOW }, terms, NOW)).toMatch(
      /issues/,
    );
  });
});

describe("authorizationViolation", () => {
  const check = (authorization: SignedAuthorization, ownerNonce = 0) =>
    authorizationViolation({ authorization, owner: owner.address, delegate: DELEGATE, chainId: CHAIN_ID, ownerNonce });

  it("should accept the owner's authorization to the policy delegate at the current nonce", async () => {
    expect(await check(await signAuthorization())).toBeNull();
  });

  it("should refuse cross-chain, foreign-delegate, stale and foreign-signer authorizations", async () => {
    expect(await check(await signAuthorization(owner, { chainId: 0 }))).toMatch(/chain/);
    expect(await check(await signAuthorization(owner, { contractAddress: TREASURY }))).toMatch(/another contract/);
    expect(await check(await signAuthorization(owner, { nonce: 1 }))).toMatch(/nonce/);
    expect(await check(await signAuthorization(stranger))).toMatch(/not signed by the owner/);
  });
});

describe("bootstrapDelegatedOwner", () => {
  function makeDeps(overrides: Partial<DelegateBootstrapDeps> = {}) {
    const policy = policyFor();
    const deps = {
      chainId: CHAIN_ID,
      terms,
      nowSeconds: () => NOW,
      isTokenSupported: vi.fn<DelegateBootstrapDeps["isTokenSupported"]>().mockResolvedValue(true),
      predictDelegate: vi.fn<DelegateBootstrapDeps["predictDelegate"]>().mockResolvedValue(DELEGATE),
      ensureDelegateDeployed: vi.fn<DelegateBootstrapDeps["ensureDelegateDeployed"]>().mockResolvedValue(DELEGATE),
      readOwnerState: vi
        .fn<DelegateBootstrapDeps["readOwnerState"]>()
        .mockResolvedValue({ code: undefined, nonce: 0 }),
      submitBootstrap: vi
        .fn<DelegateBootstrapDeps["submitBootstrap"]>()
        .mockResolvedValue({ kind: "submitted", hash: HASH, nonce: 3 }),
      waitForReceipt: vi.fn<DelegateBootstrapDeps["waitForReceipt"]>().mockResolvedValue({ status: "success" }),
      readActivation: vi.fn<DelegateBootstrapDeps["readActivation"]>().mockResolvedValue({
        delegationCode: delegationDesignator(DELEGATE),
        bootstrapped: true,
        source: "PERMIT2",
        permit2Amount: policy.amount,
        permit2Expiration: NOW + 30n * 86_400n,
      }),
      ...overrides,
    } satisfies DelegateBootstrapDeps;
    return deps;
  }

  it("should send the owner's only signature with bootstrap() and confirm from chain state", async () => {
    const deps = makeDeps();
    const authorization = await signAuthorization();
    const policy = policyFor();

    const result = await bootstrapDelegatedOwner(deps, { owner: owner.address, policy, authorization });

    expect(result).toEqual({
      status: "CONFIRMED",
      hash: HASH,
      delegate: DELEGATE,
      permit2Amount: policy.amount,
      permit2Expiration: NOW + 30n * 86_400n,
    });
    expect(deps.ensureDelegateDeployed).toHaveBeenCalledWith(policy);
    expect(deps.submitBootstrap).toHaveBeenCalledWith({ owner: owner.address, authorization });
  });

  it("should treat a lowercase owner address the same as the checksummed one", async () => {
    const deps = makeDeps();
    const lower = owner.address.toLowerCase() as Address;
    const result = await bootstrapDelegatedOwner(deps, {
      owner: lower,
      policy: policyFor(),
      authorization: await signAuthorization(),
    });
    expect(result.status).toBe("CONFIRMED");
    expect(deps.readOwnerState).toHaveBeenCalledWith(owner.address);
  });

  it("should call bootstrap() without an authorization once the owner is already delegated", async () => {
    const deps = makeDeps({
      readOwnerState: vi
        .fn<DelegateBootstrapDeps["readOwnerState"]>()
        .mockResolvedValue({ code: delegationDesignator(DELEGATE), nonce: 4 }),
    });
    await bootstrapDelegatedOwner(deps, { owner: owner.address, policy: policyFor() });
    expect(deps.submitBootstrap).toHaveBeenCalledWith({ owner: owner.address });
  });

  it("should refuse before deploying or broadcasting when the authorization is missing or forged", async () => {
    const missing = makeDeps();
    expect((await rejection(bootstrapDelegatedOwner(missing, { owner: owner.address, policy: policyFor() }))).status).toBe(
      400,
    );

    const forged = makeDeps();
    const error = await rejection(
      bootstrapDelegatedOwner(forged, {
        owner: owner.address,
        policy: policyFor(),
        authorization: await signAuthorization(stranger),
      }),
    );
    expect(error.status).toBe(401);
    for (const deps of [missing, forged]) {
      expect(deps.ensureDelegateDeployed).not.toHaveBeenCalled();
      expect(deps.submitBootstrap).not.toHaveBeenCalled();
    }
  });

  it("should refuse a policy it did not issue before touching the chain", async () => {
    const deps = makeDeps();
    const error = await rejection(
      bootstrapDelegatedOwner(deps, {
        owner: owner.address,
        policy: { ...policyFor(), relayer: stranger.address },
        authorization: await signAuthorization(),
      }),
    );
    expect(error.status).toBe(400);
    expect(deps.predictDelegate).not.toHaveBeenCalled();
  });

  it("should not replace another delegation unless the owner acknowledged exactly that delegation", async () => {
    const legacy = "0x4337084D9E255Ff0702461CF8895CE9E3b5Ff108" as const;
    const delegatedElsewhere = () =>
      makeDeps({
        readOwnerState: vi
          .fn<DelegateBootstrapDeps["readOwnerState"]>()
          .mockResolvedValue({ code: delegationDesignator(legacy), nonce: 2 }),
      });
    const authorization = await signAuthorization(owner, { nonce: 2 });

    for (const replaceDelegation of [undefined, TREASURY]) {
      const deps = delegatedElsewhere();
      const error = await rejection(
        bootstrapDelegatedOwner(deps, {
          owner: owner.address,
          policy: policyFor(),
          authorization,
          ...(replaceDelegation ? { replaceDelegation } : {}),
        }),
      );
      expect(error.status).toBe(409);
      expect(error.message).toContain(legacy);
      expect(deps.ensureDelegateDeployed).not.toHaveBeenCalled();
      expect(deps.submitBootstrap).not.toHaveBeenCalled();
    }

    const acknowledged = delegatedElsewhere();
    const result = await bootstrapDelegatedOwner(acknowledged, {
      owner: owner.address,
      policy: policyFor(),
      authorization,
      replaceDelegation: legacy.toLowerCase() as Address,
    });
    expect(result.status).toBe("CONFIRMED");
    expect(acknowledged.submitBootstrap).toHaveBeenCalledWith({ owner: owner.address, authorization });
  });

  it("should refuse owners that are contracts rather than EOAs", async () => {
    const deps = makeDeps({
      readOwnerState: vi.fn<DelegateBootstrapDeps["readOwnerState"]>().mockResolvedValue({ code: "0x6080", nonce: 1 }),
    });
    const error = await rejection(
      bootstrapDelegatedOwner(deps, { owner: owner.address, policy: policyFor(), authorization: await signAuthorization() }),
    );
    expect(error.message).toMatch(/contract/);
    expect(deps.submitBootstrap).not.toHaveBeenCalled();
  });

  it("should map rejected, uncertain and reverted broadcasts to deterministic outcomes", async () => {
    const authorization = await signAuthorization();
    const input = { owner: owner.address, policy: policyFor(), authorization };

    const rejected = makeDeps({
      submitBootstrap: vi
        .fn<DelegateBootstrapDeps["submitBootstrap"]>()
        .mockResolvedValue({ kind: "rejected", error: "execution reverted: BootstrapExpired" }),
    });
    expect((await rejection(bootstrapDelegatedOwner(rejected, input))).status).toBe(400);

    const uncertain = makeDeps({
      submitBootstrap: vi
        .fn<DelegateBootstrapDeps["submitBootstrap"]>()
        .mockResolvedValue({ kind: "uncertain", error: "timeout", hash: HASH }),
    });
    expect(await bootstrapDelegatedOwner(uncertain, input)).toEqual({
      status: "UNKNOWN",
      delegate: DELEGATE,
      hash: HASH,
      error: "timeout",
    });

    const reverted = makeDeps({
      waitForReceipt: vi.fn<DelegateBootstrapDeps["waitForReceipt"]>().mockResolvedValue({ status: "reverted" }),
    });
    expect((await rejection(bootstrapDelegatedOwner(reverted, input))).message).toMatch(/delegation may already be in place/);
  });

  it("should not report CONFIRMED when the mined transaction left the spender unactivated", async () => {
    const deps = makeDeps({
      readActivation: vi.fn<DelegateBootstrapDeps["readActivation"]>().mockResolvedValue({
        delegationCode: delegationDesignator(DELEGATE),
        bootstrapped: false,
        source: "NONE",
        permit2Amount: 0n,
        permit2Expiration: 0n,
      }),
    });
    const error = await rejection(
      bootstrapDelegatedOwner(deps, { owner: owner.address, policy: policyFor(), authorization: await signAuthorization() }),
    );
    expect(error.status).toBe(409);
  });
});

describe("relayOwnerRevoke", () => {
  const deadline = NOW + 600n;
  const signRevoke = (signer = owner, token: Address = TOKEN): Promise<Hex> =>
    signer.signTypedData(delegateRevokeTypedData({ owner: owner.address, token, spender: SPENDER, chainId: CHAIN_ID, deadline }));

  function makeDeps(overrides: Partial<DelegateRevokeDeps> = {}) {
    const deps = {
      chainId: CHAIN_ID,
      spender: SPENDER,
      nowSeconds: () => NOW,
      readRevocationState: vi
        .fn<DelegateRevokeDeps["readRevocationState"]>()
        .mockResolvedValue({ tokenDisabled: false, permit2Amount: 2_000_000n }),
      submitOwnerRevoke: vi
        .fn<DelegateRevokeDeps["submitOwnerRevoke"]>()
        .mockResolvedValue({ kind: "submitted", hash: HASH, nonce: 1 }),
      waitForReceipt: vi.fn<DelegateRevokeDeps["waitForReceipt"]>().mockResolvedValue({ status: "success" }),
      ...overrides,
    } satisfies DelegateRevokeDeps;
    return deps;
  }

  it("should relay the owner's signed revocation", async () => {
    const deps = makeDeps();
    const signature = await signRevoke();
    expect(await relayOwnerRevoke(deps, { owner: owner.address, token: TOKEN, deadline, signature })).toEqual({
      status: "CONFIRMED",
      hash: HASH,
    });
    expect(deps.submitOwnerRevoke).toHaveBeenCalledWith({ owner: owner.address, deadline, signature });
  });

  it("should refuse another signer, another token's signature and expired requests without broadcasting", async () => {
    const deps = makeDeps();
    const input = { owner: owner.address, token: TOKEN, deadline };
    expect((await rejection(relayOwnerRevoke(deps, { ...input, signature: await signRevoke(stranger) }))).status).toBe(401);
    expect(
      (await rejection(relayOwnerRevoke(deps, { ...input, signature: await signRevoke(owner, OTHER_TOKEN) }))).status,
    ).toBe(401);
    const expired = makeDeps({ nowSeconds: () => deadline });
    expect((await rejection(relayOwnerRevoke(expired, { ...input, signature: await signRevoke() }))).status).toBe(400);
    expect(deps.submitOwnerRevoke).not.toHaveBeenCalled();
    expect(expired.submitOwnerRevoke).not.toHaveBeenCalled();
  });

  it("should hash to the digest Bounded7702Delegate.revokeDigest computes on chain", () => {
    // Same vector as test_revokeDigestMatchesTheBackendTypedData in the forge suite.
    const typedData = delegateRevokeTypedData({
      owner: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
      token: "0x1111111111111111111111111111111111111111",
      spender: "0x2222222222222222222222222222222222222222",
      chainId: CHAIN_ID,
      deadline: 1_790_000_600n,
    });
    expect(hashTypedData(typedData)).toBe("0x8c9fddbc0acf6bc8469860ce8228b52bdb0af1f33f4d4885fdd673fc453ea36a");
  });

  it("should broadcast nothing when the revocation is already in effect", async () => {
    const deps = makeDeps({
      readRevocationState: vi
        .fn<DelegateRevokeDeps["readRevocationState"]>()
        .mockResolvedValue({ tokenDisabled: true, permit2Amount: 0n }),
    });
    expect(await relayOwnerRevoke(deps, { owner: owner.address, token: TOKEN, deadline, signature: await signRevoke() })).toEqual(
      { status: "ALREADY_REVOKED" },
    );
    expect(deps.submitOwnerRevoke).not.toHaveBeenCalled();
  });
});

describe("delegateDisclosure", () => {
  it("should list every term the wallet does not show, plus the standing-authorization statement", () => {
    const policy = policyFor();
    const disclosure = delegateDisclosure({
      policy,
      delegate: DELEGATE,
      treasury: TREASURY,
      maxPerPull: 1_000_000n,
      maxPerDay: 5_000_000n,
    });
    expect(disclosure).toMatchObject({
      token: TOKEN,
      permit2: PERMIT2,
      spender: SPENDER,
      delegate: DELEGATE,
      relayer: RELAYER,
      treasury: TREASURY,
      total: policy.amount,
      maxPerPull: 1_000_000n,
      maxPerDay: 5_000_000n,
      permit2ValidForSeconds: 30 * 86_400,
    });
    expect(disclosure.statement).toMatch(/multiple times within these limits without asking you again/);
    expect(disclosure.replacesDelegation).toBeNull();
    expect(disclosure).not.toHaveProperty("replacementWarning");
  });

  it("should warn that signing replaces the owner's current delegation", () => {
    const legacy = "0x4337084D9E255Ff0702461CF8895CE9E3b5Ff108" as const;
    const disclosure = delegateDisclosure({
      policy: policyFor(),
      delegate: DELEGATE,
      treasury: TREASURY,
      maxPerPull: 1_000_000n,
      maxPerDay: 5_000_000n,
      replacesDelegation: legacy,
    });
    expect(disclosure.replacesDelegation).toBe(legacy);
    expect(disclosure.replacementWarning).toContain(legacy);
    expect(disclosure.replacementWarning).toMatch(/not revoked/);
  });
});

describe("delegateFromCode", () => {
  it("should read the current delegate only from a well-formed designator", () => {
    const legacy = "0x4337084D9E255Ff0702461CF8895CE9E3b5Ff108" as const;
    expect(delegateFromCode(delegationDesignator(legacy))).toBe(legacy);
    expect(delegateFromCode(undefined)).toBeNull();
    expect(delegateFromCode("0x")).toBeNull();
    expect(delegateFromCode("0x6080604052")).toBeNull();
    expect(delegateFromCode(`${delegationDesignator(legacy)}00`)).toBeNull();
  });
});

describe("delegateStatus", () => {
  const amount = 1_000_000n;
  const activated = {
    delegationCode: delegationDesignator(DELEGATE),
    bootstrapped: true,
    source: "PERMIT2" as const,
    permit2Amount: amount,
    permit2Expiration: 1_800_000_000n,
  };

  it("should confirm only a delegated, bootstrapped owner activated for exactly the policy amount", () => {
    expect(delegateStatus(activated, DELEGATE, amount)).toEqual({
      status: "CONFIRMED",
      delegate: DELEGATE,
      permit2Amount: amount,
      permit2Expiration: 1_800_000_000n,
    });
  });

  it("should stay pending when any part of the bootstrap is missing", () => {
    const cases = [
      { ...activated, delegationCode: undefined },
      { ...activated, delegationCode: delegationDesignator("0x4337084D9E255Ff0702461CF8895CE9E3b5Ff108") },
      { ...activated, bootstrapped: false },
      { ...activated, source: "NONE" as const },
      { ...activated, permit2Amount: amount - 1n },
    ];
    for (const activation of cases) {
      expect(delegateStatus(activation, DELEGATE, amount).status).toBe("PENDING");
    }
  });
});
