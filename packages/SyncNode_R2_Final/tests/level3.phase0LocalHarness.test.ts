import { describe, expect, it } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { getAddress, type Address, type Hex } from "viem";
import { buildLevel3ActivationCalls } from "../src/level3/activation.js";
import {
  LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS,
  LEVEL3_ENTRY_POINT_V07,
  Level3UnsupportedError,
} from "../src/level3/accountAdapter.js";
import { createLevel3PlanDraft } from "../src/level3/plan.js";
import { verifyLevel3ActivationEvidence } from "../src/level3/executionEvidence.js";
import { Level3GateRefusal, validateLevel3Sponsorship } from "../src/level3/level3PaymasterValidator.js";
import { canResumeSameUserOp, nextStatusAfterUnknown } from "../src/level3/recovery.js";
import {
  PHASE0_HARNESS_DELEGATE,
  createPhase0LocalHarnessAdapter,
  encodePhase0HarnessCalls,
  harnessAuthorizationMessage,
  type Phase0HarnessOperation,
} from "../src/level3/phase0/localHarnessAdapter.js";
import {
  classifyPhase0LocalOutcome,
  validatePhase0HarnessSponsorship,
} from "../src/level3/phase0/localSponsorship.js";
import {
  clearPhase0EvidenceForTests,
  listPhase0Evidence,
} from "../src/level3/phase0/verificationRegistry.js";
import { runPhase0ReadOnlyProbe } from "../src/level3/phase0/probe.js";

const SPENDER = "0xC6Dcb35A2C97d5c9c8eCbB97eA9Fed5f6bD639D3" as Address;
const TOKEN = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238" as Address;
const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3" as Address;
const PAYMASTER = "0x12071F2D32bBD1D9715af3D6A097FD538b9f68dC" as Address;
const OTHER_PAYMASTER = "0x1111111111111111111111111111111111111111" as Address;
const POLICY_HASH = ("0x" + "77".repeat(32)) as Hex;

function activationCalls(budget = 1_000_000n, policyHash: Hex = POLICY_HASH) {
  return buildLevel3ActivationCalls({
    token: TOKEN,
    permit2: PERMIT2,
    spender: SPENDER,
    lifetimeBudget: budget,
    permit2Expiration: Math.floor(Date.now() / 1000) + 86_400,
    policyHash,
  });
}

function harnessOp(
  owner: Address,
  calls: ReturnType<typeof activationCalls>,
  overrides: Partial<Phase0HarnessOperation> = {},
): Phase0HarnessOperation {
  return {
    chainId: 11155111,
    owner,
    executionAccount: owner,
    calls,
    entryPoint: LEVEL3_ENTRY_POINT_V07,
    expectedPaymaster: PAYMASTER,
    delegateImplementation: PHASE0_HARNESS_DELEGATE,
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    authorizationNonce: 1n,
    ...overrides,
  };
}

