/**
 * Broadcasts a Foundry deploy script to Sepolia with the flags this chain needs.
 *
 * Forge's local EVM estimates contract creation far below what Sepolia charges (~1.75M vs ~9.3M
 * gas for BoundedPermit2Spender), so a simulated gas limit runs out of gas. `--skip-simulation`
 * makes forge use the node's eth_estimateGas, with a 30% margin.
 *
 *   npm run deploy:bounded-spender
 *   npm run deploy:spender          (legacy BoundedPermit2Spender, Permit2 only)
 *   npm run deploy:e2e-token
 */
import "dotenv/config";
import { spawnSync } from "node:child_process";

const SEPOLIA_FLAGS = ["--broadcast", "--skip-simulation", "--gas-estimate-multiplier", "130"] as const;

const target = process.argv[2];
if (!target || !/^script\/\w+\.s\.sol:\w+$/.test(target)) {
  throw new Error("Usage: tsx scripts/forgeDeploy.ts script/<File>.s.sol:<Contract> [extra forge args]");
}
const rpcUrl = process.env.SEPOLIA_RPC_URL ?? process.env.RPC_URL;
if (!rpcUrl) throw new Error("Set SEPOLIA_RPC_URL (or RPC_URL)");
const rawKey = process.env.DEPLOYER_PRIVATE_KEY?.trim().replace(/^0x/, "");
if (!rawKey || !/^[0-9a-fA-F]{64}$/.test(rawKey)) throw new Error("DEPLOYER_PRIVATE_KEY must be a 32-byte hex key");

const result = spawnSync(
  "forge",
  ["script", target, "--rpc-url", rpcUrl, "--private-key", `0x${rawKey}`, ...SEPOLIA_FLAGS, "-vvv", ...process.argv.slice(3)],
  { stdio: "inherit" },
);
if (result.error) throw result.error;
process.exit(result.status ?? 1);
