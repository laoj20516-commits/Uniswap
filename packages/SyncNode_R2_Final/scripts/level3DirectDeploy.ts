/**
 * Deploys (or re-verifies) one Level 3 Direct4337 account generation and writes its deployment record.
 *
 *   npx tsx scripts/level3DirectDeploy.ts --request config/level3.direct4337.anvil.request.json \
 *     --out config/level3.direct4337.anvil.json
 *
 * Run `forge build` first. Re-runnable: when --out already exists it is only re-verified against the
 * request and the chain, and refused (never overwritten) on any disagreement. A new record is written
 * to a temporary file and renamed only after on-chain verification succeeded.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { parseDirect4337ConfigFile, serializeDirect4337ConfigFile } from "../src/level3/direct4337Config.js";
import { deployDirect4337Generation, parseDirect4337DeployRequest } from "../src/level3/direct4337Deploy.js";
import { createOpsChain, logJson } from "./level3DirectOpsEnv.js";

const { values } = parseArgs({ options: { request: { type: "string" }, out: { type: "string" } } });
if (!values.request || !values.out) throw new Error("Usage: level3DirectDeploy.ts --request <file> --out <file>");

const request = parseDirect4337DeployRequest(JSON.parse(readFileSync(values.request, "utf8")));
if (!request.ok) throw new Error(`Invalid request: ${request.problems.join(", ")}`);

let existing = null;
if (existsSync(values.out)) {
  const parsed = parseDirect4337ConfigFile(JSON.parse(readFileSync(values.out, "utf8")));
  if (!parsed.ok) throw new Error(`Existing record ${values.out} is invalid: ${parsed.problems.join(", ")}`);
  existing = parsed.config;
}

const { chain, operator } = createOpsChain();
logJson({ event: "level3-direct4337-deploy-start", operator, generation: request.request.generationId, reuse: existing !== null });
const result = await deployDirect4337Generation({ request: request.request, existing, chain, log: logJson });
if (result.deployed) {
  const tmp = `${values.out}.tmp-${process.pid}`;
  writeFileSync(tmp, serializeDirect4337ConfigFile(result.config), { flag: "wx" });
  if (existsSync(values.out)) throw new Error(`${values.out} appeared during deployment; refusing to overwrite (new record in ${tmp})`);
  renameSync(tmp, values.out);
}
const g = result.config.generation;
logJson({
  event: "level3-direct4337-deploy-done",
  deployed: result.deployed,
  record: values.out,
  generation: g.id,
  factory: g.factory,
  implementation: g.implementation,
  policyFactory: g.policyFactory,
  paymaster: g.paymaster,
});