describe("Phase 0 local harness (formal allowlist untouched)", () => {
  it("should keep formal allowlist empty and harness inspect as unsupported", async () => {
    expect(LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS.size).toBe(0);
    const account = privateKeyToAccount(generatePrivateKey());
    const adapter = createPhase0LocalHarnessAdapter({
      owner: account.address,
      signerAddress: account.address,
    });
    const binding = await adapter.inspectAccount(account.address, 11155111);
    expect(binding.support).toBe("unsupported");
    expect(binding.executionAccount).toBe(getAddress(account.address));
    expect(binding.delegateImplementation).toBe(PHASE0_HARNESS_DELEGATE);
  });

  it("should require owner == executionAccount (EOA is executor and asset owner)", async () => {
    const account = privateKeyToAccount(generatePrivateKey());
    const adapter = createPhase0LocalHarnessAdapter({
      owner: account.address,
      signerAddress: account.address,
    });
    const other = "0x0000000000000000000000000000000000000001" as Address;
    await expect(
      adapter.verifyAuthorization(
        harnessOp(account.address, activationCalls(), { executionAccount: other }),
        { kind: "typedData", raw: "0x01" },
      ),
    ).rejects.toThrow(/owner == executionAccount/);
  });

  it("should bind user authorization to exact calls", async () => {
    const account = privateKeyToAccount(generatePrivateKey());
    const adapter = createPhase0LocalHarnessAdapter({
      owner: account.address,
      signerAddress: account.address,
    });
    const calls = activationCalls();
    const op = harnessOp(account.address, calls);
    const prepared = await adapter.prepareAuthorization(op);
    const message = String((prepared.payload as { message: string }).message);
    const signature = await account.signMessage({ message });
    await expect(adapter.verifyAuthorization(op, { kind: "typedData", raw: signature })).resolves.toBeUndefined();
  });

  it("should fail when amount (ERC-20 approve) is tampered after signing", async () => {
    const account = privateKeyToAccount(generatePrivateKey());
    const adapter = createPhase0LocalHarnessAdapter({
      owner: account.address,
      signerAddress: account.address,
    });
    const calls = activationCalls(1_000_000n);
    const op = harnessOp(account.address, calls);
    const prepared = await adapter.prepareAuthorization(op);
    const message = String((prepared.payload as { message: string }).message);
    const signature = await account.signMessage({ message });
    const tampered = harnessOp(account.address, activationCalls(2_000_000n));
    await expect(
      adapter.verifyAuthorization(tampered, { kind: "typedData", raw: signature }),
    ).rejects.toThrow(Level3UnsupportedError);
  });

  it("should fail when recipient (spender / activate target) is tampered", async () => {
    const account = privateKeyToAccount(generatePrivateKey());
    const adapter = createPhase0LocalHarnessAdapter({
      owner: account.address,
      signerAddress: account.address,
    });
    const calls = activationCalls();
    const op = harnessOp(account.address, calls);
    const prepared = await adapter.prepareAuthorization(op);
    const message = String((prepared.payload as { message: string }).message);
    const signature = await account.signMessage({ message });
    const evilSpender = "0x2222222222222222222222222222222222222222" as Address;
    const tamperedCalls = buildLevel3ActivationCalls({
      token: TOKEN,
      permit2: PERMIT2,
      spender: evilSpender,
      lifetimeBudget: 1_000_000n,
      permit2Expiration: Math.floor(Date.now() / 1000) + 86_400,
      policyHash: POLICY_HASH,
    });
    await expect(
      adapter.verifyAuthorization(harnessOp(account.address, tamperedCalls), {
        kind: "typedData",
        raw: signature,
      }),
    ).rejects.toThrow(Level3UnsupportedError);
  });

  it("should fail when chainId or authorization nonce is tampered", async () => {
    const account = privateKeyToAccount(generatePrivateKey());
    const adapter = createPhase0LocalHarnessAdapter({
      owner: account.address,
      signerAddress: account.address,
    });
    const calls = activationCalls();
    const op = harnessOp(account.address, calls);
    const prepared = await adapter.prepareAuthorization(op);
    const message = String((prepared.payload as { message: string }).message);
    const signature = await account.signMessage({ message });
    await expect(
      adapter.verifyAuthorization(harnessOp(account.address, calls, { chainId: 1 }), {
        kind: "typedData",
        raw: signature,
      }),
    ).rejects.toThrow(Level3UnsupportedError);
    await expect(
      adapter.verifyAuthorization(harnessOp(account.address, calls, { authorizationNonce: 99n }), {
        kind: "typedData",
        raw: signature,
      }),
    ).rejects.toThrow(Level3UnsupportedError);
  });

  it("should fail on wrong or missing paymaster in local sponsorship checks", () => {
    const owner = privateKeyToAccount(generatePrivateKey()).address;
    const calls = activationCalls();
    const plan = {
      owner,
      executionAccount: owner,
      chainId: 11155111,
      delegateImplementation: PHASE0_HARNESS_DELEGATE,
      expectedPaymaster: PAYMASTER,
      spender: SPENDER,
      policyHash: POLICY_HASH,
      calls,
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      authorizationNonce: 1n,
    };
    expect(() =>
      validatePhase0HarnessSponsorship({
        plan,
        userOp: {
          sender: owner,
          callData: encodePhase0HarnessCalls(calls),
          decodedCalls: [...calls],
          paymaster: null,
          authorizationNonce: 1n,
        },
        nowMs: Date.now(),
      }),
    ).toThrow(/Paymaster is required/);
    expect(() =>
      validatePhase0HarnessSponsorship({
        plan,
        userOp: {
          sender: owner,
          callData: encodePhase0HarnessCalls(calls),
          decodedCalls: [...calls],
          paymaster: OTHER_PAYMASTER,
          authorizationNonce: 1n,
        },
        nowMs: Date.now(),
      }),
    ).toThrow(Level3GateRefusal);
  });

  it("should refuse an activation batch that names a different policyHash than the plan", () => {
    const owner = privateKeyToAccount(generatePrivateKey()).address;
    const calls = activationCalls(1_000_000n, ("0x" + "99".repeat(32)) as Hex);
    const plan = {
      owner,
      executionAccount: owner,
      chainId: 11155111,
      delegateImplementation: PHASE0_HARNESS_DELEGATE,
      expectedPaymaster: PAYMASTER,
      spender: SPENDER,
      policyHash: POLICY_HASH,
      calls,
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      authorizationNonce: 1n,
    };
    expect(() =>
      validatePhase0HarnessSponsorship({
        plan,
        userOp: {
          sender: owner,
          callData: encodePhase0HarnessCalls(calls),
          decodedCalls: [...calls],
          paymaster: PAYMASTER,
          authorizationNonce: 1n,
        },
        nowMs: Date.now(),
      }),
    ).toThrow(/must name the plan policyHash/);
  });

  it("should reject replay of the same harness authorization", async () => {
    const account = privateKeyToAccount(generatePrivateKey());
    const adapter = createPhase0LocalHarnessAdapter({
      owner: account.address,
      signerAddress: account.address,
    });
    const op = harnessOp(account.address, activationCalls());
    const prepared = await adapter.prepareAuthorization(op);
    const message = String((prepared.payload as { message: string }).message);
    const signature = await account.signMessage({ message });
    await adapter.verifyAuthorization(op, { kind: "typedData", raw: signature });
    await expect(
      adapter.verifyAuthorization(op, { kind: "typedData", raw: signature }),
    ).rejects.toThrow(/replay/);
  });

  it("should distinguish SUCCESS, FAILED, and UNKNOWN locally (backend-style)", () => {
    expect(
      classifyPhase0LocalOutcome({ receiptKnown: false, executionSuccess: null, evidenceOk: false }),
    ).toBe("UNKNOWN");
    expect(
      classifyPhase0LocalOutcome({ receiptKnown: true, executionSuccess: null, evidenceOk: false }),
    ).toBe("UNKNOWN");
    expect(
      classifyPhase0LocalOutcome({ receiptKnown: true, executionSuccess: true, evidenceOk: true }),
    ).toBe("SUCCESS");
    expect(
      classifyPhase0LocalOutcome({ receiptKnown: true, executionSuccess: false, evidenceOk: false }),
    ).toBe("FAILED");
    expect(
      classifyPhase0LocalOutcome({ receiptKnown: true, executionSuccess: true, evidenceOk: false }),
    ).toBe("FAILED");
  });

  it("should keep formal validateLevel3Sponsorship refusing harness delegate (isolation)", () => {
    const owner = privateKeyToAccount(generatePrivateKey()).address;
    const calls = activationCalls();
    const plan = createLevel3PlanDraft({
      planId: "55555555-5555-5555-5555-555555555555",
      chainId: 11155111,
      owner,
      spender: SPENDER,
      policyHash: ("0x" + "55".repeat(32)) as Hex,
      mode: "STANDING",
      calls,
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      nowMs: Date.now(),
      walletSupport: "supported",
      delegateImplementation: PHASE0_HARNESS_DELEGATE,
      entryPoint: LEVEL3_ENTRY_POINT_V07,
      expectedPaymaster: PAYMASTER,
    });
    expect(() =>
      validateLevel3Sponsorship({
        plan,
        userOp: { sender: owner, callData: "0x", decodedCalls: [...calls] },
        nowMs: Date.now(),
        expectedPaymaster: PAYMASTER,
        encodeCalls: encodePhase0HarnessCalls,
      }),
    ).toThrow(/not an allowlisted/);
    expect(LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS.size).toBe(0);
  });

  it("should classify evidence VERIFIED only on success; UNKNOWN resume stays same UserOp", () => {
    const owner = privateKeyToAccount(generatePrivateKey()).address;
    const plan = createLevel3PlanDraft({
      planId: "66666666-6666-6666-6666-666666666666",
      chainId: 11155111,
      owner,
      spender: SPENDER,
      policyHash: ("0x" + "66".repeat(32)) as Hex,
      mode: "STANDING",
      calls: [],
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      nowMs: Date.now(),
      walletSupport: "unsupported",
      delegateImplementation: null,
      entryPoint: null,
      expectedPaymaster: null,
    });
    const failed = verifyLevel3ActivationEvidence(plan, {
      userOpHash: ("0x" + "11".repeat(32)) as Hex,
      txHash: ("0x" + "22".repeat(32)) as Hex,
      entryPoint: LEVEL3_ENTRY_POINT_V07,
      sender: owner,
      paymaster: null,
      success: false,
      delegatedButFailed: true,
      activated: false,
      revoked: false,
      paused: false,
      policyHash: null,
      erc20AllowanceToPermit2: 0n,
      permit2AllowanceToSpender: 0n,
      spentLifetime: 0n,
    });
    expect(failed.ok).toBe(false);
    plan.status = "UNKNOWN";
    expect(nextStatusAfterUnknown(plan)).toBe("UNKNOWN");
    expect(
      canResumeSameUserOp(plan, {
        planId: plan.planId,
        userOpHash: ("0x" + "33".repeat(32)) as Hex,
        signedUserOp: "0x01",
        nonce: 7n,
        submittedAtMs: Date.now(),
      }),
    ).toBe(true);
  });

  it("should record read-only probe evidence without touching formal allowlist", async () => {
    clearPhase0EvidenceForTests();
    const owner = privateKeyToAccount(generatePrivateKey()).address;
    const record = await runPhase0ReadOnlyProbe({
      client: {
        getCode: async () => "0x",
        readContract: async () => {
          throw new Error("no owner");
        },
      } as never,
      chainId: 11155111,
      owner,
      wallet: { walletName: "Harness", walletVersion: "0", accountType: "eoa" },
      walletCapabilityReport: {
        atomicBatch: "unsupported",
        unsupportedMethods: ["wallet_sendCalls"],
        signatureFormats: [],
        batchEncodingHint: null,
      },
    });
    expect(record.formalAllowlistUntouched).toBe(true);
    expect(record.interfaces.status).toBe("failed");
    expect(listPhase0Evidence()).toHaveLength(1);
    expect(LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS.size).toBe(0);
    expect(harnessAuthorizationMessage(harnessOp(owner, activationCalls()), "0x")).toContain("Phase0HarnessAuthorization");
  });
});
