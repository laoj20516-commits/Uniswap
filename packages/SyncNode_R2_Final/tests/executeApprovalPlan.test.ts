import { createPublicClient, createWalletClient, http } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { toCoinbaseSmartAccount } from "viem/account-abstraction";
import { sepolia } from "viem/chains";
import { describe, expect, it, vi } from "vitest";
import {
  ApprovalExecutionError,
  executeApprovalPlan,
  type ApprovalHelpers,
} from "../src/client/executeApprovalPlan.js";
import type { ApprovalPlan } from "../src/onboarding/approvalPlan.js";
import { sendSponsoredUserOperation } from "../src/gas/erc4337.js";
import { erc2612PermitTypedData } from "../src/onboarding/erc2612.js";
import { TOKEN } from "./fixtures.js";

const HASH = "0x3333333333333333333333333333333333333333333333333333333333333333" as const;
const SIGNATURE = `0x${"11".repeat(65)}` as const;
const calls = [
  { to: TOKEN, data: "0x095ea7b3" as const, value: 0n },
  { to: "0x000000000022D473030F116dDEE9F6B43aC78BA3" as const, data: "0x87517c45" as const, value: 0n },
];
const permit2Approval = { amount: 20_000_000n, expiration: 1_800_000_000n };
const account = privateKeyToAccount(generatePrivateKey());
const transport = http("http://127.0.0.1:1");
const walletClient = createWalletClient({ account, chain: sepolia, transport });
function makeHelpers() {
  return {
    signErc2612Permit: vi.fn<ApprovalHelpers["signErc2612Permit"]>().mockResolvedValue(SIGNATURE),
    sendSponsoredUserOperation: vi.fn<ApprovalHelpers["sendSponsoredUserOperation"]>().mockResolvedValue(HASH),
  } satisfies ApprovalHelpers;
}

describe("executeApprovalPlan", () => {
  it("rejects automatic 7702 authorization on a nominal ERC-4337 account before any network call", async () => {
    const smartAccount = await toCoinbaseSmartAccount({
      client: createPublicClient({ chain: sepolia, transport }),
      owners: [account],
      address: "0x00000000000000000000000000000000000AbCdE",
      version: "1.1",
    });
    await expect(sendSponsoredUserOperation({
      account: { ...smartAccount, authorization: { address: TOKEN, account } },
      rpcUrl: "http://127.0.0.1:1",
      bundlerUrl: "http://127.0.0.1:1",
      paymasterUrl: "http://127.0.0.1:1",
      calls,
    })).rejects.toThrow(/7702 UserOperations are no longer supported/);
  });
  it("rejects a cached legacy plan without requesting any signatures", async () => {
    const helpers = makeHelpers();
    // A stale JSON client can still send a removed strategy at runtime.
    const legacy = { strategy: "EIP7702" };
    // @ts-expect-error Retired strategies are also rejected by the public TypeScript interface.
    await expect(executeApprovalPlan(legacy, {}, helpers)).rejects.toThrow(/Unsupported approval strategy/);
    expect(helpers.sendSponsoredUserOperation).not.toHaveBeenCalled();
    expect(helpers.signErc2612Permit).not.toHaveBeenCalled();
  });
  it("does nothing on-chain when the relayer path needs no owner transaction", async () => {
    const helpers = makeHelpers();
    const plan: ApprovalPlan = { strategy: "RELAYER", authorization: "PERMIT2", calls: null, sponsored: true };
    expect(await executeApprovalPlan(plan, {}, helpers)).toEqual({ kind: "skipped" });
    expect(helpers.sendSponsoredUserOperation).not.toHaveBeenCalled();
    expect(helpers.signErc2612Permit).not.toHaveBeenCalled();
  });

  it("only signs the EIP-2612 permit and hands the signature back for the relayer", async () => {
    const helpers = makeHelpers();
    const typedData = erc2612PermitTypedData(
      {
        owner: account.address,
        domain: { name: "USDC", version: "2", chainId: sepolia.id, verifyingContract: TOKEN },
        nonce: 0n,
        deadline: 1_800_000_000n,
      },
      "0x000000000022D473030F116dDEE9F6B43aC78BA3",
      20_000_000n,
    );
    const result = await executeApprovalPlan(
      { strategy: "EIP2612_PERMIT", authorization: "ERC2612_DIRECT", calls: null, sponsored: true, typedData },
      { erc2612: { walletClient, account } },
      helpers,
    );
    expect(result).toEqual({ kind: "permitSignature", signature: SIGNATURE, typedData });
    expect(helpers.signErc2612Permit).toHaveBeenCalledWith(walletClient, account, typedData);
    expect(helpers.sendSponsoredUserOperation).not.toHaveBeenCalled();
  });

  it("sends the whole account batch as one paymaster-sponsored user operation", async () => {
    const helpers = makeHelpers();
    const smartAccount = await toCoinbaseSmartAccount({
      client: createPublicClient({ chain: sepolia, transport }),
      owners: [account],
      address: "0x00000000000000000000000000000000000AbCdE",
      version: "1.1",
    });
    const signers = {
      erc4337: { account: smartAccount, rpcUrl: "rpc", bundlerUrl: "bundler", paymasterUrl: "/api/paymaster" },
    };
    const result = await executeApprovalPlan(
      { strategy: "ERC4337_PAYMASTER", authorization: "PERMIT2_ACCOUNT", calls, sponsored: true, permit2Approval },
      signers,
      helpers,
    );
    expect(result).toEqual({ kind: "userOperation", userOpHash: HASH });
    expect(helpers.sendSponsoredUserOperation).toHaveBeenCalledTimes(1);
    expect(helpers.sendSponsoredUserOperation).toHaveBeenCalledWith({
      rpcUrl: "rpc",
      bundlerUrl: "bundler",
      paymasterUrl: "/api/paymaster",
      account: smartAccount,
      calls,
    });
  });

  it("fails clearly when the client has no signer for the planned strategy", async () => {
    await expect(executeApprovalPlan({ strategy: "ERC4337_PAYMASTER", authorization: "PERMIT2_ACCOUNT", calls, sponsored: true, permit2Approval }, {}, makeHelpers())).rejects.toThrow(/No signer provided for ERC4337_PAYMASTER/);
  });
});
