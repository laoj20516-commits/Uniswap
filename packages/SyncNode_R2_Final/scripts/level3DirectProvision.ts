/**
 * Prepares controllers for Level 3 Direct4337 and writes the issuance registry (the only writer).
 *
 *   DATABASE_URL=... npx tsx scripts/level3DirectProvision.ts --config config/level3.direct4337.anvil.json \
 *     --controller 0xAbc... [--controller 0xDef...]
 *
 * For each controller: verify the generation on chain, create the execution account and deploy its
 * PolicySpender only when missing, verify both, then register. Re-runnable; a registered entry that
 * no longer verifies, or a conflicting row, is refused. Exits non-zero if any controller failed.
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import pg from "pg";
import { getAddress } from "viem";
import { parseDirect4337ConfigFile } from "../src/level3/direct4337Config.js";
import { provisionDirect4337Controller } from "../src/level3/direct4337Provision.js";
import { PostgresDirect4337Registry } from "../src/level3/direct4337Registry.js";
import { createOpsChain, logJson } from "./level3DirectOpsEnv.js";

const { values } = parseArgs({
  options: { config: { type: "string" }, controller: { type: "string", multiple: true } },
});
if (!values.config || !values.controller?.length) {
  throw new Error("Usage: level3DirectProvision.ts --config <file> --controller <address> [--controller ...]");
}
const parsed = parseDirect4337ConfigFile(JSON.parse(readFileSync(values.config, "utf8")));
if (!parsed.ok) throw new Error(`Invalid config ${values.config}: ${parsed.problems.join(", ")}`);
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("Set DATABASE_URL (the SyncNode database holding level3_direct_registry)");

const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
const registry = new PostgresDirect4337Registry(pool);
const { chain } = createOpsChain();
let failures = 0;
try {
  for (const raw of values.controller) {
    const controller = getAddress(raw);
    try {
      const result = await provisionDirect4337Controller({ config: parsed.config, controller, registry, chain, log: logJson });
      logJson({
        event: "level3-direct4337-provision-result",
        controller,
        account: result.entry.executionAccount,
        spender: result.entry.spender,
        policyVersion: result.entry.policyVersion,
        createdAccount: result.createdAccount,
        deployedSpender: result.deployedSpender,
      });
    } catch (error) {
      failures += 1;
      logJson({
        event: "level3-direct4337-provision-failed",
        controller,
        code: error instanceof Error && /^[A-Z][A-Z0-9_:,]{2,255}$/.test(error.message) ? error.message : "PROVISION_FAILED",
      });
    }
  }
} finally {
  await pool.end();
}
process.exit(failures === 0 ? 0 : 1);
