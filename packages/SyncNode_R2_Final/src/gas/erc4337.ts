import { createBundlerClient, createPaymasterClient, type SmartAccount } from "viem/account-abstraction";
import { createPublicClient, http, type Address, type Hex } from "viem";
import { sepolia } from "viem/chains";

export interface SponsoredCall {
  to: Address;
  data?: Hex;
  value?: bigint;
}

export async function sendSponsoredUserOperation(args: {
  rpcUrl: string;
  bundlerUrl: string;
  paymasterUrl: string;
  account: SmartAccount;
  calls: SponsoredCall[];
  policyId?: string;
}): Promise<Hex> {
  if (args.account.authorization) {
    throw new Error("7702 UserOperations are no longer supported; use delegate-plan / delegate-bootstrap");
  }
  const client = createPublicClient({ chain: sepolia, transport: http(args.rpcUrl) });
  const paymaster = createPaymasterClient({ transport: http(args.paymasterUrl) });
  const bundler = createBundlerClient({
    account: args.account,
    chain: sepolia,
    client,
    paymaster,
    transport: http(args.bundlerUrl),
  });

  return bundler.sendUserOperation({
    calls: args.calls.map((call) => ({ to: call.to, data: call.data ?? "0x", value: call.value ?? 0n })),
    ...(args.policyId ? { paymasterContext: { policyId: args.policyId } } : {}),
  });
}

export interface UserOperationOutcome {
  /** `UserOperationEvent.success`: false when the account's call reverted, even though the bundle tx succeeded. */
  success: boolean;
  transactionHash: Hex;
  reason?: string;
}

/**
 * Waits for the UserOperation receipt. The bundle transaction can succeed while the operation's
 * own execution reverts, so callers must check `success`, never just the transaction status.
 */
export async function waitForUserOperation(args: {
  rpcUrl: string;
  bundlerUrl: string;
  hash: Hex;
  timeoutMs?: number;
}): Promise<UserOperationOutcome> {
  const client = createPublicClient({ chain: sepolia, transport: http(args.rpcUrl) });
  const bundler = createBundlerClient({ chain: sepolia, client, transport: http(args.bundlerUrl) });
  const receipt = await bundler.waitForUserOperationReceipt({ hash: args.hash, timeout: args.timeoutMs ?? 180_000 });
  return {
    success: receipt.success,
    transactionHash: receipt.receipt.transactionHash,
    ...(receipt.reason ? { reason: receipt.reason } : {}),
  };
}
