/**
 * Deploys (if missing) and registers the owner = EOA PolicySpender of one fixed deployment preview
 * (`scripts/level3Eoa7702DeployPreview.ts`). Default is CHECK ONLY: every check runs (generation pins,
 * token admission, owner is an EOA, the fixed Policy / hash / salt / spender recomputed, not past
 * `deployBy`, gas estimate under the pinned limit with margin, base fee + priority fee under the max
 * fee, total cost under the ceiling, deployer balance) and nothing is sent or registered.
 * `--broadcast` sends the deploy with exactly the pinned gas limit and fees — a real Sepolia
 * transaction paid by the deployer — and only after explicit approval.
 *
 *   DATABASE_URL=... npx tsx scripts/level3Eoa7702Provision.ts --config config/level3.eoa7702.sepolia.json \
 *     --fixed config/level3.eoa7702.sepolia.spender-<owner>-v1.json [--broadcast]
 *
 * The RPC URL and the deployer key come from the environment and are never printed.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import pg from "pg";
import { createPublicClient, createWalletClient, getAddress, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { parseEoa7702Config } from "../src/level3/eoa7702/eoa7702Config.js";
import { eoa7702ConfigHash, parseEoa7702FixedDeployment } from "../src/level3/eoa7702/eoa7702DeployPlan.js";
import { createEoa7702OpsChain, provisionEoa7702Owner } from "../src/level3/eoa7702/eoa7702Provision.js";
import { PostgresEoa7702Registry } from "../src/level3/eoa7702/eoa7702Registry.js";
import { logJson, opsRpcUrl } from "./level3DirectOpsEnv.js";

const { values } = parseArgs({ options: { config: { type: "string" }, fixed: { type: "string" }, broadcast: { type: "boolean", default: false } } });
if (!values.config || !values.fixed) throw new Error("Usage: level3Eoa7702Provision.ts --config <file> --fixed <fixed deployment file> [--broadcast]");
const configText = readFileSync(values.config, "utf8");
const parsed = parseEoa7702Config(JSON.parse(configText));
if (!parsed.ok) throw new Error(`Invalid config ${values.config}: ${parsed.problems.join(", ")}`);
if (parsed.config.chainId !== sepolia.id) throw new Error("CHAIN_NOT_SEPOLIA");
const fixed = parseEoa7702FixedDeployment(JSON.parse(readFileSync(values.fixed, "utf8")));
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("Set DATABASE_URL (the SyncNode database holding level3_eoa7702_registry)");
const raw = process.env.DEPLOYER_PRIVATE_KEY?.trim().replace(/^0x/, "");
if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) throw new Error("DEPLOYER_PRIVATE_KEY must be a 32-byte hex key");
const deployerKey: Hex = `0x${raw}`;
const account = privateKeyToAccount(deployerKey);
if (getAddress(account.address) !== getAddress(fixed.deployer)) throw new Error("DEPLOYER_MISMATCH");

const transport = http(opsRpcUrl());
const client = createPublicClient({ chain: sepolia, transport });
const wallet = createWalletClient({ account, chain: sepolia, transport });
const chain = createEoa7702OpsChain(client, wallet, logJson);
const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
const registry = new PostgresEoa7702Registry(pool);
logJson({ event: "level3-eoa7702-provision-start", mode: values.broadcast ? "BROADCAST" : "CHECK_ONLY", owner: fixed.owner, spender: fixed.spender });
let failed = false;
try {
  const result = await provisionEoa7702Owner({
    config: parsed.config,
    configHash: eoa7702ConfigHash(configText),
    fixed,
    owner: fixed.owner,
    broadcast: values.broadcast ?? false,
    registry,
    chain,
    log: logJson,
  });
  logJson(
    result.status === "CHECKED"
      ? { event: "level3-eoa7702-provision-result", status: result.status, owner: fixed.owner, spender: result.spender, wouldDeploy: result.wouldDeploy, wouldPin: result.wouldPin, gasEstimate: result.gasEstimate?.toString() ?? null }
      : { event: "level3-eoa7702-provision-result", status: result.status, owner: fixed.owner, spender: result.entry.spender, policyVersion: result.entry.policyVersion, spenderCodeHash: result.entry.spenderCodeHash ?? null, deployedSpender: result.deployedSpender },
  );
} catch (error) {
  failed = true;
  const coded = error instanceof Error && /^[A-Z][A-Z0-9_:,]{2,255}$/.test(error.message);
  logJson({
    event: "level3-eoa7702-provision-failed",
    owner: fixed.owner,
    code: coded ? error.message : "PROVISION_FAILED",
    ...(coded || !(error instanceof Error)
      ? {}
      : { errorName: error.name, detail: ("shortMessage" in error && typeof error.shortMessage === "string" ? error.shortMessage : error.message.split("\n")[0] ?? "").replace(/https?:\/\/\S+/g, "<redacted-url>").slice(0, 200) }),
  });
} finally {
  await pool.end();
}
process.exit(failed ? 1 : 0);
