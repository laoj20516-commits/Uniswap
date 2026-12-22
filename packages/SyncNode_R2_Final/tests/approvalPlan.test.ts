import { decodeFunctionData, getAddress, parseAbi, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import type { AccountCall } from "../src/onboarding/accountAuthorization.js";
import { allowanceTransferAbi } from "../src/permit2/client.js";
import { boundedSpenderAbi } from "../src/relayer/abi.js";
import {
  ApprovalPlanError,
  NoSponsoredApprovalError,
  planApproval,
  type ApprovalPlanInput,
} from "../src/onboarding/approvalPlan.js";
import { readErc2612Context } from "../src/onboarding/erc2612.js";
import { fakeUsdcChain, EIP7702_DELEGATED_CODE } from "./erc2612Chain.js";
import { OWNER, SPENDER, TOKEN } from "./fixtures.js";

const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3" as const;
const EXPIRATION = 1_800_000_000n;
const AMOUNT = 20_000_000n;
const erc20 = parseAbi(["function approve(address spender,uint256 amount) returns (bool)"]);

const noWallet = { supports4337: false, supports7702: false };
const allReady = { relayerReady: true, erc4337Ready: true };

function input(overrides: Partial<ApprovalPlanInput> = {}): ApprovalPlanInput {
  return {
    token: TOKEN,
    permit2: PERMIT2,
    spender: SPENDER,
    requiredAmount: AMOUNT,
    currentAllowance: 0n,
    wallet: noWallet,
    runtime: allReady,
    permit2Expiration: EXPIRATION,
    ...overrides,
  };
}

/** Decodes an account plan's calls into `target.function(args)` tuples. */
function describeCalls(calls: AccountCall[] | null) {
  if (calls === null) throw new Error("expected account calls");
  return calls.map((call) => {
    const to = getAddress(call.to);
    const abi = to === getAddress(PERMIT2) ? allowanceTransferAbi : to === getAddress(SPENDER) ? boundedSpenderAbi : erc20;
    const { functionName, args } = decodeFunctionData({ abi, data: call.data });
    return { to, functionName, args, value: call.value };
  });
}

const permit2Approve = {
  to: PERMIT2,
  functionName: "approve",
  args: [TOKEN, getAddress(SPENDER), AMOUNT, Number(EXPIRATION)],
  value: 0n,
};
const activate = { to: getAddress(SPENDER), functionName: "activatePermit2Allowance", args: [TOKEN], value: 0n };
const erc20Approve = (amount: bigint) => ({ to: TOKEN, functionName: "approve", args: [PERMIT2, amount], value: 0n });

describe("planApproval", () => {
  it("should sign a Permit2 PermitSingle (no owner transaction) when a code-less owner's allowance to Permit2 already covers the amount", () => {
    expect(planApproval(input({ currentAllowance: AMOUNT }))).toEqual({
      strategy: "RELAYER",
      authorization: "PERMIT2",
      calls: null,
      sponsored: true,
    });
  });

  it("should give a 4337 owner one sponsored batch: approve(Permit2), Permit2.approve(spender), activate", () => {
    const plan = planApproval(input({ wallet: { ...noWallet, supports4337: true } }));
    expect(plan).toMatchObject({
      strategy: "ERC4337_PAYMASTER",
      authorization: "PERMIT2_ACCOUNT",
      sponsored: true,
      permit2Approval: { amount: AMOUNT, expiration: EXPIRATION },
    });
    expect(describeCalls(plan.calls)).toEqual([erc20Approve(AMOUNT), permit2Approve, activate]);
  });

  it("should keep an ERC-20 allowance to Permit2 that already covers the amount (other Permit2 spenders keep working)", () => {
    const plan = planApproval(input({ wallet: { ...noWallet, supports4337: true }, currentAllowance: 2n ** 255n }));
    expect(plan.strategy).toBe("ERC4337_PAYMASTER");
    expect(describeCalls(plan.calls)).toEqual([permit2Approve, activate]);
  });

  it("should reset a smaller non-zero ERC-20 allowance to zero before raising it (USDT-style tokens)", () => {
    const plan = planApproval(input({ wallet: { ...noWallet, supports4337: true }, currentAllowance: 5n }));
    expect(describeCalls(plan.calls)).toEqual([erc20Approve(0n), erc20Approve(AMOUNT), permit2Approve, activate]);
  });

  it("should refuse an account plan without a Permit2 expiration, and an unlimited amount", () => {
    const { permit2Expiration: _omitted, ...withoutExpiration } = input({ wallet: { ...noWallet, supports4337: true } });
    expect(() => planApproval(withoutExpiration)).toThrow(/expiration missing/);
    expect(() =>
      planApproval(input({ wallet: { ...noWallet, supports4337: true }, requiredAmount: (1n << 160n) - 1n })),
    ).toThrow(/uint160.max rejected/);
  });

  it("ignores the legacy supports7702 flag for an ERC-4337 owner", () => {
    const plan = planApproval(input({ wallet: { supports4337: true, supports7702: true } }));
    expect(plan.strategy).toBe("ERC4337_PAYMASTER");
  });

  it("ignores raw 7702 capability instead of planning two signatures", () => {
    expect(() => planApproval(input({ wallet: { supports4337: false, supports7702: true } }))).toThrow(NoSponsoredApprovalError);
  });

  it("rejects with NO_SPONSORED_PATH when the owner would have to pay gas", () => {
    let caught: unknown;
    try {
      planApproval(input());
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(NoSponsoredApprovalError);
    expect(caught).toBeInstanceOf(ApprovalPlanError);
    if (!(caught instanceof NoSponsoredApprovalError)) throw new Error("expected NoSponsoredApprovalError");
    expect(caught.code).toBe("NO_SPONSORED_PATH");
    expect(caught.message).toMatch(/No sponsored approval path/);

    expect(() =>
      planApproval(input({ wallet: { ...noWallet, supports4337: true }, runtime: { ...allReady, erc4337Ready: false } })),
    ).toThrow(NoSponsoredApprovalError);
  });

  it("prefers a single EIP-2612 permit to the spender over every wallet strategy when the token accepts one", () => {
    const erc2612 = {
      owner: OWNER,
      domain: { name: "USDC", version: "2", chainId: 11155111, verifyingContract: TOKEN },
      nonce: 3n,
      deadline: 1_800_000_000n,
    };
    const plan = planApproval(input({ wallet: { supports4337: false, supports7702: true }, erc2612 }));
    expect(plan).toMatchObject({
      strategy: "EIP2612_PERMIT",
      authorization: "ERC2612_DIRECT",
      calls: null,
      sponsored: true,
    });
    if (plan.strategy !== "EIP2612_PERMIT") throw new Error("expected EIP-2612 plan");
    expect(plan.typedData.message).toEqual({
      owner: OWNER,
      spender: SPENDER,
      value: 20_000_000n,
      nonce: 3n,
      deadline: 1_800_000_000n,
    });

    expect(planApproval(input({ currentAllowance: 20_000_000n, erc2612 })).strategy).toBe("RELAYER");
    const otherToken = { ...erc2612, domain: { ...erc2612.domain, verifyingContract: PERMIT2 } };
    expect(() => planApproval(input({ erc2612: otherToken }))).toThrow(/another token/);
  });

  it("never offers EIP-2612 to a 4337 smart account, even when the token and a code-less address allow it", () => {
    const erc2612 = {
      owner: OWNER,
      domain: { name: "USDC", version: "2", chainId: 11155111, verifyingContract: TOKEN },
      nonce: 0n,
      deadline: 1_800_000_000n,
    };
    expect(planApproval(input({ wallet: { ...noWallet, supports4337: true }, erc2612 })).strategy).toBe(
      "ERC4337_PAYMASTER",
    );
    expect(() =>
      planApproval(input({ wallet: { ...noWallet, supports4337: true }, runtime: { ...allReady, erc4337Ready: false }, erc2612 })),
    ).toThrow(NoSponsoredApprovalError);
  });

  it("rejects delegated EOAs without a supported path instead of falling back to two signatures", async () => {
    const planForUsdcOwner = async (ownerCode: Hex | undefined, overrides: Partial<ApprovalPlanInput>) => {
      const erc2612 = await readErc2612Context({
        client: fakeUsdcChain(ownerCode).client,
        token: TOKEN,
        owner: OWNER,
        deadline: 1_800_000_000n,
      });
      return planApproval(input({ ...overrides, ...(erc2612 ? { erc2612 } : {}) }));
    };
    const with7702 = { wallet: { ...noWallet, supports7702: true } };

    expect((await planForUsdcOwner(undefined, with7702)).strategy).toBe("EIP2612_PERMIT");

    await expect(planForUsdcOwner(EIP7702_DELEGATED_CODE, with7702)).rejects.toThrow(NoSponsoredApprovalError);
    await expect(planForUsdcOwner("0x", with7702)).resolves.toMatchObject({ strategy: "EIP2612_PERMIT" });
  });

  it("rejects plans that could not complete", () => {
    expect(() => planApproval(input({ runtime: { ...allReady, relayerReady: false } }))).toThrow(ApprovalPlanError);
    expect(() => planApproval(input({ requiredAmount: 0n }))).toThrow(/greater than zero/);
  });
});
