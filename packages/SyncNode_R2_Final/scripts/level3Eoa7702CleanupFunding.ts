/**
 * Funding of the EIP-7702 delegated test owner for a self-paid v1 cleanup. Default is CHECK ONLY (the
 * fixed-fee preview): owner balance and EntryPoint deposit zero, delegation, both spenders, the two
 * cleanup calls simulated from the owner, the funding transfer simulated from the funder against the
 * delegated owner with an estimate inside the fixed gas limit, funder nonce latest = pending, funder
 * balance, base fee under the max fee. Nothing is signed or sent.
 *
 * `--broadcast --nonce <n>` signs exactly the fixed transaction (amount, gas limit, fees; the nonce must
 * equal the funder's latest and pending nonce), records its hash in `--record` BEFORE sending, sends it
 * once and waits for the receipt. An unclear outcome is reported, never retried; while the record
 * exists every run only looks the hash up on chain.
 *
 *   npx tsx scripts/level3Eoa7702CleanupFunding.ts --config config/level3.eoa7702.sepolia.json \
 *     --owner 0x… --target 0x… --successor 0x… [--broadcast --nonce <n>] [--record <file>]
 *
 * The funder is the address of DEPLOYER_PRIVATE_KEY (only the address is printed). The RPC URL comes
 * from the environment and is never printed.
 */
import "dotenv/config";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createPublicClient, createWalletClient, formatEther, formatGwei, getAddress, http, isAddress, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  EOA7702_CLEANUP_FUNDING,
  EOA7702_CLEANUP_FUNDING_FEE_CAP_WEI,
  EOA7702_CLEANUP_FUNDING_MAX_ESTIMATE,
  EOA7702_CLEANUP_FUNDING_MAX_TOTAL_WEI,
} from "../src/level3/eoa7702/eoa7702Cleanup.js";
import { runEoa7702CleanupFunding, type Eoa7702FundingAttempt, type Eoa7702FundingReceipt } from "../src/level3/eoa7702/eoa7702CleanupFunding.js";
import { readEoa7702CleanupWorld, type Eoa7702CleanupDetails } from "../src/level3/eoa7702/eoa7702CleanupReads.js";
import { parseEoa7702Config } from "../src/level3/eoa7702/eoa7702Config.js";
import { logJson, opsRpcUrl } from "./level3DirectOpsEnv.js";

const { values } = parseArgs({
  options: {
    config: { type: "string" },
    owner: { type: "string" },
    target: { type: "string" },
    successor: { type: "string" },
    broadcast: { type: "boolean", default: false },
    nonce: { type: "string" },
    record: { type: "string", default: "work/level3-eoa7702-t5/cleanup-funding-attempt.json" },
  },
});
const strict = (value: string | undefined, field: string): Address => {
  if (value === undefined || !/^0x[0-9a-fA-F]{40}$/.test(value) || !isAddress(value, { strict: true })) throw new Error(`INPUT_INVALID:${field}`);
  return getAddress(value);
};
if (!values.config) throw new Error("Usage: level3Eoa7702CleanupFunding.ts --config <file> --owner <0x…> --target <0x…> --successor <0x…> [--broadcast --nonce <n>]");
const parsed = parseEoa7702Config(JSON.parse(readFileSync(values.config, "utf8")));
if (!parsed.ok) throw new Error(`Invalid config ${values.config}: ${parsed.problems.join(", ")}`);
const config = parsed.config;
if (config.chainId !== sepolia.id) throw new Error("CHAIN_NOT_SEPOLIA");
const owner = strict(values.owner, "owner");
const target = strict(values.target, "target");
const successor = strict(values.successor, "successor");
if (values.nonce !== undefined && !/^(0|[1-9]\d{0,8})$/.test(values.nonce)) throw new Error("INPUT_INVALID:nonce");
const nonce = values.nonce === undefined ? undefined : Number(values.nonce);
const broadcast = values.broadcast ?? false;
const recordPath = values.record ?? "work/level3-eoa7702-t5/cleanup-funding-attempt.json";

const raw = process.env.DEPLOYER_PRIVATE_KEY?.trim().replace(/^0x/, "");
if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) throw new Error("DEPLOYER_PRIVATE_KEY must be a 32-byte hex key");
const account = privateKeyToAccount(`0x${raw}`);
const transport = http(opsRpcUrl());
const client = createPublicClient({ chain: sepolia, transport });
const wallet = createWalletClient({ account, chain: sepolia, transport });

