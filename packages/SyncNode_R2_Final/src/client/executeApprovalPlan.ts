import type { Account, Address, Hex, WalletClient } from "viem";
import type { SmartAccount } from "viem/account-abstraction";
import { sendSponsoredUserOperation } from "../gas/erc4337.js";
import type { ApprovalPlan } from "../onboarding/approvalPlan.js";
import type { Erc2612PermitTypedData } from "../onboarding/erc2612.js";

interface SponsoredUserOperationEndpoints {
  rpcUrl: string;
  bundlerUrl: string;
  /** Use the backend `/api/paymaster` proxy so paymaster credentials stay server-side. */
  paymasterUrl: string;
}

/**
 * Owner-side signers, one per strategy the client can serve. Runs in the owner's environment
 * (browser wallet / local account) — the backend never holds these keys. None of them sends a
 * transaction the owner pays for.
 */
export interface ApprovalSigners {
  erc2612?: {
    walletClient: WalletClient;
    account: Account | Address;
  };
  erc4337?: SponsoredUserOperationEndpoints & { account: SmartAccount };
}

export type ApprovalExecution =
  | { kind: "skipped" }
  /**
   * Not yet on-chain: forward to a trusted backend that calls the internal
   * `POST /api/onboarding/erc2612-permit`; the relayer submits it and pays gas.
   */
  | { kind: "permitSignature"; signature: Hex; typedData: Erc2612PermitTypedData }
  | { kind: "userOperation"; userOpHash: Hex };

export const approvalHelpers = {
  signErc2612Permit(walletClient: WalletClient, account: Account | Address, typedData: Erc2612PermitTypedData): Promise<Hex> {
    return walletClient.signTypedData({ account, ...typedData });
  },
  sendSponsoredUserOperation,
};

export type ApprovalHelpers = typeof approvalHelpers;

export class ApprovalExecutionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApprovalExecutionError";
  }
}

function missing(strategy: string): never {
  throw new ApprovalExecutionError(`No signer provided for ${strategy}`);
}

/**
 * Executes the owner's authorization step with the gas-free strategy chosen by the backend plan.
 * Account plans send all of `plan.calls` in one UserOperation: one owner signature, no Permit2 signature.
 */
export async function executeApprovalPlan(
  plan: ApprovalPlan,
  signers: ApprovalSigners,
  helpers: ApprovalHelpers = approvalHelpers,
): Promise<ApprovalExecution> {
  switch (plan.strategy) {
    case "RELAYER":
      return { kind: "skipped" };

    case "EIP2612_PERMIT": {
      const s = signers.erc2612 ?? missing(plan.strategy);
      const signature = await helpers.signErc2612Permit(s.walletClient, s.account, plan.typedData);
      return { kind: "permitSignature", signature, typedData: plan.typedData };
    }

    case "ERC4337_PAYMASTER": {
      const s = signers.erc4337 ?? missing(plan.strategy);
      const userOpHash = await helpers.sendSponsoredUserOperation({
        rpcUrl: s.rpcUrl,
        bundlerUrl: s.bundlerUrl,
        paymasterUrl: s.paymasterUrl,
        account: s.account,
        calls: plan.calls,
      });
      return { kind: "userOperation", userOpHash };
    }

    default:
      throw new ApprovalExecutionError("Unsupported approval strategy; raw 7702 requires delegate-plan / delegate-bootstrap");
  }
}
