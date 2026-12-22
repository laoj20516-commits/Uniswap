/**
 * Marks one EOA-path PolicySpender row RETIRED in the registry (database only, no on-chain effect).
 * Default is CHECK ONLY: chain, owner, version and full spender address must match the registry
 * exactly; at one finalized block the spender must be revoked with a zero Permit2 allowance, and the
 * successor activated, not paused or revoked, on its pinned code, with its expected allowances.
 * `--write` retires exactly that row in one transaction, after a backup; a rerun is a no-op.
 *
 *   npx tsx scripts/level3Eoa7702Retire.ts --config config/level3.eoa7702.sepolia.json \
 *     --owner 0x… --spender 0x… --version 1 --successor 0x… [--write]
 *
 * Database: DATABASE_URL, else the PGlite dir LOCAL_PGLITE_DIR (default .pglite-dev; stop every
 * process holding it first). With --write on PGlite the directory is copied to SYNCNODE_BACKUP_DIR
 * before it is opened and verified file by file (SHA-256; the source must not change during the copy);
 * the manifest is written next to the backup. On DATABASE_URL pass --backup-ref naming the backup
 * already taken.
 * The RPC URL comes from the environment and is never printed.
 */
import "dotenv/config";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import pg from "pg";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { parseEoa7702Config } from "../src/level3/eoa7702/eoa7702Config.js";
import { backupDirectory } from "../src/ops/directoryBackup.js";
import { PostgresEoa7702Registry } from "../src/level3/eoa7702/eoa7702Registry.js";
import { createEoa7702RetireReads, parseEoa7702RetireTarget, retireEoa7702Spender } from "../src/level3/eoa7702/eoa7702Retire.js";
import { logJson, opsRpcUrl } from "./level3DirectOpsEnv.js";
import { startLocalPostgres, type LocalPostgres } from "./pglite.js";

const { values } = parseArgs({
  options: {
    config: { type: "string" },
    owner: { type: "string" },
    spender: { type: "string" },
    version: { type: "string" },
    successor: { type: "string" },
    write: { type: "boolean", default: false },
    "backup-ref": { type: "string" },
  },
});
if (!values.config) throw new Error("Usage: level3Eoa7702Retire.ts --config <file> --owner <0x…> --spender <0x…> --version <n> --successor <0x…> [--write]");
const parsed = parseEoa7702Config(JSON.parse(readFileSync(values.config, "utf8")));
if (!parsed.ok) throw new Error(`Invalid config ${values.config}: ${parsed.problems.join(", ")}`);
if (parsed.config.chainId !== sepolia.id) throw new Error("CHAIN_NOT_SEPOLIA");
const target = parseEoa7702RetireTarget({
  chainId: parsed.config.chainId,
  owner: values.owner,
  spender: values.spender,
  policyVersion: values.version,
  successorSpender: values.successor,
});
const write = values.write ?? false;

let backup: string | null = null;
let local: LocalPostgres | null = null;
let databaseUrl = process.env.DATABASE_URL;
if (databaseUrl) {
  if (write && !values["backup-ref"]) throw new Error("BACKUP_REF_REQUIRED: --write on DATABASE_URL needs --backup-ref");
  backup = values["backup-ref"] ?? null;
} else {
  const dir = resolve(process.env.LOCAL_PGLITE_DIR ?? ".pglite-dev");
  if (!existsSync(dir)) throw new Error("LOCAL_PGLITE_DIR_MISSING");
  if (write) {
    const root = process.env.SYNCNODE_BACKUP_DIR;
    if (!root) throw new Error("SYNCNODE_BACKUP_DIR_REQUIRED for --write");
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    backup = join(root, `pglite-dev_pre_eoa7702_retire_v${target.policyVersion}_${stamp}`);
    const manifest = backupDirectory(dir, backup);
    writeFileSync(`${backup}.manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx" });
    logJson({ event: "level3-eoa7702-retire-backup", backup, files: manifest.files, bytes: manifest.bytes, digest: manifest.digest });
  }
  local = await startLocalPostgres(dir);
  databaseUrl = local.databaseUrl;
}

const client = createPublicClient({ chain: sepolia, transport: http(opsRpcUrl()) });
const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
logJson({ event: "level3-eoa7702-retire-start", mode: write ? "WRITE" : "CHECK_ONLY", ...target, backup });
let failed = false;
try {
  const result = await retireEoa7702Spender(
    { target, expectedChainId: parsed.config.chainId, write },
    {
      registry: new PostgresEoa7702Registry(pool),
      reads: createEoa7702RetireReads(client),
      async beforeWrite() {
        if (backup === null) throw new Error("BACKUP_MISSING");
      },
    },
  );
  const e = result.evidence;
  logJson({
    event: "level3-eoa7702-retire-result",
    status: result.status,
    ...(result.status === "CHECKED" ? { wouldRetire: result.wouldRetire } : { registryStatus: result.entry.status }),
    finalizedBlock: { number: e.finalizedBlock.number.toString(), hash: e.finalizedBlock.hash },
    target: { ...e.target, permit2Amount: e.target.permit2Amount.toString() },
    successor: {
      ...e.successor,
      spentLifetime: e.successor.spentLifetime.toString(),
      permit2Amount: e.successor.permit2Amount.toString(),
      permit2Expiration: e.successor.permit2Expiration.toString(),
      erc20Allowance: e.successor.erc20Allowance.toString(),
    },
  });
} catch (error) {
  failed = true;
  const coded = error instanceof Error && /^[A-Z][A-Z0-9_:,]{2,255}$/.test(error.message);
  logJson({
    event: "level3-eoa7702-retire-failed",
    code: coded ? error.message : "RETIRE_FAILED",
    ...(coded || !(error instanceof Error)
      ? {}
      : { errorName: error.name, detail: ("shortMessage" in error && typeof error.shortMessage === "string" ? error.shortMessage : error.message.split("\n")[0] ?? "").replace(/https?:\/\/\S+/g, "<redacted-url>").slice(0, 200) }),
  });
} finally {
  await pool.end();
  await local?.close();
}
process.exit(failed ? 1 : 0);