function isFundingAttempt(value: unknown): value is Eoa7702FundingAttempt {
  if (typeof value !== "object" || value === null) return false;
  const record: Record<string, unknown> = { ...value };
  return (
    typeof record.txHash === "string" &&
    /^0x[0-9a-fA-F]{64}$/.test(record.txHash) &&
    typeof record.nonce === "number" &&
    typeof record.from === "string" &&
    typeof record.to === "string"
  );
}

function toReceipt(receipt: { status: "success" | "reverted"; blockNumber: bigint; gasUsed: bigint; effectiveGasPrice: bigint }): Eoa7702FundingReceipt {
  return { status: receipt.status, blockNumber: receipt.blockNumber, gasUsed: receipt.gasUsed, effectiveGasPrice: receipt.effectiveGasPrice };
}
const big = (value: unknown): unknown =>
  typeof value === "bigint" ? value.toString() : Array.isArray(value) ? value.map(big) : value !== null && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, big(v)])) : value;

let details: Eoa7702CleanupDetails | null = null;
logJson({ event: "level3-eoa7702-cleanup-funding-start", mode: broadcast ? "BROADCAST" : "CHECK_ONLY", owner, target, successor, funder: account.address, nonce: nonce ?? null, record: recordPath });
const result = await runEoa7702CleanupFunding(
  { chainId: config.chainId, owner, funder: account.address, broadcast, ...(nonce === undefined ? {} : { nonce }) },
  {
    async readWorld() {
      const read = await readEoa7702CleanupWorld(client, {
        owner,
        target,
        successor,
        funder: account.address,
        entryPoint: config.binding.entryPoint,
        delegateImplementation: config.binding.delegateImplementation,
        permit2: config.binding.permit2,
      });
      details = read.details;
      return read.world;
    },
    async loadAttempt() {
      if (!existsSync(recordPath)) return null;
      const stored: unknown = JSON.parse(readFileSync(recordPath, "utf8"));
      if (!isFundingAttempt(stored)) throw new Error("FUNDING_RECORD_CORRUPT");
      return stored;
    },
    async saveAttempt(attempt) {
      writeFileSync(recordPath, `${JSON.stringify(attempt, null, 2)}\n`, { flag: "wx" });
    },
    async sign(tx) {
      return wallet.signTransaction({
        account,
        chain: sepolia,
        type: "eip1559",
        to: tx.to,
        value: tx.value,
        data: tx.data,
        gas: tx.gas,
        maxFeePerGas: tx.maxFeePerGas,
        maxPriorityFeePerGas: tx.maxPriorityFeePerGas,
        nonce: tx.nonce,
      });
    },
    sendRaw: (serialized: Hex) => client.sendRawTransaction({ serializedTransaction: serialized }),
    async waitForReceipt(hash) {
      try {
        return toReceipt(await client.waitForTransactionReceipt({ hash, timeout: 180_000 }));
      } catch {
        return null;
      }
    },
    async receipt(hash) {
      try {
        return toReceipt(await client.getTransactionReceipt({ hash }));
      } catch {
        return null;
      }
    },
    now: () => new Date(),
    log: logJson,
  },
);

const fixed = {
  amountWei: EOA7702_CLEANUP_FUNDING.amountWei,
  amountEth: formatEther(EOA7702_CLEANUP_FUNDING.amountWei),
  gasLimit: EOA7702_CLEANUP_FUNDING.gas,
  maxFeePerGasGwei: formatGwei(EOA7702_CLEANUP_FUNDING.maxFeePerGas),
  maxPriorityFeePerGasGwei: formatGwei(EOA7702_CLEANUP_FUNDING.maxPriorityFeePerGas),
  feeCapWei: EOA7702_CLEANUP_FUNDING_FEE_CAP_WEI,
  feeCapEth: formatEther(EOA7702_CLEANUP_FUNDING_FEE_CAP_WEI),
  maxTotalWei: EOA7702_CLEANUP_FUNDING_MAX_TOTAL_WEI,
  maxTotalEth: formatEther(EOA7702_CLEANUP_FUNDING_MAX_TOTAL_WEI),
  maxAcceptedEstimate: EOA7702_CLEANUP_FUNDING_MAX_ESTIMATE,
};
logJson({ event: "level3-eoa7702-cleanup-funding-result", status: result.status, result: big(result), fixed: big(fixed), details: big(details) });
process.exit((result.status === "CHECKED" && result.ready) || result.status === "CONFIRMED" ? 0 : 1);
