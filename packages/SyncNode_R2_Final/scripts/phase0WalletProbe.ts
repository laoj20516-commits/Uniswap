/**
 * Phase 0 read-only wallet / delegation probe CLI.
 *
 * Does **not** broadcast, does **not** mutate `LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS`.
 *
 * Env:
 *   RPC_URL | SEPOLIA_RPC_URL  — required
 *   PHASE0_OWNER               — EOA to probe (required)
 *   PHASE0_CHAIN_ID            — default 11155111
 *   PHASE0_PAYMASTER           — optional expected paymaster to record
 *   PHASE0_WALLET_NAME         — optional
 *   PHASE0_WALLET_VERSION      — optional
 *   PHASE0_UNSUPPORTED_METHODS — comma-separated methods the wallet refused (recorded as failure)
 *
 * Usage (from packages/SyncNode_R2_Final):
 *   yarn tsx scripts/phase0WalletProbe.ts
 */
import "dotenv/config";
import { createPublicClient, getAddress, http, isAddress, type Address } from "viem";
import { sepolia } from "viem/chains";
import { runPhase0ReadOnlyProbe } from "../src/level3/phase0/probe.js";
import { LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS } from "../src/level3/accountAdapter.js";

async function main(): Promise<void> {
  const rpc = process.env.RPC_URL ?? process.env.SEPOLIA_RPC_URL;
  if (!rpc) {
    throw new Error("RPC_URL or SEPOLIA_RPC_URL is required (read-only probe)");
  }
  const ownerRaw = process.env.PHASE0_OWNER;
  if (!ownerRaw || !isAddress(ownerRaw, { strict: false })) {
    throw new Error("PHASE0_OWNER must be a valid address");
  }
  const chainId = Number(process.env.PHASE0_CHAIN_ID ?? "11155111");
  const expectedPaymaster =
    process.env.PHASE0_PAYMASTER && isAddress(process.env.PHASE0_PAYMASTER, { strict: false })
      ? (getAddress(process.env.PHASE0_PAYMASTER) as Address)
      : undefined;
  const unsupportedMethods = (process.env.PHASE0_UNSUPPORTED_METHODS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS.size !== 0) {
    console.error(
      JSON.stringify({
        warning:
          "Formal LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS is non-empty; probe still does not mutate it",
        size: LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS.size,
      }),
    );
  }

  const client = createPublicClient({
    chain: chainId === 11155111 ? sepolia : undefined,
    transport: http(rpc, { timeout: 30_000 }),
  });

  const record = await runPhase0ReadOnlyProbe({
    client,
    chainId,
    owner: getAddress(ownerRaw),
    wallet: {
      walletName: process.env.PHASE0_WALLET_NAME ?? null,
      walletVersion: process.env.PHASE0_WALLET_VERSION ?? null,
      accountType: "eoa",
    },
    ...(expectedPaymaster !== undefined ? { expectedPaymaster } : {}),
    ...(unsupportedMethods.length > 0
      ? {
          walletCapabilityReport: {
            atomicBatch: "unknown" as const,
            unsupportedMethods,
            signatureFormats: [],
            batchEncodingHint: null,
          },
        }
      : {}),
  });

  console.log(
    JSON.stringify(
      {
        formalAllowlistSize: LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS.size,
        formalAllowlistUntouched: record.formalAllowlistUntouched,
        broadcast: false,
        evidence: record,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
