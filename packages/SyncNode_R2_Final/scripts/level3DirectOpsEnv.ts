/**
 * Shared operator wiring for the Level 3 Direct4337 deploy / provision CLIs. The RPC URL and the
 * deployer key come from the environment and are never printed.
 *
 *   LEVEL3_OPS_RPC_URL (falls back to RPC_URL) — execution RPC (Anvil fork locally, Sepolia later)
 *   DEPLOYER_PRIVATE_KEY                        — pays gas for deployments / account creation / spenders
 */
import "dotenv/config";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createPublicClient, createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { createDirect4337OpsChain, readForgeArtifact } from "../src/level3/direct4337OpsChain.js";

export const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function deployerKey(): Hex {
  const raw = process.env.DEPLOYER_PRIVATE_KEY?.trim().replace(/^0x/, "");
  if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) throw new Error("DEPLOYER_PRIVATE_KEY must be a 32-byte hex key");
  return `0x${raw}`;
}

export function opsRpcUrl(): string {
  const url = process.env.LEVEL3_OPS_RPC_URL ?? process.env.RPC_URL;
  if (!url) throw new Error("Set LEVEL3_OPS_RPC_URL (or RPC_URL)");
  return url;
}

export function createOpsChain() {
  const transport = http(opsRpcUrl());
  const account = privateKeyToAccount(deployerKey());
  const publicClient = createPublicClient({ transport });
  const wallet = createWalletClient({ account, transport });
  return {
    operator: account.address,
    publicClient,
    chain: createDirect4337OpsChain({
      publicClient,
      wallet,
      artifacts: {
        accountFactory: readForgeArtifact(PACKAGE_ROOT, "Controlled4337AccountFactory"),
        policyFactory: readForgeArtifact(PACKAGE_ROOT, "Level3PolicyFactory"),
      },
    }),
  };
}

export function logJson(event: Record<string, unknown>): void {
  console.log(JSON.stringify({ at: new Date().toISOString(), ...event }));
}
