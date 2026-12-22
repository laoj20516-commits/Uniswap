/**
 * Read-only check right before the wallet sends the v1 cleanup batch (`checkEoa7702CleanupPreSend`):
 * the owner holds exactly the funded amount, no EntryPoint deposit, v1 not yet revoked, v2 still active.
 * Also reports whether the recorded funding transaction is finalized. Never signs or sends.
 *
 *   npx tsx scripts/level3Eoa7702CleanupPreSend.ts --config <file> \
 *     --owner 0x… --target 0x… --successor 0x… --funder 0x… [--record <file>]
 */
import "dotenv/config";
import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createPublicClient, getAddress, http, isAddress, type Address, type Hex } from "viem";
import { sepolia } from "viem/chains";
import { checkEoa7702CleanupPreSend } from "../src/level3/eoa7702/eoa7702Cleanup.js";
import { readEoa7702CleanupWorld } from "../src/level3/eoa7702/eoa7702CleanupReads.js";
import { parseEoa7702Config } from "../src/level3/eoa7702/eoa7702Config.js";
import { logJson, opsRpcUrl } from "./level3DirectOpsEnv.js";

const { values } = parseArgs({
  options: {
    config: { type: "string" },
    owner: { type: "string" },
    target: { type: "string" },
    successor: { type: "string" },
    funder: { type: "string" },
    record: { type: "string", default: "work/level3-eoa7702-t5/cleanup-funding-attempt.json" },
  },
});
const strict = (value: string | undefined, field: string): Address => {
  if (value === undefined || !/^0x[0-9a-fA-F]{40}$/.test(value) || !isAddress(value, { strict: true })) throw new Error(`INPUT_INVALID:${field}`);
  return getAddress(value);
};
if (!values.config) throw new Error("Usage: level3Eoa7702CleanupPreSend.ts --config <file> --owner <0x…> --target <0x…> --successor <0x…> --funder <0x…>");
const parsed = parseEoa7702Config(JSON.parse(readFileSync(values.config, "utf8")));
if (!parsed.ok) throw new Error(`Invalid config ${values.config}: ${parsed.problems.join(", ")}`);
const config = parsed.config;
if (config.chainId !== sepolia.id) throw new Error("CHAIN_NOT_SEPOLIA");
const owner = strict(values.owner, "owner");
const target = strict(values.target, "target");
const successor = strict(values.successor, "successor");
const funder = strict(values.funder, "funder");
const recordPath = values.record ?? "work/level3-eoa7702-t5/cleanup-funding-attempt.json";
const isTxHash = (value: unknown): value is Hex => typeof value === "string" && /^0x[0-9a-fA-F]{64}$/.test(value);

const client = createPublicClient({ chain: sepolia, transport: http(opsRpcUrl()) });
const chainId = await client.getChainId();
if (chainId !== config.chainId) throw new Error("RPC_CHAIN_MISMATCH");

let funding: Record<string, string | boolean | null> = { recorded: false };
if (existsSync(recordPath)) {
  const stored: unknown = JSON.parse(readFileSync(recordPath, "utf8"));
  const txHash = typeof stored === "object" && stored !== null && "txHash" in stored ? stored.txHash : undefined;
  if (!isTxHash(txHash)) throw new Error("FUNDING_RECORD_CORRUPT");
  const receipt = await client.getTransactionReceipt({ hash: txHash }).catch(() => null);
  const finalized = await client.getBlock({ blockTag: "finalized" });
  funding = {
    recorded: true,
    txHash,
    status: receipt?.status ?? null,
    blockNumber: receipt?.blockNumber.toString() ?? null,
    finalizedBlock: finalized.number.toString(),
    finalized: receipt !== null && receipt.blockNumber <= finalized.number,
  };
}

const { world, details } = await readEoa7702CleanupWorld(client, {
  owner,
  target,
  successor,
  funder,
  entryPoint: config.binding.entryPoint,
  delegateImplementation: config.binding.delegateImplementation,
  permit2: config.binding.permit2,
});
const errors = checkEoa7702CleanupPreSend(world);
const big = (value: unknown): unknown =>
  typeof value === "bigint" ? value.toString() : Array.isArray(value) ? value.map(big) : value !== null && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, big(v)])) : value;
logJson({ event: "level3-eoa7702-cleanup-presend", ready: errors.length === 0, errors, funding, world: big(world), details: big(details) });
process.exit(errors.length === 0 ? 0 : 1);
